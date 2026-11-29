/**
 * Catalogue of performance-critical SQL, shared by the benchmark and plan-check tooling.
 *
 * Each entry is a statement the application runs on a hot path, with parameters resolved
 * against the seeded database. scripts/plan-check executes EXPLAIN for every entry and fails
 * on any sequential scan of `checkins` or `payments`; scripts/benchmark times the six specified
 * benchmark queries. Repositories register their statements here as modules are added.
 *
 * @typedef {object} CatalogQuery
 * @property {string} id Stable identifier, e.g. `Q1`.
 * @property {string} name
 * @property {string} sql Parameterised statement.
 * @property {(context: CatalogContext) => unknown[]} params
 * @property {number} [targetMs] Execution-time target from the specification.
 * @property {string} [expectedIndex] Index the plan should use.
 *
 * @typedef {object} CatalogContext
 * @property {string} gymId A seeded gym (Bandra West, the largest).
 */

/** @type {readonly CatalogQuery[]} */
export const BENCHMARK_QUERIES = Object.freeze([
  {
    id: 'Q1',
    name: 'Live occupancy — single gym',
    sql: 'SELECT COUNT(*) FROM checkins WHERE gym_id = $1 AND checked_out IS NULL',
    params: (/** @type {CatalogContext} */ { gymId }) => [gymId],
    targetMs: 0.5,
    expectedIndex: 'idx_checkins_live_occupancy',
  },
  {
    id: 'Q2',
    name: "Today's revenue — single gym",
    sql: 'SELECT SUM(amount) FROM payments WHERE gym_id = $1 AND paid_at >= CURRENT_DATE',
    params: (/** @type {CatalogContext} */ { gymId }) => [gymId],
    targetMs: 0.8,
    expectedIndex: 'idx_payments_gym_date',
  },
  {
    id: 'Q3',
    name: 'Churn risk members',
    sql: "SELECT id, name, last_checkin_at FROM members WHERE status = 'active' AND last_checkin_at < NOW() - INTERVAL '45 days'",
    params: () => [],
    targetMs: 1,
    expectedIndex: 'idx_members_churn_risk',
  },
  {
    id: 'Q4',
    name: 'Peak hour heatmap (7 days)',
    sql: 'SELECT * FROM gym_hourly_stats WHERE gym_id = $1',
    params: (/** @type {CatalogContext} */ { gymId }) => [gymId],
    targetMs: 0.3,
    expectedIndex: 'uq_gym_hourly_stats',
  },
  {
    id: 'Q5',
    name: 'Cross-gym revenue comparison',
    sql: "SELECT gym_id, SUM(amount) FROM payments WHERE paid_at >= NOW() - INTERVAL '30 days' GROUP BY gym_id ORDER BY SUM(amount) DESC",
    params: () => [],
    targetMs: 2,
    expectedIndex: 'idx_payments_date',
  },
  {
    id: 'Q6',
    name: 'Active anomalies — all gyms',
    sql: 'SELECT * FROM anomalies WHERE resolved = FALSE ORDER BY detected_at DESC',
    params: () => [],
    targetMs: 0.3,
    expectedIndex: 'idx_anomalies_active_recent',
  },
]);

/**
 * Further hot-path statements that must also avoid sequential scans of large tables.
 *
 * @type {readonly CatalogQuery[]}
 */
export const HOT_PATH_QUERIES = Object.freeze([
  {
    id: 'H1',
    name: 'Latest check-in per gym (zero check-in rule)',
    sql: `SELECT g.id, latest.checked_in
            FROM gyms g
            LEFT JOIN LATERAL (
              SELECT c.checked_in FROM checkins c
               WHERE c.gym_id = g.id
               ORDER BY c.checked_in DESC
               LIMIT 1
            ) latest ON TRUE`,
    params: () => [],
  },
  {
    id: 'H2',
    name: 'Open sessions per gym (all gyms)',
    sql: 'SELECT gym_id, COUNT(*) FROM checkins WHERE checked_out IS NULL GROUP BY gym_id',
    params: () => [],
  },
  {
    id: 'H3',
    name: "Today's revenue per gym (all gyms)",
    sql: 'SELECT gym_id, SUM(amount) FROM payments WHERE paid_at >= CURRENT_DATE GROUP BY gym_id',
    params: () => [],
  },
  {
    id: 'H4',
    name: 'Revenue on the same weekday last week (all gyms)',
    sql: `SELECT gym_id, SUM(amount) FROM payments
           WHERE paid_at >= CURRENT_DATE - 7 AND paid_at < CURRENT_DATE - 6
           GROUP BY gym_id`,
    params: () => [],
  },
  {
    id: 'H5',
    name: 'Activity feed (latest 20)',
    sql: "SELECT * FROM activity_events WHERE type IN ('CHECKIN', 'CHECKOUT', 'PAYMENT') ORDER BY id DESC LIMIT 20",
    params: () => [],
  },
  {
    id: 'H12',
    name: 'Activity feed for one gym (live snapshot)',
    sql: `SELECT * FROM activity_events
           WHERE gym_id = $1 AND type IN ('CHECKIN', 'CHECKOUT', 'PAYMENT')
           ORDER BY id DESC LIMIT 10`,
    params: (/** @type {CatalogContext} */ { gymId }) => [gymId],
  },
  {
    id: 'H6',
    name: 'Revenue by plan for one gym, 30 days',
    sql: `SELECT plan_type, SUM(amount), COUNT(*) FROM payments
           WHERE gym_id = $1 AND paid_at >= NOW() - INTERVAL '30 days'
           GROUP BY plan_type`,
    params: (/** @type {CatalogContext} */ { gymId }) => [gymId],
  },
  {
    id: 'H7',
    name: 'Churn panel for one gym',
    sql: `SELECT id, name, last_checkin_at FROM members
           WHERE gym_id = $1 AND status = 'active' AND last_checkin_at < NOW() - INTERVAL '45 days'
           ORDER BY last_checkin_at`,
    params: (/** @type {CatalogContext} */ { gymId }) => [gymId],
  },
  {
    id: 'H8',
    name: 'Simulator due check-outs',
    sql: `SELECT id, gym_id FROM checkins
           WHERE checked_out IS NULL AND checked_in < NOW() - INTERVAL '90 seconds'`,
    params: () => [],
  },
  {
    id: 'H9',
    name: 'Gym directory with live occupancy and revenue',
    sql: `SELECT g.id, COALESCE(o.open_sessions, 0), COALESCE(r.revenue, 0)
            FROM gyms g
            LEFT JOIN (SELECT gym_id, COUNT(*) AS open_sessions
                         FROM checkins WHERE checked_out IS NULL GROUP BY gym_id) o ON o.gym_id = g.id
            LEFT JOIN (SELECT gym_id, SUM(amount) AS revenue
                         FROM payments WHERE paid_at >= CURRENT_DATE GROUP BY gym_id) r ON r.gym_id = g.id`,
    params: () => [],
  },
  {
    id: 'H11',
    name: 'Gym with live occupancy and revenue (live snapshot)',
    sql: `SELECT g.id, o.occupancy, r.revenue_today, r.payments_today
            FROM gyms g
           CROSS JOIN LATERAL (SELECT COUNT(*) AS occupancy FROM checkins c
                                WHERE c.gym_id = g.id AND c.checked_out IS NULL) o
           CROSS JOIN LATERAL (SELECT COALESCE(SUM(p.amount), 0) AS revenue_today,
                                      COUNT(*) AS payments_today
                                 FROM payments p
                                WHERE p.gym_id = g.id AND p.paid_at >= CURRENT_DATE) r
           WHERE g.id = $1`,
    params: (/** @type {CatalogContext} */ { gymId }) => [gymId],
  },
  {
    id: 'H10',
    name: 'Occupancy for a batch of gyms (realtime enrichment)',
    sql: `SELECT gym_id, COUNT(*) FROM checkins
           WHERE checked_out IS NULL AND gym_id = ANY($1::uuid[]) GROUP BY gym_id`,
    params: (/** @type {CatalogContext} */ { gymId }) => [[gymId]],
  },
]);

/** Tables whose sequential scan is never acceptable. */
export const NO_SEQ_SCAN_TABLES = Object.freeze(['checkins', 'payments']);
