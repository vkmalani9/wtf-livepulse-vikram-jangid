# ADR-0014 — Anomaly Rule Semantics

- Status: Accepted
- Requirements: AN-02…AN-05, SM-2…SM-4, T-07, T-08, N-01, D-1

| Rule | Fires when | Resolves when | Notes |
|---|---|---|---|
| `zero_checkins` (warning) | Gym `status = 'active'`, currently open, open for **≥ 120 min today** (from its own `opens_at`/`closes_at`), and no `checked_in` within the last 120 min | Any check-in recorded for the gym | "Open ≥ 2 h" prevents false alerts in the first two hours after opening (N-01). `ANOMALY_DEMO_HOURS=always` (default off, D-1) evaluates as if the gym were open, for out-of-hours demonstrations. |
| `capacity_breach` (critical) | Open sessions > **90 %** of capacity | Open sessions < **85 %** | Hysteresis band 85–90 % prevents flapping |
| `revenue_drop` (warning) | Last-week same-weekday revenue > 0 and today's revenue ≤ **70 %** of it | Today's revenue ≥ **80 %** of it | Full-day comparison as written in the spec (T-07). Baseline > 0 avoids division by zero. The seed guarantees only Salt Lake qualifies at seed time. |

Common rules:
- The detector runs at boot and every 30 s.
- At most one unresolved anomaly per gym and type.
- Dismissal (warning only) hides the anomaly and suppresses re-creation until the condition resolves.
- Critical anomalies cannot be dismissed (HTTP 403).
- Messages are human-readable, for example "Bandra West at 92 % capacity (276 / 300)".
