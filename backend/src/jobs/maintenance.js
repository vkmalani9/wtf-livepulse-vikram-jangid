import {
  ACTIVITY_FEED,
  ANOMALY_LIFECYCLE,
  MATERIALIZED_VIEW_REFRESH_INTERVAL_MS,
} from '@livepulse/contracts';

/**
 * Housekeeping jobs: heatmap refresh, anomaly archival and outbox retention.
 *
 * @param {object} deps
 * @param {import('pg').Pool} deps.adminPool Owner pool: view refresh and deletes need it.
 * @param {ReturnType<typeof import('../repositories/analyticsRepository.js').createAnalyticsRepository>} deps.analytics
 * @param {ReturnType<typeof import('../repositories/eventsRepository.js').createEventsRepository>} deps.events
 * @param {ReturnType<typeof import('../services/anomalyService.js').createAnomalyService>} deps.anomalyService
 * @param {import('pino').Logger} deps.logger
 * @returns {import('./scheduler.js').JobDefinition[]}
 */
export function maintenanceJobs({ adminPool, analytics, events, anomalyService, logger }) {
  return [
    {
      name: 'heatmap-refresh',
      intervalMs: MATERIALIZED_VIEW_REFRESH_INTERVAL_MS,
      run: async () => {
        await analytics.refreshHourlyStats(adminPool);
        logger.info('peak-hour heatmap refreshed');
      },
    },
    {
      name: 'anomaly-archiver',
      intervalMs: ANOMALY_LIFECYCLE.archiveIntervalMs,
      runOnStart: true,
      run: async () => {
        const archived = await anomalyService.archiveResolved();
        if (archived) logger.info({ archived }, 'resolved anomalies archived');
      },
    },
    {
      name: 'activity-pruner',
      intervalMs: ACTIVITY_FEED.pruneIntervalMs,
      runOnStart: true,
      run: async () => {
        const pruned = await events.prune(adminPool, ACTIVITY_FEED.retentionHours);
        if (pruned) logger.info({ pruned }, 'activity events pruned');
      },
    },
  ];
}
