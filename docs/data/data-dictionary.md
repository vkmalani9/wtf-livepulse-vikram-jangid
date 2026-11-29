# Data Dictionary

Column-level reference for the `public` schema. Design rationale, indexes, triggers and the
materialized view are in [data-architecture.md](data-architecture.md). All timestamps are
`timestamptz` and are interpreted in `Asia/Kolkata` (database default timezone). All money is
in rupees.

## gyms

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | Primary key |
| `name` | text | no | | Display name, e.g. `WTF Gyms — Bandra West` |
| `city` | text | no | | City |
| `address` | text | yes | | Street address |
| `capacity` | integer | no | | Maximum members inside at once; `> 0` |
| `status` | text | no | `active` | `active` · `inactive` · `maintenance` |
| `opens_at`, `closes_at` | time | no | `06:00`, `22:00` | Daily operating hours; `closes_at > opens_at` |
| `created_at`, `updated_at` | timestamptz | no | `now()` | Audit timestamps |

## members

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | Primary key |
| `gym_id` | uuid | no | | Home gym → `gyms.id` |
| `name` | text | no | | Full name; the only member attribute returned by the API |
| `email` | text | yes | | Unique; never returned by the API |
| `phone` | text | yes | | Never returned by the API |
| `plan_type` | text | no | | `monthly` · `quarterly` · `annual` |
| `member_type` | text | no | `new` | `new` · `renewal` |
| `status` | text | no | `active` | `active` · `inactive` · `frozen` |
| `joined_at` | timestamptz | no | `now()` | First membership date |
| `plan_expires_at` | timestamptz | no | | Latest payment plus plan duration |
| `last_checkin_at` | timestamptz | yes | | Most recent check-in; drives churn risk (45–60 days HIGH, > 60 CRITICAL) |
| `created_at` | timestamptz | no | `now()` | Audit timestamp |

## checkins

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | bigint | no | identity | Primary key; insertion order follows `checked_in` |
| `member_id` | uuid | no | | → `members.id` |
| `gym_id` | uuid | no | | → `gyms.id` |
| `checked_in` | timestamptz | no | `now()` | Entry time |
| `checked_out` | timestamptz | yes | | Exit time; `NULL` means the member is inside (an *open session*) |
| `duration_min` | integer | yes | | Session length in minutes, set at checkout |
| `source` | text | no | `simulator` | `seed` or `simulator`; Reset removes `simulator` rows |

Invariants: `checked_out >= checked_in`; at most one open session per member (partial unique index).

## payments

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | Primary key |
| `member_id` | uuid | no | | → `members.id` |
| `gym_id` | uuid | no | | → `gyms.id` |
| `amount` | numeric | no | | Rupees; `> 0`. Plan prices: monthly 1,499 · quarterly 3,999 · annual 11,999 |
| `plan_type` | text | no | | Plan paid for |
| `payment_type` | text | no | `new` | `new` (first payment) · `renewal` |
| `paid_at` | timestamptz | no | `now()` | Payment time |
| `notes` | text | yes | | Free text |
| `source` | text | no | `simulator` | `seed` or `simulator` |

## anomalies

| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | Primary key |
| `gym_id` | uuid | no | | → `gyms.id` |
| `type` | text | no | | `zero_checkins` · `capacity_breach` · `revenue_drop` |
| `severity` | text | no | | `warning` · `critical`; critical anomalies cannot be dismissed |
| `message` | text | no | | Operator-facing description with the figures that triggered it |
| `resolved` | boolean | no | `false` | Set by the detector when the condition clears |
| `dismissed` | boolean | no | `false` | Set by an operator; hides the alert without resolving it |
| `detected_at` | timestamptz | no | `now()` | When the condition was first detected |
| `resolved_at` | timestamptz | yes | | Present exactly when `resolved` is true |
| `archived_at` | timestamptz | yes | | Set 24 h after resolution; archived rows leave the anomaly log |

Invariant: at most one unresolved anomaly per gym and type (partial unique index).

## activity_events (outbox)

Written by triggers in the same transaction as the change it describes, then published with
`pg_notify('livepulse_events', …)`. Rows older than 48 h are pruned.

| Column | Type | Null | Meaning |
|---|---|---|---|
| `id` | bigint | no | Monotonic event id; the feed is `ORDER BY id DESC` |
| `type` | text | no | `CHECKIN` · `CHECKOUT` · `PAYMENT` · `ANOMALY_DETECTED` · `ANOMALY_RESOLVED` · `ANOMALY_DISMISSED` |
| `gym_id` | uuid | no | Gym the event belongs to |
| `member_id` | uuid | yes | Member, for check-in, check-out and payment events |
| `ref_id` | text | no | Id of the source row (check-in, payment or anomaly) |
| `amount`, `plan_type` | numeric, text | yes | Payment details |
| `source` | text | no | `seed` · `simulator` · `system` |
| `occurred_at` | timestamptz | no | Business time of the event |

## Supporting objects

| Object | Purpose |
|---|---|
| `seed_meta` (`key`, `value` jsonb, `applied_at`) | Seed watermark and counts; its presence makes start-up skip seeding |
| `seed_baseline_open_sessions` | Open sessions as created by the seed, with their age offset; Reset re-opens and re-ages them |
| `gym_hourly_stats` (materialized view) | Check-ins per gym, weekday and hour over the last 7 days; feeds the heatmap |
| `livepulse_reset_to_baseline()` | `SECURITY DEFINER` function behind *Reset to baseline* |

## Roles

| Role | Used by | Privileges |
|---|---|---|
| `wtf` (owner) | Migrations, seed, maintenance jobs | Owns the schema |
| `livepulse_app` | API, gateway, simulator, detector | `SELECT`, `INSERT`, `UPDATE` on application tables; no `DELETE`, no DDL; `EXECUTE` on the reset function |
