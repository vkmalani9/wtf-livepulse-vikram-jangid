# Performance Budget

All database figures are measured with `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)` on the seeded dataset after `VACUUM (ANALYZE)`, using `PREPARE` / `EXECUTE` for parameterised queries. Planner settings are never altered.

## Benchmark queries (spec §8)

| # | Query | Target | Expected plan | Proof |
|---|---|---|---|---|
| Q1 | Live occupancy, one gym | < 0.5 ms | Index Only Scan on `idx_checkins_live_occupancy` | `benchmarks/screenshots/q1.png` |
| Q2 | Today's revenue, one gym | < 0.8 ms | Index Only Scan on `idx_payments_gym_date` | `q2.png` |
| Q3 | Churn-risk members | < 1 ms | Index Scan on `idx_members_churn_risk` | `q3.png` |
| Q4 | Heatmap (MV) | < 0.3 ms | Index Scan on MV unique index | `q4.png` |
| Q5 | Cross-gym revenue | < 2 ms | Index Only Scan on `idx_payments_date` → HashAggregate → Sort | `q5.png` |
| Q6 | Active anomalies | < 0.3 ms | Index Scan on `idx_anomalies_active_recent` | `q6.png` |

## Additional query paths (plan-checked in CI, N-02)

| Path | Target | Index |
|---|---|---|
| Zero-check-in probe (10 gyms) | < 1 ms | `idx_checkins_gym_recent` |
| Detector snapshot (all gyms, one statement) | < 5 ms | Partial occupancy + covering payment indexes |
| Activity feed (20 rows) | < 0.3 ms | `activity_events` PK backward scan |
| Gym-scoped recent events | < 0.3 ms | `idx_activity_gym_recent` |
| Per-gym churn panel | < 1 ms | `idx_members_gym_churn` |
| Simulator due-checkout sweep | < 1 ms | `idx_checkins_live_occupancy` |
| Revenue by plan / new vs renewal | < 1 ms | `idx_payments_gym_date` (INCLUDE) |

## API budgets (server time, p95 on local stack)

| Endpoint | Budget |
|---|---|
| `GET /api/gyms` | < 5 ms |
| `GET /api/gyms/:id/live` | **< 5 ms** (spec) |
| `GET /api/gyms/:id/analytics` | < 10 ms |
| `GET /api/analytics/cross-gym` | **< 2 ms query**, < 5 ms end to end |
| `GET /api/anomalies` | < 3 ms |
| Simulator commands | < 20 ms |

Measured with `npm run api:latency` (server time from the `Server-Timing` header). Results are in `benchmarks/API_LATENCY.md` and the README.

## Real-time and UI budgets

| Interaction | Budget | Spec |
|---|---|---|
| Commit → WebSocket message at client | ≤ 300 ms | M-02 ≤ 1 s, M-04 ≤ 2 s |
| Anomaly condition → alert visible | ≤ 30 s (detector cadence) + 300 ms | SM-2 |
| Gym switch → all widgets updated | < 500 ms (cached snapshot renders immediately, refresh in background) | M-01 |
| KPI animation | 400 ms count-up | UI-04 |
| First contentful paint (dashboard, first visit) | < 1 s on Slow 4G; < 300 ms locally | — |
| Live data on screen (dashboard, first visit) | < 2 s on Slow 4G | M-01 |
| JS on the landing route (gzip) | < 100 KB; other pages, charts and the message schema load separately | — |

Measured with `npm run web:load` (headless Chromium, cold and warm visits, unthrottled and
Slow 4G profiles); results in `benchmarks/PAGE_LOAD.md` and the README.

## Seed

| Step | Budget |
|---|---|
| Full seed (gyms → members → check-ins → payments → scenarios → backfill → MV → VACUUM) | < 60 s (hard limit 120 s) |
