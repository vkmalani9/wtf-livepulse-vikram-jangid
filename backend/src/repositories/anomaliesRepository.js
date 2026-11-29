import { statement } from '../db/statement.js';

const activeForGym = statement(
  'anomalies_active_for_gym',
  `SELECT id, type, severity, message, detected_at, dismissed
     FROM anomalies WHERE gym_id = $1 AND resolved = FALSE
    ORDER BY detected_at DESC`,
);

const activeCounts = statement(
  'anomalies_active_counts',
  `SELECT COUNT(*) FILTER (WHERE severity = 'critical')::int AS critical,
          COUNT(*) FILTER (WHERE severity = 'warning')::int AS warning
     FROM anomalies WHERE resolved = FALSE AND dismissed = FALSE`,
);

/**
 * Anomaly persistence. Creation relies on the partial unique index on (gym_id, type) for
 * unresolved rows, which makes detection idempotent even if two cycles ever overlapped.
 *
 * @param {import('pg').Pool} pool
 */
export function createAnomaliesRepository(pool) {
  const listColumns = `
    a.id, a.gym_id, g.name AS gym_name, a.type, a.severity, a.message,
    a.resolved, a.dismissed, a.detected_at, a.resolved_at`;

  return {
    /**
     * Operational anomaly list, newest first.
     *
     * @param {{ gymId?: string, severity?: string, includeResolved: boolean, includeDismissed: boolean }} filters
     */
    async list({ gymId, severity, includeResolved, includeDismissed }) {
      const { rows } = await pool.query(
        `SELECT ${listColumns}
           FROM anomalies a
           JOIN gyms g ON g.id = a.gym_id
          WHERE a.archived_at IS NULL
            AND (a.resolved = FALSE OR ($3 AND a.resolved_at >= NOW() - INTERVAL '24 hours'))
            AND ($4 OR a.dismissed = FALSE OR a.resolved = TRUE)
            AND ($1::uuid IS NULL OR a.gym_id = $1)
            AND ($2::text IS NULL OR a.severity = $2)
          ORDER BY a.detected_at DESC`,
        [gymId ?? null, severity ?? null, includeResolved, includeDismissed],
      );
      return rows;
    },

    /** Unresolved anomalies for one gym, including dismissed ones. @param {string} gymId */
    async activeForGym(gymId) {
      const { rows } = await pool.query(activeForGym([gymId]));
      return rows;
    },

    /** Unresolved, undismissed anomaly counts by severity. */
    async activeCounts() {
      const { rows } = await pool.query(activeCounts());
      return rows[0];
    },

    /** Unresolved anomalies grouped by type and severity, for the metrics endpoint. */
    async activeBreakdown() {
      const { rows } = await pool.query(
        `SELECT type, severity, COUNT(*)::int AS count
           FROM anomalies WHERE resolved = FALSE
          GROUP BY type, severity`,
      );
      return rows;
    },

    /** Every unresolved anomaly, the detector's working set. */
    async open() {
      const { rows } = await pool.query(
        `SELECT id, gym_id, type, detected_at, dismissed FROM anomalies WHERE resolved = FALSE`,
      );
      return rows;
    },

    /**
     * Details for a batch of anomalies, used to enrich real-time events.
     *
     * @param {string[]} ids
     */
    async byIds(ids) {
      if (ids.length === 0) {
        return [];
      }
      const { rows } = await pool.query(
        `SELECT ${listColumns} FROM anomalies a JOIN gyms g ON g.id = a.gym_id
          WHERE a.id = ANY($1::uuid[])`,
        [ids],
      );
      return rows;
    },

    /**
     * Point-in-time state of every gym for rule evaluation, in one statement.
     */
    async gymSnapshots() {
      const { rows } = await pool.query(`
        SELECT g.id AS gym_id, g.name AS gym_name, g.status, g.capacity,
               to_char(g.opens_at, 'HH24:MI') AS opens_at,
               to_char(g.closes_at, 'HH24:MI') AS closes_at,
               COALESCE(o.open_sessions, 0)::int AS occupancy,
               latest.checked_in AS last_checkin_at,
               COALESCE(today.total, 0) AS revenue_today,
               COALESCE(last_week.total, 0) AS revenue_last_week,
               NOW() AS evaluated_at
          FROM gyms g
          LEFT JOIN (SELECT gym_id, COUNT(*) AS open_sessions
                       FROM checkins WHERE checked_out IS NULL GROUP BY gym_id) o ON o.gym_id = g.id
          LEFT JOIN LATERAL (SELECT c.checked_in FROM checkins c
                              WHERE c.gym_id = g.id ORDER BY c.checked_in DESC LIMIT 1) latest ON TRUE
          LEFT JOIN (SELECT gym_id, SUM(amount) AS total
                       FROM payments WHERE paid_at >= CURRENT_DATE GROUP BY gym_id) today
                 ON today.gym_id = g.id
          LEFT JOIN (SELECT gym_id, SUM(amount) AS total
                       FROM payments
                      WHERE paid_at >= CURRENT_DATE - 7 AND paid_at < CURRENT_DATE - 6
                      GROUP BY gym_id) last_week
                 ON last_week.gym_id = g.id`);
      return rows;
    },

    /**
     * Applies one detection cycle atomically.
     *
     * @param {Array<{ gymId: string, type: string, severity: string, message: string }>} toCreate
     * @param {string[]} toResolve Anomaly ids.
     * @returns {Promise<{ created: number, resolved: number }>}
     */
    async applyCycle(toCreate, toResolve) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        let created = 0;
        if (toCreate.length > 0) {
          const result = await client.query(
            `INSERT INTO anomalies (gym_id, type, severity, message)
             SELECT * FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[])
             ON CONFLICT (gym_id, type) WHERE resolved = FALSE DO NOTHING`,
            [
              toCreate.map((item) => item.gymId),
              toCreate.map((item) => item.type),
              toCreate.map((item) => item.severity),
              toCreate.map((item) => item.message),
            ],
          );
          created = result.rowCount ?? 0;
        }
        let resolved = 0;
        if (toResolve.length > 0) {
          const result = await client.query(
            `UPDATE anomalies SET resolved = TRUE, resolved_at = NOW()
              WHERE id = ANY($1::uuid[]) AND resolved = FALSE`,
            [toResolve],
          );
          resolved = result.rowCount ?? 0;
        }
        await client.query('COMMIT');
        return { created, resolved };
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },

    /**
     * Dismisses a warning under a row lock, so a concurrent resolution cannot interleave.
     *
     * @param {string} id
     * @returns {Promise<{ outcome: 'not_found' | 'critical' | 'resolved' | 'dismissed', anomaly?: Record<string, any> }>}
     */
    async dismiss(id) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const { rows } = await client.query(
          'SELECT severity, resolved FROM anomalies WHERE id = $1 FOR UPDATE',
          [id],
        );
        const current = rows[0];
        if (!current || current.severity === 'critical' || current.resolved) {
          await client.query('ROLLBACK');
          if (!current) return { outcome: 'not_found' };
          return { outcome: current.severity === 'critical' ? 'critical' : 'resolved' };
        }
        await client.query('UPDATE anomalies SET dismissed = TRUE WHERE id = $1', [id]);
        const updated = await client.query(
          `SELECT ${listColumns} FROM anomalies a JOIN gyms g ON g.id = a.gym_id WHERE a.id = $1`,
          [id],
        );
        await client.query('COMMIT');
        return { outcome: 'dismissed', anomaly: updated.rows[0] };
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },

    /**
     * Archives anomalies resolved more than `hours` ago.
     *
     * @param {number} hours
     */
    async archiveResolvedBefore(hours) {
      const { rowCount } = await pool.query(
        `UPDATE anomalies SET archived_at = NOW()
          WHERE resolved = TRUE AND archived_at IS NULL
            AND resolved_at < NOW() - make_interval(hours => $1)`,
        [hours],
      );
      return rowCount ?? 0;
    },
  };
}
