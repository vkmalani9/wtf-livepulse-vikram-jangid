# ADR-0015 — `activity_events` Transactional Outbox

- Status: Accepted
- Requirements: M-05, API-02, WS-01…WS-05, N-02, N-08, T-18

## Context
- The activity feed merges check-ins, check-outs and payments across gyms, and must show seed-time events on load.
- Building it from `checkins` and `payments` with `ORDER BY` + `LIMIT` across two tables and two timestamps needs extra large-table indexes, and risks plans that scan `checkins`.
- Real-time emission also needs one ordered stream.

## Decision
- An append-only `activity_events` table (bigserial id, type, gym_id, member_id, ref_id, amount, plan_type, source, occurred_at) is populated by triggers in the same transaction as the domain write.
- A notify trigger on it publishes to `livepulse_events`.
- The feed is `SELECT … FROM activity_events ORDER BY id DESC LIMIT 20` (PK backward scan).
- A gym-scoped feed uses `(gym_id, id DESC)`.
- Rows older than 48 h are pruned.

## Consequences
- One ordered, gap-detectable event stream; `event_id` is monotonic per database.
- Feed reads are independent of `checkins` size.
- Bulk seed loads bypass the triggers (`livepulse.bulk_load`) and backfill a bounded set of recent events.
- This is the natural hand-off point to an external broker later.
