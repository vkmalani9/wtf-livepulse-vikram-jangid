# ADR-0008 — Index Strategy

- Status: Accepted
- Requirements: DB-02, DB-04, DB-05, Q1–Q6, T-12, T-13, T-14, N-02

## Decision
Spec-required indexes are kept by name. They are extended only by appending `INCLUDE` columns where that turns a read into an index-only scan, which leaves their key definition unchanged. Additional indexes cover every remaining hot path. The full catalogue with the rationale per index is in [data-architecture §4](../data/data-architecture.md#4-index-catalogue).

| Type | Used for | Reason |
|---|---|---|
| BRIN | `checkins.checked_in`, `activity_events.occurred_at` | Append-only, time-correlated; tiny footprint |
| Partial B-tree | Open sessions, active members, unresolved anomalies | Index size proportional to the hot subset |
| Composite + INCLUDE | Payments | Equality + range + aggregation, served index-only |
| Partial UNIQUE | One open session per member; one open anomaly per gym and type | Invariants enforced under concurrency |

## Consequences
- `VACUUM (ANALYZE)` after bulk loads.
- CI plan-checks every repository query, not only Q1–Q6.
- No planner settings are overridden anywhere.
