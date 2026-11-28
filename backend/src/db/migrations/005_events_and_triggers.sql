-- ---------------------------------------------------------------------------------------------
-- 005_events_and_triggers.sql — activity outbox, real-time notification and integrity triggers.
--
-- Every committed domain change (check-in, check-out, payment, anomaly lifecycle) appends one
-- row to `activity_events` in the same transaction, and every appended row is published with
-- pg_notify on channel `livepulse_events`. Consequences:
--   * any writer produces live UI updates — simulator, API, tests or manual SQL;
--   * notifications are delivered on commit only, so rolled-back work is never broadcast;
--   * the activity feed reads one small, append-only table in id order.
--
-- Session settings read by the triggers:
--   livepulse.bulk_load = 'on'      skip per-row side effects during the seed; the seed
--                                    reconciles derived columns and backfills events itself.
--   livepulse.actor     = '<source>' provenance recorded on events (e.g. 'simulator'), so Reset
--                                    can remove events caused by runtime activity.
-- ---------------------------------------------------------------------------------------------

CREATE TABLE activity_events (
  id           BIGSERIAL PRIMARY KEY,
  type         TEXT NOT NULL CHECK (type IN (
                 'CHECKIN', 'CHECKOUT', 'PAYMENT',
                 'ANOMALY_DETECTED', 'ANOMALY_RESOLVED', 'ANOMALY_DISMISSED')),
  gym_id       UUID NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
  member_id    UUID,
  ref_id       TEXT NOT NULL,
  amount       NUMERIC(10, 2),
  plan_type    TEXT,
  source       TEXT NOT NULL CHECK (source IN ('seed', 'simulator', 'system')),
  occurred_at  TIMESTAMPTZ NOT NULL
);

-- Gym-scoped recent events for the live snapshot endpoint.
CREATE INDEX idx_activity_gym_recent ON activity_events (gym_id, id DESC);

-- Retention pruning by age; the table is append-only, so time correlates with physical order.
CREATE INDEX idx_activity_occurred_brin ON activity_events USING BRIN (occurred_at);

-- Helpers ------------------------------------------------------------------------------------

CREATE FUNCTION livepulse_bulk_load_active() RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('livepulse.bulk_load', true), '') = 'on'
$$;

CREATE FUNCTION livepulse_event_source(p_default TEXT) RETURNS TEXT
LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN current_setting('livepulse.actor', true) IN ('seed', 'simulator', 'system')
      THEN current_setting('livepulse.actor', true)
    ELSE p_default
  END
$$;

-- Outbox → notification ----------------------------------------------------------------------

CREATE FUNCTION livepulse_notify_activity() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF livepulse_bulk_load_active() THEN
    RETURN NULL;
  END IF;
  -- Compact payload (~250 bytes, well under the 8 KB NOTIFY limit); names and aggregates are
  -- added by the realtime gateway in batches.
  PERFORM pg_notify('livepulse_events', json_build_object(
    'id', NEW.id,
    'type', NEW.type,
    'gym_id', NEW.gym_id,
    'member_id', NEW.member_id,
    'ref_id', NEW.ref_id,
    'amount', NEW.amount,
    'plan_type', NEW.plan_type,
    'source', NEW.source,
    'occurred_at', NEW.occurred_at
  )::text);
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_activity_notify
  AFTER INSERT ON activity_events
  FOR EACH ROW EXECUTE FUNCTION livepulse_notify_activity();

-- Check-ins ----------------------------------------------------------------------------------

CREATE FUNCTION livepulse_checkin_event() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF livepulse_bulk_load_active() THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO activity_events (type, gym_id, member_id, ref_id, source, occurred_at)
    VALUES ('CHECKIN', NEW.gym_id, NEW.member_id, NEW.id::text,
            livepulse_event_source(NEW.source), NEW.checked_in);
  ELSE
    INSERT INTO activity_events (type, gym_id, member_id, ref_id, source, occurred_at)
    VALUES ('CHECKOUT', NEW.gym_id, NEW.member_id, NEW.id::text,
            livepulse_event_source(NEW.source), NEW.checked_out);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_checkins_event_insert
  AFTER INSERT ON checkins
  FOR EACH ROW EXECUTE FUNCTION livepulse_checkin_event();

-- Only the transition from open to closed is a check-out; re-opening a session during Reset
-- is bookkeeping and emits nothing.
CREATE TRIGGER trg_checkins_event_checkout
  AFTER UPDATE OF checked_out ON checkins
  FOR EACH ROW
  WHEN (OLD.checked_out IS NULL AND NEW.checked_out IS NOT NULL)
  EXECUTE FUNCTION livepulse_checkin_event();

-- Keeps members.last_checkin_at equal to the member's latest check-in for live data. GREATEST
-- makes it order-independent if visits are ever inserted out of time order.
CREATE FUNCTION livepulse_member_last_checkin() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF livepulse_bulk_load_active() THEN
    RETURN NULL;
  END IF;
  UPDATE members
     SET last_checkin_at = GREATEST(coalesce(last_checkin_at, NEW.checked_in), NEW.checked_in)
   WHERE id = NEW.member_id;
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_member_last_checkin
  AFTER INSERT ON checkins
  FOR EACH ROW EXECUTE FUNCTION livepulse_member_last_checkin();

-- Payments -----------------------------------------------------------------------------------

CREATE FUNCTION livepulse_payment_event() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF livepulse_bulk_load_active() THEN
    RETURN NULL;
  END IF;
  INSERT INTO activity_events (type, gym_id, member_id, ref_id, amount, plan_type, source, occurred_at)
  VALUES ('PAYMENT', NEW.gym_id, NEW.member_id, NEW.id::text, NEW.amount, NEW.plan_type,
          livepulse_event_source(NEW.source), NEW.paid_at);
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_payments_event
  AFTER INSERT ON payments
  FOR EACH ROW EXECUTE FUNCTION livepulse_payment_event();

-- Anomalies ----------------------------------------------------------------------------------

CREATE FUNCTION livepulse_anomaly_event() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO activity_events (type, gym_id, ref_id, source, occurred_at)
    VALUES ('ANOMALY_DETECTED', NEW.gym_id, NEW.id::text,
            livepulse_event_source('system'), NEW.detected_at);
  ELSIF NOT OLD.resolved AND NEW.resolved THEN
    INSERT INTO activity_events (type, gym_id, ref_id, source, occurred_at)
    VALUES ('ANOMALY_RESOLVED', NEW.gym_id, NEW.id::text,
            livepulse_event_source('system'), NEW.resolved_at);
  ELSIF NOT OLD.dismissed AND NEW.dismissed THEN
    INSERT INTO activity_events (type, gym_id, ref_id, source, occurred_at)
    VALUES ('ANOMALY_DISMISSED', NEW.gym_id, NEW.id::text,
            livepulse_event_source('system'), now());
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_anomalies_event
  AFTER INSERT OR UPDATE OF resolved, dismissed ON anomalies
  FOR EACH ROW EXECUTE FUNCTION livepulse_anomaly_event();

-- Gyms ---------------------------------------------------------------------------------------

CREATE FUNCTION livepulse_touch_updated_at() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_gyms_touch
  BEFORE UPDATE ON gyms
  FOR EACH ROW EXECUTE FUNCTION livepulse_touch_updated_at();

-- Reset to baseline --------------------------------------------------------------------------

-- Restores the post-seed state while preserving history:
--   1. removes every row generated at runtime (simulator check-ins, payments and their events);
--   2. re-opens the seed's open sessions and re-ages them relative to now, so occupancy and
--      session ages look exactly as they did right after seeding;
--   3. recomputes last_checkin_at for every member the runtime touched.
-- SECURITY DEFINER lets the least-privilege application role perform these deletes through
-- this single audited entry point without holding DELETE on the tables.
CREATE FUNCTION livepulse_reset_to_baseline() RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seeded_at          TIMESTAMPTZ;
  v_events_removed     INTEGER;
  v_payments_removed   INTEGER;
  v_checkins_removed   INTEGER;
  v_sessions_restored  INTEGER;
BEGIN
  SELECT (value->>'seeded_at')::timestamptz INTO v_seeded_at FROM seed_meta WHERE key = 'seed';
  IF v_seeded_at IS NULL THEN
    RAISE EXCEPTION 'reset requires a completed seed' USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  PERFORM set_config('livepulse.bulk_load', 'on', true);

  DELETE FROM activity_events WHERE source = 'simulator';
  GET DIAGNOSTICS v_events_removed = ROW_COUNT;

  DELETE FROM payments WHERE source = 'simulator';
  GET DIAGNOSTICS v_payments_removed = ROW_COUNT;

  CREATE TEMP TABLE reset_touched_members ON COMMIT DROP AS
    SELECT DISTINCT member_id FROM checkins WHERE source = 'simulator'
    UNION
    SELECT c.member_id FROM checkins c JOIN seed_baseline_open_sessions b ON b.checkin_id = c.id;

  DELETE FROM checkins WHERE source = 'simulator';
  GET DIAGNOSTICS v_checkins_removed = ROW_COUNT;

  UPDATE checkins c
     SET checked_out = NULL,
         checked_in  = now() - b.seeded_offset
    FROM seed_baseline_open_sessions b
   WHERE c.id = b.checkin_id;
  GET DIAGNOSTICS v_sessions_restored = ROW_COUNT;

  UPDATE members m
     SET last_checkin_at = latest.checked_in
    FROM (
      SELECT t.member_id,
             (SELECT max(c.checked_in) FROM checkins c WHERE c.member_id = t.member_id) AS checked_in
        FROM reset_touched_members t
    ) latest
   WHERE m.id = latest.member_id;

  PERFORM set_config('livepulse.bulk_load', 'off', true);

  RETURN jsonb_build_object(
    'events_removed', v_events_removed,
    'payments_removed', v_payments_removed,
    'checkins_removed', v_checkins_removed,
    'sessions_restored', v_sessions_restored
  );
END;
$$;

REVOKE ALL ON FUNCTION livepulse_reset_to_baseline() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION livepulse_reset_to_baseline() TO livepulse_app;
