# Testing Strategy

## As delivered

| Layer | Runner | Command | Tests | Notes |
|---|---|---|---|---|
| Contracts | `node --test` | `npm test -w @livepulse/contracts` | 25 | Calibration invariants, traffic model, formatters, schemas |
| Frontend unit and component | Vitest + Testing Library (jsdom) | `cd frontend && npm test` | 29 | Store reducers for every live message type, the self-healing WebSocket client (HELLO gating, contract validation, backoff, watchdog), accessible names and states of key components |
| Backend unit | Jest | `cd backend && npm run test:unit` | 86 | Anomaly rules and engine, simulation planning, simulator service, seed planner, kernel, realtime server limits (connection cap, slow-consumer shedding, heartbeat eviction, shutdown) |
| Backend integration | Jest + Supertest + `ws` | `cd backend && npm test` (unit + integration + coverage) | 88 | Real PostgreSQL test database rebuilt from the production migrations each run and seeded by the real seed; every response validated against the contracts |
| End-to-end | Playwright (headless Chromium) | `cd frontend && npx playwright test` | 5 | Against the running stack at `http://localhost:3000` |

Backend coverage (`backend/coverage/coverage-summary.json`, committed): **~98 % lines and statements, ~91 % branches, ~96 % functions**. Thresholds of 85 % lines, statements and functions and 80 % branches are enforced by `npm test`.

Integration suites include:
- a query-plan suite that runs `EXPLAIN` on every catalogued hot-path statement and fails on any sequential scan of `checkins` or `payments`;
- an entry-point test that launches `node src/app.js` as a real process.

Prerequisites, once per machine: `npm ci` at the repository root, the stack running (`docker compose up`), and `npx playwright install chromium` for the end-to-end suite.

The plan below is the original design; the table above is what shipped.

```mermaid
flowchart TB
  e2e[E2E · Playwright · 5 tests<br/>real stack via docker compose]
  int[Integration · Jest + Supertest · ~30 tests<br/>real PostgreSQL, deterministic fixture]
  con[Contract · schema validation of every response and WS message]
  unit[Unit · Jest · ~30 tests<br/>pure rules, traffic model, reducers, formatters]
  e2e --> int --> con --> unit
```

## 1. Unit (backend/tests/unit, frontend unit via Vitest where useful)

No database and no network. The clock is injected.

| Area | Cases |
|---|---|
| `zeroCheckins` rule | Fires after 2 h of silence while open ≥ 2 h; not when open < 2 h; not when closed; not when inactive; `ANOMALY_DEMO_HOURS` override; resolves on a check-in |
| `capacityBreach` rule | Fires at 90.1 %; not at exactly 90 %; stays open at 86 % (hysteresis); resolves at 84.9 % |
| `revenueDrop` rule | Fires at ≤ 70 %; not at 71 %; no fire when baseline = 0; stays open at 79 %; resolves at 80 % |
| Engine | Dedup against open anomalies; dismissed suppresses re-creation; returns `toCreate` and `toResolve` correctly for mixed snapshots |
| Traffic model | Zero outside opening hours; peak at 07–10 > 17–21 > others; weekday weights ordered Mon ≥ … ≥ Sun; distribution of 10k samples within tolerance of expected shares |
| Simulator planning | Never exceeds capacity; excludes members inside and churn-tier members; session durations within 45–90 min ÷ speed |
| Occupancy level | Boundaries 59.9 / 60 / 85 / 85.1 (T-27) |
| Scheduler | Overlapping tick skipped; error isolation |
| Config | Missing or invalid env fails fast with a redacted message |
| Error mapping | AppError → status + envelope |
| Store reducers (frontend) | Feed capped at 20, de-duplication by `event_id`, unread badge arithmetic |

Minimum required: 10. Planned: ~30.

## 2. Integration (backend/tests/integration)

- **Database:** a dedicated `wtf_livepulse_test` database, created by the init scripts, with migrations applied by Jest `globalSetup`.
- **Fixture:** a compact, deterministic one: the 10 spec gyms from contracts, ~200 members, a known set of open sessions, payments and anomalies. It is truncated and reloaded per test file. Jest runs with `--runInBand`.

| # | Case |
|---|---|
| 1 | `GET /api/gyms` → 200, 10 gyms, exact field set |
| 2 | `GET /api/gyms/:id/live` → all required fields; occupancy equals fixture |
| 3 | `GET /api/gyms/:id/live` invalid UUID → 400; unknown → 404 |
| 4 | `GET /api/gyms/:id/analytics` default 30d → 3 plan types, heatmap, churn tiers |
| 5 | `GET /api/gyms/:id/analytics?dateRange=1y` → 400 |
| 6 | `GET /api/anomalies` with no anomalies → `[]` |
| 7 | `GET /api/anomalies?severity=critical` filters; invalid severity → 400 |
| 8 | `PATCH /api/anomalies/:id/dismiss` critical → 403 |
| 9 | Dismiss warning → 200, `dismissed = true`; resolved → 409; unknown → 404 |
| 10 | `GET /api/analytics/cross-gym` → sorted, ranks 1..10 |
| 11 | `POST /api/simulator/start {speed:5}` → `{status:'running', speed:5}`; `{speed:3}` → 400 |
| 12 | `POST /api/simulator/stop` → `{status:'paused'}` |
| 13 | `POST /api/simulator/reset` → `{status:'reset'}`; simulator rows removed; history counts unchanged |
| 14 | Detector cycle against fixture creates the 3 scenario anomalies and nothing else |
| 15 | Auto-resolve: close sessions below 85 % → capacity anomaly resolved |
| 16 | WebSocket: raw SQL insert into `anomalies` → connected client receives `ANOMALY_DETECTED` |
| 17 | WebSocket: simulator tick → `CHECKIN_EVENT` with correct `current_occupancy` |
| 18 | N+1 guard: query counter asserts a constant number of statements for `/api/gyms` |
| 19 | Unknown route → 404 envelope; malformed JSON → 400 |
| 20 | Contract conformance: every response validates against its zod schema |

Minimum required: 12. Planned: ~30. Coverage thresholds in `jest.config.js`: **85 % lines and branches** for `src/`. The `coverage/` summary (`coverage-summary.json` + `lcov-report/`) is committed (TA 9.2).

## 3. Seed and plan verification (scripts, also in CI)

- `scripts/validate-seed`: V1–V10 + integrity checks ([seed-calibration](../data/seed-calibration.md)).
- `scripts/plan-check`: `EXPLAIN (FORMAT JSON)` of every repository query; fails on a Seq Scan over `checkins` or `payments`.
- `scripts/benchmark`: Q1–Q6 text output + PNG screenshots.

## 4. End-to-end (frontend/tests, Playwright, headless Chromium)

| # | Case |
|---|---|
| 1 | Dashboard loads; 10 gyms in the selector; no console errors; no `undefined` / `NaN` text |
| 2 | Switching gym updates the occupancy number to the API value within 500 ms |
| 3 | Start simulator 10× → activity feed gains a new item within 2 s |
| 4 | Insert an anomaly row via `pg` → nav badge increments without reload |
| 5 | Backend WebSocket closed (route intercepted) → live dot turns red, then green after reconnect |

`playwright.config.js`: `baseURL` defaults to `http://localhost:3000`, headless, retries 1 in CI, trace on first retry.

## 5. Zero-config runners (T-25)

| Command | Prerequisite (README Quick Start) | Behaviour |
|---|---|---|
| `cd backend && npm test` | `npm ci` once at repo root; stack running (`docker compose up`) | Unit + integration with coverage against `localhost:5432/wtf_livepulse_test`; connection settings resolved per ADR-0011 |
| `cd frontend && npx playwright test` | `npm ci` + `npx playwright install chromium` once | E2E against `http://localhost:3000` |

CI runs the same commands, with Postgres as a service container for integration and `docker compose up -d --wait` for E2E.
