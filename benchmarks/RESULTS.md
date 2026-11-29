# Query Benchmarks

Generated 2026-11-28T18:34:42.608Z by `npm run db:benchmark` against the seeded stack (PostgreSQL 15.20;
262614 check-ins, 6000 payments, 5000 members). Each figure is the
median of 5 `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)` runs after 5 warm-up executions.

| # | Query | Target | Measured | Plan uses | Sequential scan on checkins / payments | Screenshot |
|---|---|---|---|---|---|---|
| Q1 | Live occupancy — single gym | < 0.5 ms | **0.237 ms** | `idx_checkins_live_occupancy` | none | [q1-live-occupancy-single-gym.png](screenshots/q1-live-occupancy-single-gym.png) |
| Q2 | Today's revenue — single gym | < 0.8 ms | **0.032 ms** | `idx_payments_date` | none | [q2-today-s-revenue-single-gym.png](screenshots/q2-today-s-revenue-single-gym.png) |
| Q3 | Churn risk members | < 1 ms | **0.122 ms** | `idx_members_churn_risk` | none | [q3-churn-risk-members.png](screenshots/q3-churn-risk-members.png) |
| Q4 | Peak hour heatmap (7 days) | < 0.3 ms | **0.100 ms** | `uq_gym_hourly_stats` | none | [q4-peak-hour-heatmap-7-days.png](screenshots/q4-peak-hour-heatmap-7-days.png) |
| Q5 | Cross-gym revenue comparison | < 2 ms | **0.284 ms** | `idx_payments_date` | none | [q5-cross-gym-revenue-comparison.png](screenshots/q5-cross-gym-revenue-comparison.png) |
| Q6 | Active anomalies — all gyms | < 0.3 ms | **0.030 ms** | sequential read of a small table | none | [q6-active-anomalies-all-gyms.png](screenshots/q6-active-anomalies-all-gyms.png) |

Raw `EXPLAIN` output for every query is in [`raw/`](raw/).

## Reading the plans

- **Q1, Q2, Q5** read only index pages (`Index Only Scan`): the partial index holds just the
  open sessions, and the payments indexes carry the summed columns via `INCLUDE`.
- **Q3, Q4** use a bitmap scan of their designated index (`idx_members_churn_risk`, the
  materialized view’s unique index), the cheapest way to fetch a few hundred matching rows.
- **Q2** may use either covering payments index for a narrow "today" window; both are
  index-only. The rule that matters, no sequential scan of `checkins` or `payments`, holds
  for every query, and `npm run db:plan-check` verifies it for every hot-path statement.
- **Q6** reads `anomalies`, which holds only a handful of unresolved rows on a single page.
  At that size a sequential read of one page is cheaper than any index lookup, so the planner
  correctly skips `idx_anomalies_active_recent`; it switches to the partial index as the
  table grows. Planner settings were not altered for any measurement.
