import { statement } from '../db/statement.js';

const FEED_COLUMNS = `e.id AS event_id, e.type, e.gym_id, g.name AS gym_name,
       m.name AS member_name, e.amount, e.plan_type, e.occurred_at`;

// Two statements rather than one with an optional gym filter: a cached plan for
// "$2 IS NULL OR gym_id = $2" cannot use the per-gym index, so each shape gets its own plan.
const recentAll = statement(
  'events_recent_all',
  `SELECT ${FEED_COLUMNS}
     FROM activity_events e
     JOIN gyms g ON g.id = e.gym_id
     LEFT JOIN members m ON m.id = e.member_id
    WHERE e.type IN ('CHECKIN', 'CHECKOUT', 'PAYMENT')
    ORDER BY e.id DESC
    LIMIT $1`,
);

const recentForGym = statement(
  'events_recent_gym',
  `SELECT ${FEED_COLUMNS}
     FROM activity_events e
     JOIN gyms g ON g.id = e.gym_id
     LEFT JOIN members m ON m.id = e.member_id
    WHERE e.gym_id = $2 AND e.type IN ('CHECKIN', 'CHECKOUT', 'PAYMENT')
    ORDER BY e.id DESC
    LIMIT $1`,
);

const memberNames = statement(
  'events_member_names',
  'SELECT id, name FROM members WHERE id = ANY($1::uuid[])',
);

/**
 * Activity outbox reads. The feed reads `activity_events` in id order, so it never touches the
 * large `checkins` table.
 *
 * @param {import('pg').Pool} pool
 */
export function createEventsRepository(pool) {
  return {
    /**
     * Latest feed events (check-ins, check-outs, payments), newest first.
     *
     * @param {{ limit: number, gymId?: string }} options
     */
    async recent({ limit, gymId }) {
      const { rows } = await pool.query(gymId ? recentForGym([limit, gymId]) : recentAll([limit]));
      return rows;
    },

    /** Highest event id, used to tell clients where the live stream starts. */
    async latestId() {
      const { rows } = await pool.query(
        'SELECT COALESCE(MAX(id), 0)::int AS id FROM activity_events',
      );
      return rows[0].id;
    },

    /**
     * Member names for a batch of events.
     *
     * @param {string[]} memberIds
     * @returns {Promise<Map<string, string>>}
     */
    async memberNames(memberIds) {
      if (memberIds.length === 0) {
        return new Map();
      }
      const { rows } = await pool.query(memberNames([memberIds]));
      return new Map(rows.map((row) => [row.id, row.name]));
    },

    /**
     * Deletes events older than the retention window.
     *
     * @param {import('pg').Pool} adminPool Owner pool; the application role cannot delete.
     * @param {number} retentionHours
     */
    async prune(adminPool, retentionHours) {
      const { rowCount } = await adminPool.query(
        'DELETE FROM activity_events WHERE occurred_at < NOW() - make_interval(hours => $1)',
        [retentionHours],
      );
      return rowCount ?? 0;
    },
  };
}
