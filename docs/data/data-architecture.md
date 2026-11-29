# Data Architecture

PostgreSQL 15 is the single source of truth. Every live number on the dashboard is derived from rows in this database. The real-time stream is produced by the database itself (see [ADR-0003](../adr/0003-database-originated-events.md), [ADR-0015](../adr/0015-activity-events-outbox.md)).

---

## 1. Entity Relationship Model

```mermaid
erDiagram
  GYMS ||--o{ MEMBERS : "home gym"
  GYMS ||--o{ CHECKINS : "hosts"
  GYMS ||--o{ PAYMENTS : "collects"
  GYMS ||--o{ ANOMALIES : "raises"
  GYMS ||--o{ ACTIVITY_EVENTS : "emits"
  MEMBERS ||--o{ CHECKINS : "visits"
  MEMBERS ||--o{ PAYMENTS : "pays"
  CHECKINS }o--|| GYM_HOURLY_STATS : "aggregated into (MV)"
  GYMS {
    uuid id PK
    text name
    text city
    int capacity
    text status
    time opens_at
    time closes_at
  }
  MEMBERS {
    uuid id PK
    uuid gym_id FK
    text name
    text email UK
    text plan_type
    text member_type
    text status
    timestamptz joined_at
    timestamptz plan_expires_at
    timestamptz last_checkin_at
  }
  CHECKINS {
    bigint id PK
    uuid member_id FK
    uuid gym_id FK
    timestamptz checked_in
    timestamptz checked_out
    int duration_min
    text source
  }
  PAYMENTS {
    uuid id PK
    uuid member_id FK
    uuid gym_id FK
    numeric amount
    text plan_type
    text payment_type
    timestamptz paid_at
    text source
  }
  ANOMALIES {
    uuid id PK
    uuid gym_id FK
    text type
    text severity
    text message
    bool resolved
    bool dismissed
    timestamptz detected_at
    timestamptz resolved_at
    timestamptz archived_at
  }
  ACTIVITY_EVENTS {
    bigint id PK
    text type
    uuid gym_id FK
    uuid member_id
    text ref_id
    numeric amount
    text plan_type
    text source
    timestamptz occurred_at
  }
  GYM_HOURLY_STATS {
    uuid gym_id
    int day_of_week
    int hour_of_day
    bigint checkin_count
  }
```

Support tables: `seed_meta` (seed watermark and run metadata) and `seed_baseline_open_sessions` (the seed-time open check-in ids that D-2 Reset restores).

## 2. Migration Set (`backend/src/db/migrations/`, executed by `/docker-entrypoint-initdb.d`)

| File | Purpose |
|---|---|
| `000_roles.sh` | `livepulse_app` role (password from `APP_DB_PASSWORD`), `wtf_livepulse_test` database, timezone `Asia/Kolkata` on both databases (T-09), default privileges so every future table is granted to the app role (§7) |
| `001_settings_and_roles.sql` | Object-specific grants that default privileges cannot express (e.g. `EXECUTE` on the reset function) |
| `002_schema.sql` | Spec tables, unchanged in meaning, plus the extensions in §3 |
| `003_indexes.sql` | Full index catalogue (§4) with access-pattern header comments |
| `004_materialized_views.sql` | `gym_hourly_stats` + unique index |
| `005_events_and_triggers.sql` | `activity_events`, domain → event triggers, event → `pg_notify`, `last_checkin_at` sync, `updated_at` touch |
| `006_seed_procedures.sql` | Set-based seed procedures (`generate_series`); invoked by the backend seed orchestrator (ADR-0006) |
| `007_storage_tuning.sql` | Per-table autovacuum thresholds for `checkins`, `payments` and `activity_events`, and forced index cleanup on `checkins`, so the visibility map stays current and live reads remain index-only scans under continuous check-in and check-out traffic |

Every file starts with a header block: purpose, objects created, and the access path each object serves.

## 3. Schema Extensions Beyond the Spec DDL

| Object | Change | Reason |
|---|---|---|
| `gyms.name` | `UNIQUE`; `CHECK (closes_at > opens_at)` | Gym names identify locations in the specification and make the seed's `ON CONFLICT` idempotent |
| `members.email` | `UNIQUE` | "No duplicate emails" (SEED-03) enforced by the database rather than by convention |
| `activity_events.source` | `seed` / `simulator` / `system`; set from the `livepulse.actor` session setting when present | Reset removes events caused by the simulator, including check-outs of seeded sessions |
| `checkins.source`, `payments.source` | `TEXT NOT NULL DEFAULT 'seed' CHECK (source IN ('seed','simulator'))` | Exact, history-preserving Reset (D-2); seed vs live provenance in analytics debugging |
| `anomalies.archived_at` | `TIMESTAMPTZ NULL` | AN-07: resolved rows visible for 24 h, then archived without deletion |
| `activity_events` | New append-only table | Transactional outbox for the feed and WebSocket stream (ADR-0015) |
| `seed_meta` | `key TEXT PK, value JSONB, applied_at TIMESTAMPTZ` | Idempotent seed watermark (SEED-18) |
| `seed_baseline_open_sessions` | `checkin_id BIGINT PK, seeded_offset INTERVAL` | Restores post-seed occupancy on Reset, preserving each session's age relative to "now" |
| `checkins.duration_min` | Spec expression kept; explicit `::INTEGER` cast only if PG 15 rejects the implicit cast (N-09) | Spec fidelity |

The spec's column names, types, defaults, CHECK constraints and FK actions are kept exactly.

## 4. Index Catalogue

Each index exists for a named access pattern. ★ marks indexes required by the spec.

### checkins (~265k rows, append-mostly, time-correlated)
| Index | Definition | Serves | Why this type |
|---|---|---|---|
| ★ `idx_checkins_time_brin` | `BRIN (checked_in)` | Time-range scans: MV refresh (last 7 days), analytics windows | Rows are physically inserted in time order (seed sorts by `checked_in`; live inserts are "now"), so block ranges are tightly correlated. A BRIN index is a few KB versus several MB for a B-tree. |
| ★ `idx_checkins_live_occupancy` | `(gym_id, checked_out) WHERE checked_out IS NULL` | Q1 live occupancy; simulator checkout sweep | Partial: indexes only the ~340 open sessions out of 265k rows. Its size tracks people currently inside, not history. `checked_out` is constant (NULL) in the index and kept for spec fidelity. |
| ★ `idx_checkins_member` | `(member_id, checked_in DESC)` | Member history; `last_checkin_at` reconciliation | Composite B-tree with descending time gives an O(1) "latest visit per member" lookup |
| `idx_checkins_gym_recent` | `(gym_id, checked_in DESC)` | Zero-check-in probe: "latest check-in per gym" (AN-02) | Ten index probes per detector cycle instead of a range scan; avoids any Seq Scan on `checkins` (N-02) |
| `uq_checkins_one_open_per_member` | `UNIQUE (member_id) WHERE checked_out IS NULL` | Integrity: a member cannot be inside twice | Partial unique index enforces the invariant under concurrent simulator ticks |

### payments (~6k rows)
| Index | Definition | Serves | Why |
|---|---|---|---|
| ★ `idx_payments_gym_date` | `(gym_id, paid_at DESC) INCLUDE (amount, plan_type, payment_type)` | Q2 today's revenue; revenue by plan (A-02); new vs renewal (A-04); revenue-drop snapshot | Equality on `gym_id` + range on `paid_at`. `INCLUDE` makes all four reads index-only scans, so the heap is never visited. |
| ★ `idx_payments_date` | `(paid_at DESC) INCLUDE (gym_id, amount)` | Q5 cross-gym revenue (A-05); all-gym today total (S-06) | Covering index for a range-then-GROUP BY. With a fresh visibility map (`VACUUM`) the planner prefers an index-only scan over a Seq Scan even on a small table (T-12). |

### members (5,000 rows)
| Index | Definition | Serves | Why |
|---|---|---|---|
| ★ `idx_members_churn_risk` | `(last_checkin_at) WHERE status = 'active'` | Q3 churn list across gyms | Partial: excludes inactive and frozen members, so the predicate is already satisfied by index membership |
| ★ `idx_members_gym_id` | `(gym_id)` | Gym-scoped member lookups; FK support | Plain B-tree on the FK |
| `idx_members_gym_churn` | `(gym_id, last_checkin_at) WHERE status = 'active'` | Per-gym churn panel (A-03 for the selected gym) | Equality + range in one partial index |
| `uq_members_email` | `UNIQUE (email)` | Integrity | — |

### anomalies (small, hot)
| Index | Definition | Serves | Why |
|---|---|---|---|
| ★ `idx_anomalies_active` | `(gym_id, detected_at DESC) WHERE resolved = FALSE` | Gym-scoped active anomalies (`/live`, `?gym_id=`) | Partial: only unresolved rows |
| `idx_anomalies_active_recent` | `(detected_at DESC) WHERE resolved = FALSE` | Q6 all-gym list ordered by time | Matches the ORDER BY with no sort step (T-14) |
| `uq_anomalies_open_per_gym_type` | `UNIQUE (gym_id, type) WHERE resolved = FALSE` | Deduplication | At most one open anomaly per gym and type, even if two detector cycles race (T-19) |
| `idx_anomalies_archive_due` | `(resolved_at) WHERE resolved = TRUE AND archived_at IS NULL` | Archiver job | Bounded scan of rows awaiting archival |

### activity_events (rolling 48 h window)
| Index | Definition | Serves |
|---|---|---|
| PK | `id BIGSERIAL` | Global feed `ORDER BY id DESC LIMIT 20` (M-05) via a backward index scan |
| `idx_activity_gym_recent` | `(gym_id, id DESC)` | `/api/gyms/:id/live` recent events |
| `idx_activity_occurred_brin` | `BRIN (occurred_at)` | Retention pruning |

### gym_hourly_stats (MV, ~1.2k rows)
| Index | Definition | Serves |
|---|---|---|
| ★ unique | `(gym_id, day_of_week, hour_of_day)` | Q4 heatmap; required by `REFRESH … CONCURRENTLY` |

**Plan hygiene:**
- `VACUUM (ANALYZE)` runs after the seed and after Reset.
- CI executes `EXPLAIN (FORMAT JSON)` for every repository query against a seeded database and fails on any `Seq Scan` node over `checkins` or `payments`, not just Q1–Q6 (N-02).
- Benchmarks never alter planner settings.

## 5. Triggers and Real-time Emission

```mermaid
flowchart LR
  C[INSERT checkins] -->|trg_checkins_event| E[(activity_events)]
  CO[UPDATE checkins.checked_out NULL→ts] -->|trg_checkins_event| E
  P[INSERT payments] -->|trg_payments_event| E
  A[INSERT anomalies] -->|trg_anomalies_event| E
  AR[UPDATE anomalies resolved / dismissed] -->|trg_anomalies_event| E
  C -->|trg_member_last_checkin| M[members.last_checkin_at]
  E -->|trg_activity_notify| N{{pg_notify livepulse_events}}
```

| Trigger | Timing | Behaviour |
|---|---|---|
| `trg_member_last_checkin` | AFTER INSERT on checkins | `UPDATE members SET last_checkin_at = GREATEST(last_checkin_at, NEW.checked_in)` keeps SEED-07 true for live data |
| `trg_checkins_event` | AFTER INSERT / AFTER UPDATE OF checked_out | Appends `CHECKIN` or `CHECKOUT` event |
| `trg_payments_event` | AFTER INSERT | Appends `PAYMENT` |
| `trg_anomalies_event` | AFTER INSERT / UPDATE | Appends `ANOMALY_DETECTED`, `ANOMALY_RESOLVED` or `ANOMALY_DISMISSED` |
| `trg_activity_notify` | AFTER INSERT on activity_events | `pg_notify('livepulse_events', json)` with id, type, gym_id, member_id, ref_id, amount, plan_type, occurred_at (≈ 250 bytes, far below the 8 KB payload limit) |
| `trg_gyms_touch` | BEFORE UPDATE on gyms | Maintains `updated_at` |

**Bulk-load guard:** event triggers return early when `current_setting('livepulse.bulk_load', true) = 'on'`. The seed sets this setting for its transaction, so 265k historical rows never flood the outbox. After loading, the seed backfills `activity_events` with today's most recent 50 domain events, so the feed is populated on first load.

Notifications are delivered only on commit. A rolled-back write never reaches a client.

## 6. Materialized View

- Definition exactly as specified (`gym_hourly_stats`, last 7 days, DOW 0 = Sunday).
- `EXTRACT` runs in the database timezone (`Asia/Kolkata`), so hours are local gym hours (T-09).
- Created empty in migrations. The first `REFRESH MATERIALIZED VIEW` runs at the end of the seed, then `REFRESH … CONCURRENTLY` every 15 minutes from the scheduler. Readers are never blocked, and a single-flight guard prevents overlapping refreshes (T-15).

## 7. Roles and Privileges

| Role | Used by | Privileges |
|---|---|---|
| `wtf` (owner, from compose) | Migrations, seed, `VACUUM`, MV refresh (admin pool) | Owner of schema objects |
| `livepulse_app` | Request path, realtime gateway, simulator, detector (app pool) | `SELECT/INSERT/UPDATE` on domain tables, `DELETE` limited to simulator-sourced rows through a `SECURITY DEFINER` reset function, no DDL |

`000_roles.sh` (LF line endings, enforced by `.gitattributes`) creates `livepulse_app` with a password read from the `APP_DB_PASSWORD` environment variable. No credential appears in any SQL file.

## 8. Time and Data Lifecycle

| Concern | Rule |
|---|---|
| Storage | All instants are `TIMESTAMPTZ` |
| Business day | `Asia/Kolkata`; "today" = `date_trunc('day', now())` in DB timezone; never computed from client or UTC |
| Operating hours | `opens_at` / `closes_at` are local `TIME`; the anomaly snapshot computes `open_minutes_today` in SQL |
| activity_events | Pruned after 48 h (scheduler, hourly) |
| anomalies | Resolved → visible 24 h → `archived_at` set; never deleted |
| Simulator rows | Kept until Reset; Reset deletes only `source = 'simulator'` rows |
| History | Seed rows are never modified, except seed-baseline open sessions, which Reset re-opens and re-ages |
