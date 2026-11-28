-- ---------------------------------------------------------------------------------------------
-- 002_schema.sql — core domain tables.
--
-- Column names, types, defaults, CHECK constraints and foreign-key actions follow the product
-- specification exactly. Additions are limited to:
--   * uniqueness the specification states in prose (gym names, member emails);
--   * `source` on check-ins and payments, recording whether a row came from the seed or was
--     generated at runtime, so "Reset to baseline" removes runtime rows without touching history;
--   * `anomalies.archived_at`, so resolved anomalies leave the operational view after 24 hours
--     without being deleted;
--   * two seed bookkeeping tables that make start-up idempotent and Reset exact.
-- ---------------------------------------------------------------------------------------------

CREATE TABLE gyms (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  city        TEXT NOT NULL,
  address     TEXT,
  capacity    INTEGER NOT NULL CHECK (capacity > 0),
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'maintenance')),
  opens_at    TIME NOT NULL DEFAULT '06:00',
  closes_at   TIME NOT NULL DEFAULT '22:00',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_gyms_name UNIQUE (name),
  CONSTRAINT ck_gyms_hours CHECK (closes_at > opens_at)
);

CREATE TABLE members (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id           UUID NOT NULL REFERENCES gyms(id) ON DELETE RESTRICT,
  name             TEXT NOT NULL,
  email            TEXT,
  phone            TEXT,
  plan_type        TEXT NOT NULL CHECK (plan_type IN ('monthly', 'quarterly', 'annual')),
  member_type      TEXT NOT NULL DEFAULT 'new' CHECK (member_type IN ('new', 'renewal')),
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'frozen')),
  joined_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  plan_expires_at  TIMESTAMPTZ NOT NULL,
  last_checkin_at  TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_members_email UNIQUE (email)
);

CREATE TABLE checkins (
  id           BIGSERIAL PRIMARY KEY,
  member_id    UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  gym_id       UUID NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
  checked_in   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  checked_out  TIMESTAMPTZ,
  duration_min INTEGER GENERATED ALWAYS AS (
    CASE WHEN checked_out IS NOT NULL
    THEN EXTRACT(EPOCH FROM (checked_out - checked_in))/60
    ELSE NULL END
  ) STORED,
  -- Runtime rows default to 'simulator'; only the seed writes 'seed' explicitly.
  source       TEXT NOT NULL DEFAULT 'simulator' CHECK (source IN ('seed', 'simulator')),
  CONSTRAINT ck_checkins_order CHECK (checked_out IS NULL OR checked_out >= checked_in)
);

CREATE TABLE payments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id    UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  gym_id       UUID NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
  amount       NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  plan_type    TEXT NOT NULL,
  payment_type TEXT NOT NULL DEFAULT 'new' CHECK (payment_type IN ('new', 'renewal')),
  paid_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes        TEXT,
  source       TEXT NOT NULL DEFAULT 'simulator' CHECK (source IN ('seed', 'simulator'))
);

CREATE TABLE anomalies (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id       UUID NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
  type         TEXT NOT NULL CHECK (type IN ('zero_checkins', 'capacity_breach', 'revenue_drop')),
  severity     TEXT NOT NULL CHECK (severity IN ('warning', 'critical')),
  message      TEXT NOT NULL,
  resolved     BOOLEAN NOT NULL DEFAULT FALSE,
  dismissed    BOOLEAN NOT NULL DEFAULT FALSE,
  detected_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at  TIMESTAMPTZ,
  archived_at  TIMESTAMPTZ,
  CONSTRAINT ck_anomalies_resolution CHECK (resolved = (resolved_at IS NOT NULL)),
  CONSTRAINT ck_anomalies_archive CHECK (archived_at IS NULL OR resolved)
);

-- Seed watermark: one row per completed seed. Its presence makes start-up skip seeding.
CREATE TABLE seed_meta (
  key         TEXT PRIMARY KEY,
  value       JSONB NOT NULL,
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Open sessions created by the seed, with their age at seed time. Reset re-opens exactly these
-- sessions and re-ages them relative to the current time, restoring post-seed occupancy.
CREATE TABLE seed_baseline_open_sessions (
  checkin_id     BIGINT PRIMARY KEY REFERENCES checkins(id) ON DELETE CASCADE,
  seeded_offset  INTERVAL NOT NULL CHECK (seeded_offset >= INTERVAL '0')
);
