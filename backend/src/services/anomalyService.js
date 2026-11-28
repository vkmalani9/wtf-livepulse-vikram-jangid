import { ANOMALY_LIFECYCLE } from '@livepulse/contracts';
import { ERROR_CODES } from '@livepulse/contracts/api';
import { evaluateAnomalies } from '../domain/anomalies/engine.js';
import { AppError, NotFoundError } from '../platform/errors.js';

/**
 * @param {{ resolved: boolean, dismissed: boolean }} row
 * @returns {'active' | 'dismissed' | 'resolved'}
 */
const statusOf = (row) => (row.resolved ? 'resolved' : row.dismissed ? 'dismissed' : 'active');

/**
 * @param {Record<string, any>} row
 */
const toApi = ({ resolved: _resolved, dismissed: _dismissed, ...row }) => ({
  ...row,
  status: statusOf({ resolved: _resolved, dismissed: _dismissed }),
});

/**
 * Anomaly detection, listing and dismissal.
 *
 * @param {object} deps
 * @param {ReturnType<typeof import('../repositories/anomaliesRepository.js').createAnomaliesRepository>} deps.anomalies
 * @param {import('pino').Logger} deps.logger
 * @param {'off' | 'always'} deps.demoHours
 */
export function createAnomalyService({ anomalies, logger, demoHours }) {
  return {
    /**
     * @param {{ gym_id?: string, severity?: 'warning' | 'critical', include?: string[] }} query
     */
    async list(query) {
      const include = new Set(query.include ?? []);
      const rows = await anomalies.list({
        gymId: query.gym_id,
        severity: query.severity,
        includeResolved: include.has('resolved_24h'),
        includeDismissed: include.has('dismissed'),
      });
      return rows.map(toApi);
    },

    /**
     * Dismisses a warning. Critical anomalies need operator action, not acknowledgement, so
     * they cannot be dismissed.
     *
     * @param {string} id
     */
    async dismiss(id) {
      const result = await anomalies.dismiss(id);
      switch (result.outcome) {
        case 'not_found':
          throw new NotFoundError('Anomaly not found');
        case 'critical':
          throw new AppError(
            ERROR_CODES.ANOMALY_NOT_DISMISSIBLE,
            'Critical anomalies cannot be dismissed; they resolve automatically when the condition clears',
          );
        case 'resolved':
          throw new AppError(ERROR_CODES.ANOMALY_ALREADY_RESOLVED, 'Anomaly is already resolved');
        default:
          return toApi(/** @type {Record<string, any>} */ (result.anomaly));
      }
    },

    /**
     * One detection cycle: snapshot every gym, evaluate the rules, persist the changes. The
     * reference time is the database clock captured with the snapshot.
     *
     * @returns {Promise<{ created: number, resolved: number, durationMs: number }>}
     */
    async runDetectionCycle() {
      const startedAt = performance.now();
      const [rows, open] = await Promise.all([anomalies.gymSnapshots(), anomalies.open()]);
      if (rows.length === 0) {
        return { created: 0, resolved: 0, durationMs: 0 };
      }
      /** @type {import('../domain/anomalies/types.js').GymSnapshot[]} */
      const snapshots = rows.map((row) => ({
        gymId: row.gym_id,
        gymName: row.gym_name,
        status: row.status,
        capacity: row.capacity,
        opensAt: row.opens_at,
        closesAt: row.closes_at,
        occupancy: row.occupancy,
        lastCheckinAt: row.last_checkin_at,
        revenueToday: row.revenue_today,
        revenueLastWeek: row.revenue_last_week,
      }));
      const evaluation = evaluateAnomalies(
        snapshots,
        open.map((row) => ({
          id: row.id,
          gymId: row.gym_id,
          type: row.type,
          detectedAt: row.detected_at,
          dismissed: row.dismissed,
        })),
        { now: rows[0].evaluated_at, demoHours },
      );
      const outcome = await anomalies.applyCycle(
        evaluation.toCreate,
        evaluation.toResolve.map((anomaly) => anomaly.id),
      );
      const durationMs = Math.round(performance.now() - startedAt);
      if (outcome.created || outcome.resolved) {
        logger.info({ ...outcome, durationMs }, 'anomaly detection changed state');
      }
      return { ...outcome, durationMs };
    },

    /** Moves anomalies resolved more than 24 hours ago out of the operational view. */
    async archiveResolved() {
      return anomalies.archiveResolvedBefore(ANOMALY_LIFECYCLE.resolvedVisibilityHours);
    },
  };
}
