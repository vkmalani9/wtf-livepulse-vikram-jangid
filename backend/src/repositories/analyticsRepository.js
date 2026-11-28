/**
 * Analytics reads. The heatmap reads the pre-aggregated materialized view; every other read is
 * an index range over `payments` or a partial index over active members.
 *
 * @param {import('pg').Pool} pool
 */
export function createAnalyticsRepository(pool) {
  return {
    /** Seven-day check-ins by weekday and hour (benchmark Q4). @param {string} gymId */
    async heatmap(gymId) {
      const { rows } = await pool.query(
        `SELECT day_of_week, hour_of_day, checkin_count::int AS checkin_count
           FROM gym_hourly_stats WHERE gym_id = $1
          ORDER BY day_of_week, hour_of_day`,
        [gymId],
      );
      return rows;
    },

    /**
     * Revenue and sales counts by plan and payment type for a trailing window. One read serves
     * both the revenue-by-plan chart and the new-versus-renewal ratio.
     *
     * @param {string} gymId
     * @param {number} days
     */
    async salesMix(gymId, days) {
      const { rows } = await pool.query(
        `SELECT plan_type, payment_type, SUM(amount) AS total, COUNT(*)::int AS count
           FROM payments
          WHERE gym_id = $1 AND paid_at >= NOW() - make_interval(days => $2)
          GROUP BY plan_type, payment_type`,
        [gymId, days],
      );
      return rows;
    },

    /**
     * Active members absent for at least `fromDays`, longest absence first, with the total.
     *
     * @param {string} gymId
     * @param {number} fromDays
     * @param {number} limit
     */
    async churnRisk(gymId, fromDays, limit) {
      const { rows } = await pool.query(
        `SELECT id, name, last_checkin_at,
                FLOOR(EXTRACT(EPOCH FROM (NOW() - last_checkin_at)) / 86400)::int AS days_since,
                COUNT(*) OVER ()::int AS total
           FROM members
          WHERE gym_id = $1 AND status = 'active'
            AND last_checkin_at < NOW() - make_interval(days => $2)
          ORDER BY last_checkin_at
          LIMIT $3`,
        [gymId, fromDays, limit],
      );
      return rows;
    },

    /** Revenue per gym over the last 30 days, ranked (benchmark Q5 access path). */
    async crossGymRevenue() {
      const { rows } = await pool.query(`
        SELECT g.id AS gym_id, g.name AS gym_name,
               COALESCE(r.total, 0) AS total_revenue,
               RANK() OVER (ORDER BY COALESCE(r.total, 0) DESC)::int AS rank
          FROM gyms g
          LEFT JOIN (SELECT gym_id, SUM(amount) AS total
                       FROM payments WHERE paid_at >= NOW() - INTERVAL '30 days'
                      GROUP BY gym_id) r ON r.gym_id = g.id
         ORDER BY rank, g.name`);
      return rows;
    },

    /**
     * Refreshes the heatmap view without blocking readers. Requires the owner role.
     *
     * @param {import('pg').Pool} adminPool
     */
    async refreshHourlyStats(adminPool) {
      await adminPool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY gym_hourly_stats');
    },
  };
}
