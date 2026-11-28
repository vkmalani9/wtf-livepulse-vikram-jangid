import { PLAN_PRICES_INR, SIMULATOR_SETTINGS } from '@livepulse/contracts';

/**
 * Writes performed by the simulator. Each tick runs in one transaction tagged with
 * `livepulse.actor = 'simulator'`, so every resulting outbox event is attributable and Reset
 * can remove it.
 *
 * @param {import('pg').Pool} pool
 */
export function createSimulatorRepository(pool) {
  return {
    /** Gyms with current occupancy, the planner's input. */
    async gymStates() {
      const { rows } = await pool.query(`
        SELECT g.id, g.name, g.capacity,
               to_char(g.opens_at, 'HH24:MI') AS opens_at,
               to_char(g.closes_at, 'HH24:MI') AS closes_at,
               COALESCE(o.open_sessions, 0)::int AS occupancy
          FROM gyms g
          LEFT JOIN (SELECT gym_id, COUNT(*) AS open_sessions
                       FROM checkins WHERE checked_out IS NULL GROUP BY gym_id) o ON o.gym_id = g.id
         WHERE g.status = 'active'`);
      return rows;
    },

    /**
     * Applies a tick plan atomically: departures, arrivals and payments.
     *
     * @param {import('../domain/simulation.js').TickPlan} plan
     * @returns {Promise<{ checkins: number, checkouts: number, payments: number }>}
     */
    async applyTick(plan) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL livepulse.actor = 'simulator'");

        // Departures: sessions whose age exceeds a per-session random length, at most
        // `maxCheckouts` per gym so a backlog of due sessions drains smoothly over ticks.
        const checkouts = await client.query(
          `WITH limits AS (
             SELECT * FROM unnest($1::uuid[], $2::int[]) AS l(gym_id, max_checkouts)
           ),
           due AS (
             SELECT c.id, c.gym_id,
                    ROW_NUMBER() OVER (PARTITION BY c.gym_id ORDER BY c.checked_in) AS position
               FROM checkins c
              WHERE c.checked_out IS NULL
                AND c.checked_in < NOW()
                      - make_interval(secs => $3::float8 + random() * ($4::float8 - $3::float8))
           )
           UPDATE checkins c SET checked_out = NOW()
             FROM due JOIN limits ON limits.gym_id = due.gym_id
            WHERE c.id = due.id AND due.position <= limits.max_checkouts`,
          [
            plan.gyms.map((gym) => gym.gymId),
            plan.gyms.map((gym) => gym.maxCheckouts),
            plan.sessionAge.minSeconds,
            plan.sessionAge.maxSeconds,
          ],
        );

        // Arrivals: random active, recently seen members of each gym who are not inside. The
        // partial unique index on open sessions guarantees nobody is checked in twice.
        const arrivals = plan.gyms.filter((gym) => gym.arrivals > 0);
        const checkins = arrivals.length
          ? await client.query(
              `WITH wanted AS (
                 SELECT * FROM unnest($1::uuid[], $2::int[]) AS w(gym_id, arrivals)
               )
               INSERT INTO checkins (member_id, gym_id, checked_in, source)
               SELECT picked.id, wanted.gym_id, NOW(), 'simulator'
                 FROM wanted
                 CROSS JOIN LATERAL (
                   SELECT m.id FROM members m
                    WHERE m.gym_id = wanted.gym_id
                      AND m.status = 'active'
                      AND m.last_checkin_at > NOW() - make_interval(days => $3)
                      AND NOT EXISTS (SELECT 1 FROM checkins open_session
                                       WHERE open_session.member_id = m.id
                                         AND open_session.checked_out IS NULL)
                    ORDER BY random()
                    LIMIT wanted.arrivals
                 ) picked
               ON CONFLICT (member_id) WHERE checked_out IS NULL DO NOTHING`,
              [
                arrivals.map((gym) => gym.gymId),
                arrivals.map((gym) => gym.arrivals),
                SIMULATOR_SETTINGS.churnExclusionDays,
              ],
            )
          : { rowCount: 0 };

        const paying = plan.gyms.filter((gym) => gym.payment).map((gym) => gym.gymId);
        const payments = paying.length
          ? await client.query(
              `INSERT INTO payments (member_id, gym_id, amount, plan_type, payment_type, paid_at, source)
               SELECT picked.id, picked.gym_id,
                      CASE picked.plan_type WHEN 'monthly' THEN $2::numeric
                                            WHEN 'quarterly' THEN $3::numeric
                                            ELSE $4::numeric END,
                      picked.plan_type, 'renewal', NOW(), 'simulator'
                 FROM unnest($1::uuid[]) AS paying(gym_id)
                 CROSS JOIN LATERAL (
                   SELECT m.id, m.gym_id, m.plan_type FROM members m
                    WHERE m.gym_id = paying.gym_id AND m.status = 'active'
                    ORDER BY random() LIMIT 1
                 ) picked`,
              [paying, PLAN_PRICES_INR.monthly, PLAN_PRICES_INR.quarterly, PLAN_PRICES_INR.annual],
            )
          : { rowCount: 0 };

        await client.query('COMMIT');
        return {
          checkins: checkins.rowCount ?? 0,
          checkouts: checkouts.rowCount ?? 0,
          payments: payments.rowCount ?? 0,
        };
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },

    /** Restores the post-seed state through the owner-defined reset function. */
    async resetToBaseline() {
      const { rows } = await pool.query('SELECT livepulse_reset_to_baseline() AS summary');
      return rows[0].summary;
    },
  };
}
