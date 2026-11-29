import { statement } from '../db/statement.js';

const IDENTITY_COLUMNS = `
    g.id, g.name, g.city, g.capacity, g.status,
    to_char(g.opens_at, 'HH24:MI') AS opens_at,
    to_char(g.closes_at, 'HH24:MI') AS closes_at`;

const listWithLiveStats = statement(
  'gyms_list_live',
  `SELECT ${IDENTITY_COLUMNS},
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
    ORDER BY g.name`,
);

const findById = statement(
  'gyms_find_by_id',
  `SELECT ${IDENTITY_COLUMNS} FROM gyms g WHERE g.id = $1`,
);

// Occupancy and today's takings come from the benchmark Q1 and Q2 access paths (partial
// open-session index, covering payments index); payments are read once for both figures.
const findWithLiveFigures = statement(
  'gyms_find_live',
  `SELECT ${IDENTITY_COLUMNS}, o.occupancy, r.revenue_today, r.payments_today
     FROM gyms g
    CROSS JOIN LATERAL (SELECT COUNT(*)::int AS occupancy
                          FROM checkins c
                         WHERE c.gym_id = g.id AND c.checked_out IS NULL) o
    CROSS JOIN LATERAL (SELECT COALESCE(SUM(p.amount), 0) AS revenue_today,
                               COUNT(*)::int AS payments_today
                          FROM payments p
                         WHERE p.gym_id = g.id AND p.paid_at >= CURRENT_DATE) r
    WHERE g.id = $1`,
);

const occupancyFor = statement(
  'gyms_occupancy_for',
  `SELECT gym_id, COUNT(*)::int AS current
     FROM checkins WHERE checked_out IS NULL AND gym_id = ANY($1::uuid[])
    GROUP BY gym_id`,
);

const todayRevenueFor = statement(
  'gyms_today_revenue_for',
  `SELECT gym_id, SUM(amount) AS total
     FROM payments WHERE paid_at >= CURRENT_DATE AND gym_id = ANY($1::uuid[])
    GROUP BY gym_id`,
);

/**
 * Gym directory and live operational figures.
 *
 * Every multi-gym read is a single statement that groups over the partial open-session index
 * and the covering payments index, so cost is independent of the number of gyms (no N+1).
 *
 * @param {import('pg').Pool} pool
 */
export function createGymsRepository(pool) {
  return {
    /** All gyms with occupancy, today's revenue and payments, and active anomaly counts. */
    async listWithLiveStats() {
      const { rows } = await pool.query(listWithLiveStats());
      return rows;
    },

    /** Gym names and capacities, cached by the realtime gateway. */
    async directory() {
      const { rows } = await pool.query('SELECT id, name, capacity FROM gyms');
      return rows;
    },

    /** @param {string} id */
    async findById(id) {
      const { rows } = await pool.query(findById([id]));
      return rows[0] ?? null;
    },

    /**
     * A gym with its live occupancy, today's revenue and payment count in one round trip.
     *
     * @param {string} id
     */
    async findWithLiveFigures(id) {
      const { rows } = await pool.query(findWithLiveFigures([id]));
      return rows[0] ?? null;
    },

    /**
     * Occupancy for a set of gyms, keyed by gym id.
     *
     * @param {string[]} ids
     * @returns {Promise<Map<string, number>>}
     */
    async occupancyFor(ids) {
      const { rows } = await pool.query(occupancyFor([ids]));
      return new Map(rows.map((row) => [row.gym_id, row.current]));
    },

    /**
     * Today's revenue for a set of gyms, keyed by gym id.
     *
     * @param {string[]} ids
     * @returns {Promise<Map<string, number>>}
     */
    async todayRevenueFor(ids) {
      const { rows } = await pool.query(todayRevenueFor([ids]));
      return new Map(rows.map((row) => [row.gym_id, row.total]));
    },
  };
}
