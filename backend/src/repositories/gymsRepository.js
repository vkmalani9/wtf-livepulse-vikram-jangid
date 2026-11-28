/**
 * Gym directory and live operational figures.
 *
 * Every multi-gym read is a single statement that groups over the partial open-session index
 * and the covering payments index, so cost is independent of the number of gyms (no N+1).
 *
 * @param {import('pg').Pool} pool
 */
export function createGymsRepository(pool) {
  const identityColumns = `
    g.id, g.name, g.city, g.capacity, g.status,
    to_char(g.opens_at, 'HH24:MI') AS opens_at,
    to_char(g.closes_at, 'HH24:MI') AS closes_at`;

  return {
    /** All gyms with occupancy, today's revenue and payments, and active anomaly counts. */
    async listWithLiveStats() {
      const { rows } = await pool.query(`
        SELECT ${identityColumns},
               COALESCE(o.open_sessions, 0)::int AS current_occupancy,
               COALESCE(r.revenue, 0) AS today_revenue,
               COALESCE(r.payments, 0)::int AS today_payments,
               COALESCE(a.active, 0)::int AS active_anomalies
          FROM gyms g
          LEFT JOIN (SELECT gym_id, COUNT(*) AS open_sessions
                       FROM checkins WHERE checked_out IS NULL GROUP BY gym_id) o ON o.gym_id = g.id
          LEFT JOIN (SELECT gym_id, SUM(amount) AS revenue, COUNT(*) AS payments
                       FROM payments WHERE paid_at >= CURRENT_DATE GROUP BY gym_id) r ON r.gym_id = g.id
          LEFT JOIN (SELECT gym_id, COUNT(*) AS active
                       FROM anomalies WHERE resolved = FALSE AND dismissed = FALSE
                      GROUP BY gym_id) a ON a.gym_id = g.id
         ORDER BY g.name`);
      return rows;
    },

    /** Gym names and capacities, cached by the realtime gateway. */
    async directory() {
      const { rows } = await pool.query('SELECT id, name, capacity FROM gyms');
      return rows;
    },

    /** @param {string} id */
    async findById(id) {
      const { rows } = await pool.query(`SELECT ${identityColumns} FROM gyms g WHERE g.id = $1`, [
        id,
      ]);
      return rows[0] ?? null;
    },

    /** Live occupancy for one gym (benchmark Q1 access path). @param {string} id */
    async occupancy(id) {
      const { rows } = await pool.query(
        'SELECT COUNT(*)::int AS current FROM checkins WHERE gym_id = $1 AND checked_out IS NULL',
        [id],
      );
      return rows[0].current;
    },

    /** Today's revenue and payment count for one gym (benchmark Q2 access path). @param {string} id */
    async todayRevenue(id) {
      const { rows } = await pool.query(
        `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*)::int AS payments
           FROM payments WHERE gym_id = $1 AND paid_at >= CURRENT_DATE`,
        [id],
      );
      return rows[0];
    },

    /**
     * Occupancy for a set of gyms, keyed by gym id.
     *
     * @param {string[]} ids
     * @returns {Promise<Map<string, number>>}
     */
    async occupancyFor(ids) {
      const { rows } = await pool.query(
        `SELECT gym_id, COUNT(*)::int AS current
           FROM checkins WHERE checked_out IS NULL AND gym_id = ANY($1::uuid[])
          GROUP BY gym_id`,
        [ids],
      );
      return new Map(rows.map((row) => [row.gym_id, row.current]));
    },

    /**
     * Today's revenue for a set of gyms, keyed by gym id.
     *
     * @param {string[]} ids
     * @returns {Promise<Map<string, number>>}
     */
    async todayRevenueFor(ids) {
      const { rows } = await pool.query(
        `SELECT gym_id, SUM(amount) AS total
           FROM payments WHERE paid_at >= CURRENT_DATE AND gym_id = ANY($1::uuid[])
          GROUP BY gym_id`,
        [ids],
      );
      return new Map(rows.map((row) => [row.gym_id, row.total]));
    },
  };
}
