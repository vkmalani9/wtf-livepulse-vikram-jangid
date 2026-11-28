-- ---------------------------------------------------------------------------------------------
-- 003_indexes.sql — index catalogue.
--
-- Every index serves a named access path (docs/data/data-architecture.md §4). Indexes required
-- by the specification keep their names and key columns; some gain INCLUDE columns so the read
-- they serve becomes an index-only scan. No query in the system may sequentially scan
-- `checkins` or `payments`; scripts/plan-check enforces that against seeded data.
-- ---------------------------------------------------------------------------------------------

-- members ------------------------------------------------------------------------------------

-- Churn risk across all gyms (benchmark Q3). Partial on active members: inactive and frozen
-- members can never be at risk, so they are excluded from the index entirely and the status
-- predicate is satisfied by index membership alone.
CREATE INDEX idx_members_churn_risk
  ON members (last_checkin_at)
  WHERE status = 'active';

-- Gym-scoped member lookups and foreign-key support.
CREATE INDEX idx_members_gym_id ON members (gym_id);

-- Churn panel for one gym: equality on gym, range on last visit, active members only.
CREATE INDEX idx_members_gym_churn
  ON members (gym_id, last_checkin_at)
  WHERE status = 'active';

-- checkins -----------------------------------------------------------------------------------

-- Time-range scans (materialized view refresh, analytics windows). Rows are physically
-- appended in check-in order, so block ranges correlate tightly with time and a BRIN index of
-- a few kilobytes prunes almost every block; a B-tree over 265k timestamps would cost megabytes.
CREATE INDEX idx_checkins_time_brin ON checkins USING BRIN (checked_in);

-- Live occupancy (benchmark Q1), the most frequent query in the system. Partial on open
-- sessions only: the index holds the few hundred people currently inside rather than the whole
-- visit history, so it stays tiny and hot regardless of history length.
CREATE INDEX idx_checkins_live_occupancy
  ON checkins (gym_id, checked_out)
  WHERE checked_out IS NULL;

-- Member visit history and "latest visit per member".
CREATE INDEX idx_checkins_member ON checkins (member_id, checked_in DESC);

-- Latest check-in per gym for the zero-check-in rule: one short descending probe per gym.
CREATE INDEX idx_checkins_gym_recent ON checkins (gym_id, checked_in DESC);

-- Invariant: a member can hold at most one open session. Enforced by the database so
-- concurrent simulator ticks cannot check the same member in twice.
CREATE UNIQUE INDEX uq_checkins_one_open_per_member
  ON checkins (member_id)
  WHERE checked_out IS NULL;

-- payments -----------------------------------------------------------------------------------

-- Today's revenue per gym (benchmark Q2), revenue by plan, new-versus-renewal mix and the
-- revenue-drop comparison: equality on gym, range on time. INCLUDE carries every column those
-- reads aggregate, so they are answered from the index without visiting the table.
CREATE INDEX idx_payments_gym_date
  ON payments (gym_id, paid_at DESC)
  INCLUDE (amount, plan_type, payment_type);

-- Cross-gym revenue for a time window (benchmark Q5) and the all-gym daily total. Covering
-- (gym_id, amount) lets a range scan feed the GROUP BY as an index-only scan.
CREATE INDEX idx_payments_date
  ON payments (paid_at DESC)
  INCLUDE (gym_id, amount);

-- anomalies ----------------------------------------------------------------------------------

-- Active anomalies for one gym. Partial on unresolved rows, which are a handful at any time.
CREATE INDEX idx_anomalies_active
  ON anomalies (gym_id, detected_at DESC)
  WHERE resolved = FALSE;

-- Active anomalies across all gyms ordered by detection time (benchmark Q6): matches the
-- ORDER BY directly, so no sort step is needed.
CREATE INDEX idx_anomalies_active_recent
  ON anomalies (detected_at DESC)
  WHERE resolved = FALSE;

-- Invariant: at most one unresolved anomaly per gym and type. Detector writes use
-- ON CONFLICT DO NOTHING against this index, which makes detection idempotent.
CREATE UNIQUE INDEX uq_anomalies_open_per_gym_type
  ON anomalies (gym_id, type)
  WHERE resolved = FALSE;

-- Archiver: resolved anomalies still visible in the operational view.
CREATE INDEX idx_anomalies_archive_due
  ON anomalies (resolved_at)
  WHERE resolved = TRUE AND archived_at IS NULL;
