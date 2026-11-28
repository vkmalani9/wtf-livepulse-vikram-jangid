-- ---------------------------------------------------------------------------------------------
-- 006_seed_procedures.sql — set-based seed engine.
--
-- The backend builds a seed plan (backend/src/db/seeds/plan.js): every member with plan, status,
-- segment, join date, churn tier and open session, plus each gym's arrival-time distribution.
-- These functions materialise that plan in bulk with generate_series and INSERT … SELECT, so
-- ~265k check-ins load in seconds rather than through row-by-row inserts.
--
-- Conventions:
--   * every function receives the same JSONB plan and reads the shared reference time
--     `plan.now`, so all rows are dated consistently;
--   * day offsets count local calendar days back from today in the session timezone
--     (Asia/Kolkata); minutes are local minutes after midnight;
--   * the orchestrator runs all steps in one transaction with livepulse.bulk_load = 'on', so
--     per-row triggers stay idle and derived data is reconciled once at the end;
--   * temporary tables live only for that transaction (ON COMMIT DROP).
-- Execution is restricted to the owner role; the application role cannot run the seed.
-- ---------------------------------------------------------------------------------------------

-- Gyms ---------------------------------------------------------------------------------------

CREATE FUNCTION livepulse_seed_gyms(p_plan JSONB) RETURNS INTEGER
LANGUAGE plpgsql AS $$
DECLARE
  v_inserted INTEGER;
BEGIN
  INSERT INTO gyms (name, city, capacity, status, opens_at, closes_at)
  SELECT g->>'name', g->>'city', (g->>'capacity')::INTEGER, 'active',
         (g->>'opens_at')::TIME, (g->>'closes_at')::TIME
    FROM jsonb_array_elements(p_plan->'gyms') AS g
  ON CONFLICT (name) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  CREATE TEMP TABLE seed_gym_map (slug TEXT PRIMARY KEY, gym_id UUID NOT NULL) ON COMMIT DROP;
  INSERT INTO seed_gym_map (slug, gym_id)
  SELECT g->>'slug', gyms.id
    FROM jsonb_array_elements(p_plan->'gyms') AS g
    JOIN gyms ON gyms.name = g->>'name';

  RETURN v_inserted;
END;
$$;

-- Members ------------------------------------------------------------------------------------

CREATE FUNCTION livepulse_seed_members(p_plan JSONB) RETURNS INTEGER
LANGUAGE plpgsql AS $$
DECLARE
  v_today    TIMESTAMPTZ := date_trunc('day', (p_plan->>'now')::TIMESTAMPTZ);
  v_inserted INTEGER;
BEGIN
  CREATE TEMP TABLE seed_member_plan ON COMMIT DROP AS
  SELECT m.*,
         gm.gym_id,
         gen_random_uuid() AS member_id,
         v_today - make_interval(days => m.join_day) + make_interval(mins => m.join_minute) AS joined_at,
         make_interval(days => (p_plan->'durations'->>m.plan_type)::INTEGER) AS plan_length
    FROM jsonb_to_recordset(p_plan->'members') AS m(
           seq INTEGER, gym_slug TEXT, name TEXT, email TEXT, phone TEXT,
           plan_type TEXT, member_type TEXT, status TEXT, segment TEXT,
           join_day INTEGER, join_minute INTEGER,
           last_visit_day INTEGER, last_visit_minute INTEGER, stop_day INTEGER,
           visit_start_day INTEGER, visit_end_day INTEGER, inside_minutes_ago INTEGER)
    JOIN seed_gym_map gm ON gm.slug = m.gym_slug;

  CREATE UNIQUE INDEX ON seed_member_plan (member_id);

  -- plan_expires_at runs from the latest payment: renewal members paid twice.
  INSERT INTO members (id, gym_id, name, email, phone, plan_type, member_type, status,
                       joined_at, plan_expires_at, created_at)
  SELECT member_id, gym_id, name, email, phone, plan_type, member_type, status,
         joined_at,
         joined_at + plan_length * CASE WHEN member_type = 'renewal' THEN 2 ELSE 1 END,
         joined_at
    FROM seed_member_plan
   ORDER BY seq
  ON CONFLICT (email) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  RETURN v_inserted;
END;
$$;

-- Payments -----------------------------------------------------------------------------------

-- First payment at joining (within ±5 minutes, never after the reference time); renewal members
-- pay again exactly one plan period later.
CREATE FUNCTION livepulse_seed_payments(p_plan JSONB) RETURNS INTEGER
LANGUAGE plpgsql AS $$
DECLARE
  v_now      TIMESTAMPTZ := (p_plan->>'now')::TIMESTAMPTZ;
  v_inserted INTEGER;
BEGIN
  INSERT INTO payments (member_id, gym_id, amount, plan_type, payment_type, paid_at, source)
  SELECT member_id, gym_id, amount, plan_type, payment_type, paid_at, 'seed'
    FROM (
      SELECT p.member_id, p.gym_id,
             (p_plan->'prices'->>p.plan_type)::NUMERIC AS amount,
             p.plan_type,
             'new' AS payment_type,
             LEAST(p.joined_at + make_interval(secs => random() * 600 - 300),
                   v_now - INTERVAL '1 minute') AS paid_at
        FROM seed_member_plan p
      UNION ALL
      SELECT p.member_id, p.gym_id,
             (p_plan->'prices'->>p.plan_type)::NUMERIC,
             p.plan_type,
             'renewal',
             p.joined_at + p.plan_length
        FROM seed_member_plan p
       WHERE p.member_type = 'renewal'
    ) planned
   ORDER BY paid_at;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  RETURN v_inserted;
END;
$$;

-- Check-ins ----------------------------------------------------------------------------------

-- Visits are generated per member-day with a weekday-weighted rate calibrated to the target
-- volume; each visit's time comes from the gym's arrival-time quantiles (hourly multipliers
-- clipped to opening hours). Closed history stops before the reference time; the zero-check-in
-- gym stays silent for its configured window; open sessions and churn members' final visits are
-- inserted explicitly. Rows are written in check-in order to keep the BRIN index effective.
CREATE FUNCTION livepulse_seed_checkins(p_plan JSONB) RETURNS INTEGER
LANGUAGE plpgsql AS $$
DECLARE
  v_now            TIMESTAMPTZ := (p_plan->>'now')::TIMESTAMPTZ;
  v_today          TIMESTAMPTZ := date_trunc('day', (p_plan->>'now')::TIMESTAMPTZ);
  v_closed_cutoff  TIMESTAMPTZ := v_now
                     - make_interval(mins => (p_plan->>'closed_history_cutoff_minutes')::INTEGER);
  v_silent_slug    TEXT := p_plan->>'zero_checkin_gym_slug';
  v_silent_cutoff  TIMESTAMPTZ := v_now
                     - make_interval(mins => (p_plan->>'zero_checkin_gym_cutoff_minutes')::INTEGER);
  v_quantiles      INTEGER := (p_plan->>'minute_quantile_count')::INTEGER;
  v_weights        NUMERIC[] := ARRAY(
                     SELECT value::NUMERIC
                       FROM jsonb_array_elements_text(p_plan->'weekday_multipliers'));
  v_weight_total   NUMERIC;
  v_rate           NUMERIC;
  v_inserted       INTEGER;
BEGIN
  CREATE TEMP TABLE seed_minute_quantile (
    gym_slug TEXT NOT NULL,
    q        INTEGER NOT NULL,
    minute   INTEGER NOT NULL,
    PRIMARY KEY (gym_slug, q)
  ) ON COMMIT DROP;

  INSERT INTO seed_minute_quantile (gym_slug, q, minute)
  SELECT gym.key, (quantile.ordinality - 1)::INTEGER, quantile.value::INTEGER
    FROM jsonb_each(p_plan->'minute_quantiles') AS gym
   CROSS JOIN LATERAL jsonb_array_elements_text(gym.value) WITH ORDINALITY AS quantile(value, ordinality);

  CREATE TEMP TABLE seed_visit_day ON COMMIT DROP AS
  SELECT p.member_id, p.gym_id, p.gym_slug, p.inside_minutes_ago, d.day,
         v_weights[EXTRACT(DOW FROM v_today - make_interval(days => d.day))::INTEGER + 1] AS weight
    FROM seed_member_plan p
   CROSS JOIN LATERAL generate_series(p.visit_end_day, p.visit_start_day) AS d(day)
   WHERE p.visit_start_day >= p.visit_end_day;

  SELECT sum(weight) INTO v_weight_total FROM seed_visit_day;
  v_rate := (p_plan->>'visit_target')::NUMERIC / NULLIF(v_weight_total, 0);

  -- Expected visits per member-day = weight × rate; the fractional part becomes a Bernoulli
  -- draw so the total converges on the target. Quantile indexes are drawn before the join,
  -- because a volatile expression inside a join condition would be re-evaluated per pair.
  CREATE TEMP TABLE seed_visit ON COMMIT DROP AS
  WITH expanded AS MATERIALIZED (
    SELECT v.member_id, v.gym_id, v.gym_slug, v.inside_minutes_ago, v.day,
           floor(random() * v_quantiles)::INTEGER AS q,
           floor(random() * 60)::INTEGER AS second,
           45 + floor(random() * 46)::INTEGER AS duration
      FROM seed_visit_day v
     CROSS JOIN LATERAL generate_series(
             1,
             floor(v.weight * v_rate)::INTEGER
               + (random() < (v.weight * v_rate - floor(v.weight * v_rate)))::INTEGER
           ) AS visit(n)
  )
  SELECT e.member_id, e.gym_id, e.gym_slug, e.inside_minutes_ago, e.duration,
         v_today - make_interval(days => e.day)
                 + make_interval(mins => mq.minute, secs => e.second) AS checked_in
    FROM expanded e
    JOIN seed_minute_quantile mq ON mq.gym_slug = e.gym_slug AND mq.q = e.q;

  INSERT INTO checkins (member_id, gym_id, checked_in, checked_out, source)
  SELECT member_id, gym_id, checked_in, checked_out, 'seed'
    FROM (
      -- Generated history, without overlapping sessions for the same member.
      SELECT member_id, gym_id, checked_in,
             checked_in + make_interval(mins => duration) AS checked_out
        FROM (
          SELECT s.*,
                 lag(s.checked_in) OVER (PARTITION BY s.member_id ORDER BY s.checked_in) AS previous_in
            FROM seed_visit s
           WHERE s.checked_in <= CASE WHEN s.gym_slug = v_silent_slug
                                      THEN v_silent_cutoff ELSE v_closed_cutoff END
             AND (s.inside_minutes_ago IS NULL
                  OR s.checked_in <= v_now - make_interval(mins => s.inside_minutes_ago + 100))
        ) candidate
       WHERE previous_in IS NULL OR checked_in - previous_in >= INTERVAL '100 minutes'

      UNION ALL

      -- Churn members' final visit, which fixes their last_checkin_at inside their tier.
      SELECT p.member_id, p.gym_id, visit.at,
             visit.at + make_interval(mins => 45 + floor(random() * 46)::INTEGER)
        FROM seed_member_plan p
       CROSS JOIN LATERAL (
         SELECT v_today - make_interval(days => p.last_visit_day)
                        + make_interval(mins => p.last_visit_minute) AS at
       ) visit
       WHERE p.last_visit_day IS NOT NULL

      UNION ALL

      -- Members inside the gym right now.
      SELECT p.member_id, p.gym_id,
             v_now - make_interval(mins => p.inside_minutes_ago, secs => floor(random() * 60)::INTEGER),
             NULL
        FROM seed_member_plan p
       WHERE p.inside_minutes_ago IS NOT NULL
    ) all_visits
   ORDER BY checked_in;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  RETURN v_inserted;
END;
$$;

-- Finalise -----------------------------------------------------------------------------------

-- Reconciles derived data, records the Reset baseline and recent activity, populates the
-- heatmap view and writes the watermark that makes later start-ups skip seeding.
CREATE FUNCTION livepulse_seed_finalize(p_plan JSONB, p_backfill_events INTEGER) RETURNS JSONB
LANGUAGE plpgsql AS $$
DECLARE
  v_now      TIMESTAMPTZ := (p_plan->>'now')::TIMESTAMPTZ;
  v_summary  JSONB;
BEGIN
  UPDATE members m
     SET last_checkin_at = latest.checked_in
    FROM (SELECT member_id, max(checked_in) AS checked_in FROM checkins GROUP BY member_id) latest
   WHERE m.id = latest.member_id;

  INSERT INTO seed_baseline_open_sessions (checkin_id, seeded_offset)
  SELECT id, v_now - checked_in FROM checkins WHERE checked_out IS NULL;

  INSERT INTO activity_events (type, gym_id, member_id, ref_id, amount, plan_type, source, occurred_at)
  SELECT type, gym_id, member_id, ref_id, amount, plan_type, 'seed', occurred_at
    FROM (
      SELECT *
        FROM (
          SELECT 'CHECKIN' AS type, gym_id, member_id, id::TEXT AS ref_id,
                 NULL::NUMERIC AS amount, NULL::TEXT AS plan_type, checked_in AS occurred_at
            FROM checkins
           WHERE checked_in >= v_now - INTERVAL '24 hours'
          UNION ALL
          SELECT 'CHECKOUT', gym_id, member_id, id::TEXT, NULL, NULL, checked_out
            FROM checkins
           WHERE checked_out >= v_now - INTERVAL '24 hours' AND checked_out <= v_now
          UNION ALL
          SELECT 'PAYMENT', gym_id, member_id, id::TEXT, amount, plan_type, paid_at
            FROM payments
           WHERE paid_at >= v_now - INTERVAL '24 hours'
        ) recent
       ORDER BY occurred_at DESC
       LIMIT p_backfill_events
    ) latest
   ORDER BY occurred_at;

  REFRESH MATERIALIZED VIEW gym_hourly_stats;

  SELECT jsonb_build_object(
           'gyms', (SELECT count(*) FROM gyms),
           'members', (SELECT count(*) FROM members),
           'checkins', (SELECT count(*) FROM checkins),
           'open_checkins', (SELECT count(*) FROM checkins WHERE checked_out IS NULL),
           'payments', (SELECT count(*) FROM payments),
           'activity_events', (SELECT count(*) FROM activity_events))
    INTO v_summary;

  INSERT INTO seed_meta (key, value)
  VALUES ('seed', jsonb_build_object('seeded_at', v_now, 'version', 1, 'counts', v_summary));

  RETURN v_summary;
END;
$$;

REVOKE ALL ON FUNCTION livepulse_seed_gyms(JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION livepulse_seed_members(JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION livepulse_seed_payments(JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION livepulse_seed_checkins(JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION livepulse_seed_finalize(JSONB, INTEGER) FROM PUBLIC;
