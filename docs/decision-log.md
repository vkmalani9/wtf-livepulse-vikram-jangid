# Decision Log

Every conflict, ambiguity and trap found while reading the specifications, with its final decision. "Surfaced in" says where a reader of the delivered repository finds the decision: an ADR, a design doc, or README *Architecture Decisions* (AD) / *Known Limitations* (KL).

## Owner decisions

| ID | Question | Decision | Surfaced in |
|---|---|---|---|
| D-1 | Boot outside Velachery's alert window (08:00–21:00 IST) | Operating hours enforced; `ANOMALY_DEMO_HOURS=always` opt-in flag, default off | ADR-0014, README KL + Quick Start |
| D-2 | Meaning of "Reset to baseline" | Delete all `source='simulator'` rows; re-open and re-age the seed-baseline open sessions; reconcile `last_checkin_at`; history untouched | data-architecture §3, api-contract |
| D-3 | Meaning of "unread" | Unresolved, non-dismissed anomalies not yet viewed on the Anomalies page in this browser (localStorage) | ADR-0012, realtime-protocol |
| D-4 | Accent colour | **Superseded by D-6:** WTF brand red `#D2000B` (the spec allows red, teal or orange) | ADR-0016 |
| D-6 | Brand identity | Palette and type measured from wtfgyms.com computed styles: WTF Red `#D2000B`, bright red `#EF3E2C`, ink `#0A0A0A` / `#141010`, gold `#DCB949`; Oswald for display, Inter for body; status colours kept distinct from brand red (critical leans rose) and always paired with a label | ADR-0016, `frontend/src/design-system/tokens.css` |
| D-7 | Theme switching | Dark (spec) is the default; an opt-in light theme with soft neutral surfaces, never pure white, persisted per browser. Light mode is an owner-requested extension beyond the spec's "dark theme" requirement | ADR-0016, README Known Limitations |
| D-8 | Navigation layout | Left sidebar grouped by Operations / Insights / Controls, collapsible to an icon rail; top bar holds page title, location, IST clock, stream status, alerts and theme | ADR-0016 |

## Specification traps (T-01 … T-28)

| ID | Topic | Decision | Surfaced in |
|---|---|---|---|
| T-01 | Revenue bands vs uniform join dates | Calibrated last-30-day payment counts per plan at band midpoint; join dates skewed to 30–90 days ago | seed-calibration §3, README AD |
| T-02 | V6 payment ceiling | 5,000 + 1,000 = 6,000; Scenario C uses existing Salt Lake payments; simulator payments tagged and removable | seed-calibration §4, README KL |
| T-03 | V5 open-session cap vs §4.4 ranges | Validation queries win: 341 open (Bandra 276, Velachery 0, others 5–12) | seed-calibration §5, README KL |
| T-04 | Annual renewal would be in the future | No annual renewals; renewals drawn from monthly/quarterly | seed-calibration §2 |
| T-05 | Renewal join window | Quarterly 91–180 days ago, monthly 31–89 days ago ("may" in spec) | seed-calibration §2 |
| T-06 | 265k check-ins vs member tenure | Second non-overlapping sessions allowed on some days; ~1.06 visits per member-day | seed-calibration §8, README KL |
| T-07 | Revenue-drop: partial today vs full day | Full-day comparison (spec text), baseline > 0, resolve ≥ 80 %, seed guards other gyms | ADR-0014, seed-calibration §6 |
| T-08 | Operating hours for zero-check-ins | Per-gym hours + open ≥ 2 h (see N-01, D-1) | ADR-0014 |
| T-09 | Timezone | `Asia/Kolkata` at DB and process; SQL-side date math | ADR-0007 |
| T-10 | Healthcheck false-ready during initdb | TCP `pg_isready -h 127.0.0.1` + `start_period`; backend `/readyz` healthcheck | ADR-0006, reliability |
| T-11 | Seed location (initdb vs backend) | DDL in initdb; set-based seed invoked by backend under advisory lock | ADR-0006 |
| T-12 | Seq Scan risk on small `payments` | Covering `INCLUDE` indexes, `VACUUM (ANALYZE)`, CI plan check | ADR-0008 |
| T-13 | BRIN correlation | Insert history ordered by `checked_in` | ADR-0008, data-architecture §4 |
| T-14 | Q6 ORDER BY not served by spec index | Additional partial `(detected_at DESC) WHERE resolved = FALSE` | data-architecture §4 |
| T-15 | MV empty at creation | Refresh at end of seed, then concurrently every 15 min | data-architecture §6 |
| T-16 | Credential in reference compose | `${VAR:-default}` interpolation, `.env.example`, no literals in code | ADR-0011 |
| T-17 | Browser cannot resolve `backend` | nginx same-origin proxy for `/api` and `/ws` | ADR-0010 |
| T-18 | DB-inserted anomaly must reach UI | Triggers → outbox → `pg_notify` → gateway | ADR-0003, ADR-0015 |
| T-19 | Duplicate / re-firing anomalies | Partial unique index per gym+type; dismissed rows suppress re-creation; single-flight detector | ADR-0004, data-architecture §4 |
| T-20 | Unread semantics | See D-3 | ADR-0012 |
| T-21 | 24 h resolved visibility | `archived_at` + archiver job + `include=resolved_24h` | data-architecture §3, api-contract |
| T-22 | Simulator idle at night | Minimum activity floor while running, labelled "off-peak simulation" | ADR-0005 |
| T-23 | Simulator integrity rules | Capacity cap, eligible healthy members, 45–90 min sessions, occasional payments, trigger-synced `last_checkin_at` | runtime-flows §3, testing-strategy |
| T-24 | Reset semantics | See D-2 | api-contract |
| T-25 | Zero-config test runners | Defaults target the running compose stack; config resolution per ADR-0011 | testing-strategy §5 |
| T-26 | CRLF and host port conflicts | `.gitattributes` LF for `*.sh *.sql Dockerfile`; `DB_PORT` override documented | README Quick Start |
| T-27 | Colour boundaries | `< 60` green, `60 ≤ x ≤ 85` yellow, `> 85` red | contracts thresholds, unit tests |
| T-28 | Obsolete `version:` key | Omitted from compose | — |

## Findings from requirements analysis (N-01 … N-10)

| ID | Topic | Decision | Surfaced in |
|---|---|---|---|
| N-01 | Zero-check-in false alerts after opening | Fire only once the gym has been open ≥ 120 min today | ADR-0014 |
| N-02 | Seq Scan rule covers every query | Extra indexes + outbox feed; CI plan-checks all repository queries | ADR-0008, ADR-0015 |
| N-03 | Open sessions during closed hours | Placed in the gym's most recent operating window; Bandra always within 90 min | seed-calibration §5, README KL |
| N-04 | Status split arithmetic | Per-gym active % kept; remainder split 2 : 1 inactive : frozen | seed-calibration §1 |
| N-05 | One-payment rule vs renewal rule | Renewal rule (two payments) takes precedence | seed-calibration §2 |
| N-06 | Dismissed anomalies in counts | Hidden from default list, badge and S-06; `include=dismissed` to show | api-contract |
| N-07 | `dateRange` scope | Applies to revenue-by-plan and new/renewal; heatmap fixed 7 d; churn fixed 45 d | api-contract |
| N-08 | Event enrichment N+1 | In-memory gym/member cache + batched grouped queries per 100 ms window | ADR-0015, realtime-protocol §6 |
| N-09 | Generated column cast | Keep spec DDL; explicit cast only if PG 15 rejects it | data-architecture §3 |
| N-10 | Today's history for gyms 1–9 | Seeded up to seed time; Velachery stops at seed time − 2 h 10 min | seed-calibration §6 |

## Findings during build (B-01 …)

| ID | Topic | Decision | Surfaced in |
|---|---|---|---|
| B-01 | Vite inlines small font files as `data:` URIs, which the edge CSP (`font-src 'self'`) blocks | Fonts are never inlined (`assetsInlineLimit`); the CSP stays strict | `frontend/vite.config.js` |
| B-02 | `/readyz` returns 503 while seeding, which is expected | Probe requests log at debug level regardless of status | request logger |
| B-03 | Static seed data ages: on later days without the simulator, today's revenue and check-ins are genuinely zero, so revenue-drop and zero-check-in alerts appear for many gyms | Correct behaviour for the data; the designed scenarios appear on a fresh `docker compose down -v && docker compose up` or after Reset | README Known Limitations |
| B-04 | Seeded check-ins land at 262,614 against the 265,000 target, because of the overlap filter | Inside the 250k–300k band; compensation factor kept at 1.03 | seed-calibration §8 |
| B-05 | Real gym traffic is about one arrival per gym every few minutes, so a 2-second tick would be almost always empty | Simulator compresses time: one tick at 1× represents one simulated minute (×5 / ×10 at higher speeds), keeping the hourly and weekday shape; departures are capped at 5 % of a gym's open sessions per tick (× speed) so backlogs drain smoothly | `SIMULATOR_SETTINGS`, ADR-0005 |
| B-06 | Folder layout | Layered by the specification's folder names (routes, controllers, services, repositories, domain, jobs, websocket) | ADR-0001 amendment |
| B-07 | OpenAPI generation | Delivered with the documentation work; the contracts package remained the source of truth throughout | ADR-0013 |
| B-08 | Vite dev server origin | `http://localhost:5173` added to the default WebSocket/CORS allow-list for local development | `.env.example`, config |
| B-10 | Network summary in the UI | Derived in the browser from the live per-gym figures rather than fetched, so the summary bar can never disagree with the gym rows; `/api/summary` remains for other consumers | `useGymData` |
| B-11 | Error boundaries without class components | `react-error-boundary` provides the boundary; application code stays function-only per the spec | PanelBoundary |
| B-12 | Live indicator semantics | Green only after the server's HELLO; red whenever the socket is closed, including during automatic reconnects | realtime-protocol, `connection.js` |
| B-13 | Analytics freshness | Refetched on gym or range change and on demand (Refresh); no timed refetching anywhere in the client | `useAnalytics` |
| B-14 | Integration test data | A dedicated test database is rebuilt from the production migrations on every run and seeded by the production seed, so tests exercise exactly the shipped SQL and calibrated data; mutating suites restore the baseline afterwards | testing-strategy |
| B-15 | First simulator tick | Start requests an immediate tick through the scheduler (single-flight preserved), so activity appears within tick latency instead of up to one interval later | simulatorService |
| B-16 | Benchmark index assertions | Tests require every large-table benchmark to be index-served with no sequential scan; the exact index can legitimately vary between the two covering payments indexes for narrow windows, and plan-check reports which was chosen | query-plans suite |
| B-17 | Entry-point layout | Process wiring moved to `src/server.js`, loaded by `src/app.js` without top-level await to avoid a module cycle; an integration test launches the real entry point | `app.js`, `server.js` |
| B-09 | Response fields the dashboard needs beyond the spec's minimum | Added `today_payments` and `active_anomalies` to gym rows, `revenue.payments` to the live snapshot, and capacity, payment and severity totals to the summary | api-contract |
| B-18 | Dependency upgrades from audit | zod 3 → 4.6.7 and react-router-dom → 7.18.7 to clear high and moderate advisories; zod 4 applies `.default()` to the parsed output, so the origins default became the list itself | contracts, config, frontend |
| B-19 | Server-side latency measurement | `Server-Timing: app;dur=` on every response; API budgets are judged on server p95 because Docker Desktop port forwarding dominates client time | request-context, `api-latency.mjs` |
| B-20 | Live snapshot shape | Gym, occupancy, today's revenue and payment count come from one statement with scalar subqueries; the snapshot is three parallel queries in total | gymsRepository, statsService |
| B-21 | Container hardening | Unprivileged nginx (uid 101) and `node` (uid 1000); read-only root with tmpfs `/tmp`; `cap_drop: ALL`; `no-new-privileges` | docker-compose.yml, Dockerfiles |
| B-22 | Base image patching | `apk upgrade` in both runtime stages; nginx moved to 1.31 mainline because the 1.30 package had unpatched advisories; npm removed from the backend runtime image | Dockerfiles, Trivy step in CI |
| B-23 | Benchmark method | VACUUM ANALYZE, five warm-ups, median of five `EXPLAIN (ANALYZE, BUFFERS)` runs with literals inlined so plans match production parameters | `benchmark.mjs` |
| B-24 | API reference format | Static HTML reference generated server-side instead of Swagger UI, whose scripts the CSP forbids; the endpoint catalogue lives in contracts and a test asserts it equals the registered routes | ADR-0013, `routes/docs.js` |
| B-25 | Metrics implementation | `prom-client` registry injected through the composition root; instruments are optional in every module; unmatched paths share one label value to bound cardinality; realtime lag measured from notification receipt to broadcast | `platform/metrics.js` |
| B-26 | Edge owns browser security headers | nginx sets CSP, frame, content-type and referrer headers for every response and hides the backend's copies on proxied API calls, so each header appears once with one value; oversized bodies rejected at the edge get the API's JSON error envelope | `frontend/nginx.conf`, security review |
| B-27 | Database connection loss is survivable | The realtime listener and the scheduler's leadership session keep an error handler for their whole life; on loss the listener reconnects and clients resync, and the scheduler releases leadership and re-acquires it on a new session | `gateway.js`, `scheduler.js`, runbook |
| B-28 | Status colours for text | Small text on tinted status surfaces uses dedicated `-text` tokens that meet WCAG AA (4.5:1) in both themes; vivid status colours remain for bars, borders and large figures | `tokens.css`, ADR-0016 |
