# WTF LivePulse

Real-time operations dashboard for WTF Gyms. It covers ten locations: live occupancy, today's
revenue, activity feed, anomaly detection with auto-resolve, churn risk, peak-hour heatmaps,
cross-gym revenue and a traffic simulator. Live updates are pushed from PostgreSQL over a
WebSocket; nothing polls.

| | |
|---|---|
| Stack | React 18 + Vite · Node 20 + Express 4 + `ws` · PostgreSQL 15 · Docker Compose (3 services) |
| Data | 10 gyms, 5,000 members, ~262k check-ins, 6,000 payments, seeded automatically on first start |
| Tests | 25 contract, 29 frontend unit and component, 86 backend unit, 88 backend integration (98 % lines / 91 % branches), 5 Playwright E2E |
| Docs | [`docs/`](docs/README.md): architecture, 16 ADRs, data design, API and realtime contracts, threat model, runbook |

---

## 1. Quick Start

**Prerequisite:** Docker Desktop (Windows/macOS) or Docker Engine with Compose v2 (Linux). Nothing else.

```bash
docker compose up
```

The first start builds both images, creates the schema, seeds the data (about 20 s) and
reports every service healthy. Open the dashboard once the backend logs `realtime gateway
listening`.

| Service | URL |
|---|---|
| Dashboard | http://localhost:3000 |
| API (proxied, same origin) | http://localhost:3000/api |
| API reference | http://localhost:3000/api/docs ([OpenAPI JSON](http://localhost:3000/api/openapi.json)) |
| Backend direct | http://localhost:3001 (`/livez`, `/readyz`, `/metrics`) |
| PostgreSQL | localhost:5432 |

No `.env` file is needed: every setting has a working local default in `docker-compose.yml`.
To override, copy [`.env.example`](.env.example) to `.env`. The useful overrides:

| Variable | Default | When to change |
|---|---|---|
| `DB_PORT` | `5432` | Port 5432 is already taken on the host |
| `ANOMALY_DEMO_HOURS` | `off` | Set `always` to evaluate the zero check-in rule outside 08:00–21:00 IST (see Known Limitations) |
| `LOG_FORMAT` | `pretty` | `json` for log shipping |

**Try it:** open **Simulator**, press **Start** at 10×, return to **Live Dashboard** and watch
the feed and occupancy move. **Reset to baseline** restores the post-seed state.

`docker compose down -v` removes the database volume; the next `up` seeds from scratch.

### Running the tests

Tests run on the host and use the stack's database, so start it first (`docker compose up -d`).
Node 20 and one `npm ci` at the repository root are required.

```bash
# each line runs from the repository root
npm ci                                              # once
(cd backend && npm test)                            # unit + integration with coverage; builds its own wtf_livepulse_test database
(cd frontend && npm test)                           # frontend unit and component tests (Vitest, jsdom); no stack needed
(cd frontend && npx playwright install chromium)    # once
(cd frontend && npx playwright test)                # E2E against http://localhost:3000
```

Other checks from the root: `npm run verify` (lint, format, types, unit tests, build),
`npm run db:validate` (22 seed acceptance checks), `npm run db:plan-check`,
`npm run db:benchmark`, `npm run api:latency`, `npm run web:load`.

---

## 2. Architecture Decisions

```mermaid
flowchart LR
  Browser -- "HTTP /api, WS /ws (same origin)" --> Nginx["frontend: nginx (unprivileged)<br/>SPA + reverse proxy"]
  Nginx --> API["backend: Node 20<br/>Express API · WS gateway · scheduler"]
  API -- "pooled queries (least-privilege role)" --> PG[("PostgreSQL 15")]
  PG -- "triggers → activity_events → pg_notify" --> API
```

One backend process plays three roles: REST API, realtime gateway and a leader-elected job
scheduler. It is a modular monolith ([ADR-0001](docs/adr/0001-modular-monolith.md)) with
routes → controllers → services → repositories, pure domain rules, and a composition root.
REST and WebSocket payloads are zod schemas in a shared `@livepulse/contracts` package. The
server validates against them, the client parses with them, and the OpenAPI document is generated
from them ([ADR-0002](docs/adr/0002-shared-contracts-package.md), [ADR-0013](docs/adr/0013-openapi-from-contracts.md)).

### Live updates come from the database, not the code that wrote the row

Triggers on `checkins`, `payments` and `anomalies` append to an `activity_events` outbox in the
same transaction and call `pg_notify`. The gateway LISTENs, coalesces notifications for 100 ms
and enriches each batch with one grouped query per kind (names, occupancy, revenue), never per
event. Then it broadcasts. So a row inserted by hand in `psql` reaches every browser just like
simulator activity, and there is no N+1 on the hot path
([ADR-0003](docs/adr/0003-database-originated-events.md), [ADR-0015](docs/adr/0015-activity-events-outbox.md)).
Messages carry absolute occupancy and revenue, so a missed message is corrected by the next one.
After a reconnect, clients receive `RESYNC_REQUIRED` and refetch.

### Index by index

Every index serves a named query. ★ marks the indexes the specification requires. The full
catalogue is in [data-architecture §4](docs/data/data-architecture.md#4-index-catalogue).

| Index | Type | Why this type |
|---|---|---|
| ★ `idx_checkins_time_brin` on `checkins(checked_in)` | **BRIN** | Check-ins are inserted in time order (the seed sorts them, live rows are "now"), so physical block order tracks time. BRIN stores one summary per block range: a few KB instead of several MB for a B-tree, and time-window scans (MV refresh, analytics) still skip irrelevant blocks. |
| ★ `idx_checkins_live_occupancy` on `(gym_id, checked_out) WHERE checked_out IS NULL` | **Partial B-tree** | Only ~340 of ~262k rows are open sessions. The index holds just those, so its size tracks people inside, not history, and Q1 is an index-only count. |
| ★ `idx_checkins_member` on `(member_id, checked_in DESC)` | B-tree, composite | "Latest visit for a member" is the first index entry. |
| `idx_checkins_gym_recent` on `(gym_id, checked_in DESC)` | B-tree, composite | The zero check-in rule asks "latest check-in per gym": ten index probes per detector cycle instead of a range scan over check-ins. |
| `uq_checkins_one_open_per_member` `WHERE checked_out IS NULL` | **Partial unique** | Enforces "a member cannot be inside twice" under concurrent simulator ticks. |
| ★ `idx_payments_gym_date` on `(gym_id, paid_at DESC) INCLUDE (amount, plan_type, payment_type)` | **Covering B-tree** | Equality on gym plus range on time. `INCLUDE` makes revenue-today, revenue-by-plan and new-vs-renewal index-only scans. |
| ★ `idx_payments_date` on `(paid_at DESC) INCLUDE (gym_id, amount)` | Covering B-tree | Q5 cross-gym revenue is range-then-group. The covering index plus a fresh visibility map (`VACUUM ANALYZE` after seeding) keep a 6k-row table off sequential scans. |
| ★ `idx_members_churn_risk` on `(last_checkin_at) WHERE status = 'active'` | Partial B-tree | The predicate is satisfied by index membership; inactive and frozen members are never read. |
| `idx_members_gym_churn` on `(gym_id, last_checkin_at) WHERE status = 'active'` | Partial composite | The per-gym churn panel: equality plus range in one index. |
| ★ `idx_anomalies_active` on `(gym_id, detected_at DESC) WHERE resolved = FALSE` | Partial B-tree | Active anomalies for one gym, newest first. |
| `idx_anomalies_active_recent` on `(detected_at DESC) WHERE resolved = FALSE` | Partial B-tree | Q6 orders all gyms by time; the spec index leads with `gym_id` and cannot serve that order without a sort. |
| `uq_anomalies_open_per_gym_type` `WHERE resolved = FALSE` | Partial unique | At most one open anomaly per gym and type, even if detector cycles race. Detection is idempotent through `ON CONFLICT`. |
| ★ `uq_gym_hourly_stats` on the materialized view | Unique | Required for `REFRESH MATERIALIZED VIEW CONCURRENTLY`. |

**Why a materialized view for the heatmap.** The peak-hours heatmap aggregates seven days of
check-ins (~29k rows) into 7 × 24 cells per gym. Computing that on every request would scan a
week of `checkins`. `gym_hourly_stats` precomputes it (about 1.2k rows), is refreshed at the end
of seeding and then `CONCURRENTLY` every 15 minutes, so readers never block. Q4 reads it through
its unique index in about 0.1 ms. An hour-old heatmap cell is acceptable; live occupancy is
never served from it.

### Other non-obvious choices

| Decision | Reason |
|---|---|
| **Seed runs in the backend, not in `initdb`** ([ADR-0006](docs/adr/0006-seed-orchestration.md)) | DDL runs in `/docker-entrypoint-initdb.d`. Data is generated by a deterministic planner (fixed PRNG seed) and inserted with set-based SQL functions under an advisory lock with a watermark. It is idempotent across restarts and replicas, the health check stays honest, and the same seed builds the test database. |
| **Seed calibrated to the acceptance queries** ([seed-calibration](docs/data/seed-calibration.md)) | Payment counts per plan and join-date skew were solved per gym so every revenue band and all ten validation queries pass. `npm run db:validate` runs 22 checks. |
| **Anomaly rule registry with hysteresis** ([ADR-0004](docs/adr/0004-anomaly-rule-engine.md), [ADR-0014](docs/adr/0014-anomaly-rule-semantics.md)) | Each rule is a pure `detect` / `shouldResolve` pair tested without a database. Capacity fires above 90 % and resolves below 85 %; revenue drop fires below 70 % of the same weekday last week and resolves at 80 %. The gap stops flapping at the threshold. Zero check-ins needs the gym to have been open at least 2 h today. |
| **Single-flight, leader-elected jobs** | Detector (30 s), simulator ticks, MV refresh and pruning run only in the process holding `pg_try_advisory_lock`, and never overlap themselves. A second backend replica would stand by instead of double-ticking. |
| **Least-privilege database role** | The app connects as `livepulse_app` (select, insert and update only, no delete or DDL; a test asserts `CREATE TABLE` is denied). The owner role is used only for seeding and maintenance. Reset goes through one `SECURITY DEFINER` function. |
| **Same-origin nginx proxy** ([ADR-0010](docs/adr/0010-same-origin-proxy.md)) | The browser cannot resolve `backend:3001`. Proxying `/api` and `/ws` keeps one origin, so the CSP is `connect-src 'self'` and production needs no CORS. |
| **Timezone in the database** ([ADR-0007](docs/adr/0007-timezone.md)) | "Today", "same day last week" and operating hours are computed in SQL in `Asia/Kolkata`, so the date boundary is the business's, not the container's. |
| **Zustand stores with reducer-style live updates** ([ADR-0012](docs/adr/0012-frontend-state-zustand.md)) | WebSocket messages update small stores directly. Components subscribe to slices, so a check-in re-renders the counter and the feed, not the page. |
| **WTF brand design system** ([ADR-0016](docs/adr/0016-design-system-and-theming.md)) | Tokens taken from wtfgyms.com (red `#D2000B`, near-black surfaces, Oswald and Inter); dark by default with an optional light theme; left navigation. |
| **Hardened runtime** ([security review](docs/security/security-review.md)) | Non-root containers, read-only root filesystems, all capabilities dropped. Strict CSP, rate limits, 10 KB body limit, WebSocket origin check and payload cap. gitleaks, `npm audit` and Trivy run in CI. |

---

## 3. AI Tools Used

| Tool | What it was used for |
|---|---|
| **Claude Code** (Anthropic) | Coding assistant throughout. It generated most of the implementation (SQL migrations and indexes, seed, backend services, WebSocket gateway, anomaly engine, simulator, React frontend, Docker and CI configuration) and the tests, and drafted the design documents. It also ran the test suites, benchmarks and security scanners and fixed the issues they reported. |
| **Claude Code built-in browser** | Reading brand colours and typefaces from wtfgyms.com; visual checks of the running dashboard. |

**My part:** I resolved the open product questions in the specification (demo-hours flag, Reset
semantics, "unread" semantics, branding and layout), set the quality and security bar, reviewed
and approved the architecture before implementation, directed each stage and requested changes.

**Verification:** generated work was accepted only when backed by a check: seed validation (22
checks), query-plan checks and committed `EXPLAIN ANALYZE` output, enforced coverage thresholds,
Playwright against the running stack, and gitleaks, `npm audit` and Trivy. These caught and led
to fixes for real defects, such as a module cycle that crash-looped the backend container and a
CSP violation from inlined fonts. Details: [`docs/ai-usage.md`](docs/ai-usage.md).

---

## 4. Query Benchmarks

Measured on the seeded stack (PostgreSQL 15, ~262k check-ins, 6,000 payments, 5,000 members).
Each figure is the median of 5 `EXPLAIN (ANALYZE, BUFFERS)` runs after 5 warm-ups
(`npm run db:benchmark`). The full write-up is in [benchmarks/RESULTS.md](benchmarks/RESULTS.md)
and raw plans are in [benchmarks/raw/](benchmarks/raw/).

| # | Query | Target | Measured | Index used | Seq Scan on checkins/payments | Proof |
|---|---|---|---|---|---|---|
| Q1 | Live occupancy, single gym | < 0.5 ms | **0.237 ms** | `idx_checkins_live_occupancy` (Index Only Scan) | none | [screenshot](benchmarks/screenshots/q1-live-occupancy-single-gym.png) |
| Q2 | Today's revenue, single gym | < 0.8 ms | **0.032 ms** | `idx_payments_date` (Index Only Scan) | none | [screenshot](benchmarks/screenshots/q2-today-s-revenue-single-gym.png) |
| Q3 | Churn-risk members | < 1 ms | **0.122 ms** | `idx_members_churn_risk` (Bitmap Index Scan) | none | [screenshot](benchmarks/screenshots/q3-churn-risk-members.png) |
| Q4 | Peak-hour heatmap, 7 days | < 0.3 ms | **0.100 ms** | `uq_gym_hourly_stats` (materialized view) | none | [screenshot](benchmarks/screenshots/q4-peak-hour-heatmap-7-days.png) |
| Q5 | Cross-gym revenue | < 2 ms | **0.284 ms** | `idx_payments_date` (Index Only Scan) | none | [screenshot](benchmarks/screenshots/q5-cross-gym-revenue-comparison.png) |
| Q6 | Active anomalies, all gyms | < 0.3 ms | **0.030 ms** | single-page read of the small `anomalies` table | none | [screenshot](benchmarks/screenshots/q6-active-anomalies-all-gyms.png) |

Q6 reads a table that holds a handful of unresolved rows on one page; the planner correctly
prefers reading that page to an index lookup. It switches to `idx_anomalies_active_recent` as the
table grows. No planner settings were changed for any measurement.

`npm run db:plan-check` and the `query-plans` integration test fail the build if any hot-path
statement sequentially scans `checkins` or `payments`.

**End-to-end API latency** (`npm run api:latency`; 50 requests each; server time from the
`Server-Timing` header):

| Endpoint | Budget | Server p50 | Server p95 |
|---|---|---|---|
| `GET /api/gyms/:id/live` | < 5 ms | 1.41 ms | 2.16 ms |
| `GET /api/analytics/cross-gym` | < 5 ms | 1.09 ms | 1.71 ms |
| `GET /api/gyms` | < 5 ms | 1.10 ms | 1.72 ms |
| `GET /api/gyms/:id/analytics` | < 10 ms | 1.59 ms | 2.53 ms |

Every request-path query is a named prepared statement, so PostgreSQL plans it once per pooled
connection rather than on each call, and the pool keeps warm connections so those plans are
reused. Autovacuum is tuned on the live tables so occupancy and revenue reads stay index-only
while the simulator is writing ([data-architecture §2](docs/data/data-architecture.md#2-migration-set-backendsrcdbmigrations-executed-by-docker-entrypoint-initdbd)).

**Dashboard load** (`npm run web:load`; headless Chromium, median of 5 runs; full table in
[benchmarks/PAGE_LOAD.md](benchmarks/PAGE_LOAD.md)):

| Network | Visit | First contentful paint | Live data on screen | Stream live |
|---|---|---|---|---|
| Slow 4G (1.6 Mbps, 150 ms RTT) | first visit | 888 ms | 1.54 s | 1.74 s |
| Slow 4G (1.6 Mbps, 150 ms RTT) | return visit | 276 ms | 554 ms | 556 ms |
| Local (unthrottled) | first visit | 116 ms | 186 ms | 207 ms |

The landing route needs 81 kB of gzipped JavaScript. The other pages are separate chunks that
are prefetched once the dashboard is live, or on hover of their navigation link. The
WebSocket message schema loads alongside the first render rather than inside the entry bundle.
Fonts are variable (one file per script for all weights). Static assets are pre-compressed at
build time and served with `gzip_static`, and content-hashed assets are cached as `immutable`.

---

## 5. Known Limitations

| Limitation | Detail |
|---|---|
| **Payment and open-session totals are seed-time checks** | The acceptance queries cap payments at 6,000 (V6) and open sessions at 350 (V5). The simulator keeps adding both, so these checks hold right after seeding or a **Reset**, not after a long simulator run. |
| **Open sessions follow the validation queries, not the per-gym guidance** | The spec's per-gym open-session ranges add up to more than the V5 cap once Bandra is at its required 275+. The seed keeps Bandra at 276, Velachery at 0, and 5–12 at each other gym (341 total). |
| **Some members visit twice a day** | Reaching ~262k historical check-ins with 5,000 members and realistic tenures needs about 1.06 visits per member-day, so some days have a second, non-overlapping session. |
| **Seeded open sessions may predate opening time** | Sessions that are "currently open" at seed time are placed in each gym's most recent operating window. If you start the stack while a gym is closed, it can show people inside a closed gym until the simulator checks them out. |
| **Zero check-in alerts only during operating hours** | The rule needs the gym to have been open for at least 2 hours today. Velachery's seeded anomaly therefore appears only between 08:00 and 21:00 IST. Set `ANOMALY_DEMO_HOURS=always` to see it at any hour. |
| **Revenue drop compares full days** | "Today vs the same weekday last week" compares today's total so far with last week's full-day total, as the specification words it. Early in the day this can flag a drop that the rest of the day would close; the 80 % resolve threshold clears it automatically. |
| **Simulator payments do not extend memberships** | Simulated payments add revenue and feed events but do not update a member's `plan_expires_at` or status. |
| **No authentication or authorisation** | Out of scope: a single-operator dashboard on a trusted network. Anyone who can reach port 3000 can dismiss anomalies and drive the simulator. |
| **Simulator state lives in one process** | Running or paused is held by the job-leader process and is lost on restart (the simulator restarts paused). Background jobs are leader-elected, but rate limits and the simulator are not shared across replicas. |
| **"Unread" anomalies are per browser** | The unread badge uses localStorage, so it does not follow the operator across devices. |
| **Metrics are exposed, not collected** | `/metrics` (Prometheus format) is available on the backend port; no Prometheus or Grafana service is bundled. |
| **Local-default credentials** | Database passwords in `docker-compose.yml` are development defaults for a database that only runs locally. Any shared deployment must set them in `.env`. |
