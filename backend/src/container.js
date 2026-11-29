import { createAnomaliesController } from './controllers/anomaliesController.js';
import { createSimulatorController } from './controllers/simulatorController.js';
import { createStatsController } from './controllers/statsController.js';
import { SIMULATOR_JOB } from './jobs/simulator.js';
import { createAnalyticsRepository } from './repositories/analyticsRepository.js';
import { createAnomaliesRepository } from './repositories/anomaliesRepository.js';
import { createEventsRepository } from './repositories/eventsRepository.js';
import { createGymsRepository } from './repositories/gymsRepository.js';
import { createSimulatorRepository } from './repositories/simulatorRepository.js';
import { analyticsRoutes } from './routes/analytics.js';
import { anomaliesRoutes } from './routes/anomalies.js';
import { gymsRoutes } from './routes/gyms.js';
import { simulatorRoutes } from './routes/simulator.js';
import { createAnomalyService } from './services/anomalyService.js';
import { createSimulatorService } from './services/simulatorService.js';
import { createStatsService } from './services/statsService.js';
import { resyncRequiredMessage, simulatorStateMessage } from './websocket/messages.js';

/**
 * Composition root: builds repositories, services, controllers and route modules from the
 * database and configuration. Everything is constructed here and passed down explicitly, so
 * each layer can be tested with fakes and no module reaches for a global.
 *
 * The realtime server is created after the HTTP server exists, so services publish through a
 * late-bound `publish` function that is a no-op until `attachRealtime` is called.
 *
 * @param {object} deps
 * @param {import('./config/index.js').AppConfig} deps.config
 * @param {import('pino').Logger} deps.logger
 * @param {import('./db/pool.js').Database} deps.database
 * @param {import('./platform/metrics.js').Metrics} [deps.metrics]
 */
export function createContainer({ config, logger, database, metrics }) {
  /** @type {import('./websocket/server.js').RealtimeServer | null} */
  let realtime = null;
  /** @param {object[]} messages */
  const publish = (messages) => realtime?.broadcast(messages);
  /** @type {import('./jobs/scheduler.js').Scheduler | null} */
  let scheduler = null;

  const repositories = {
    gyms: createGymsRepository(database.app),
    events: createEventsRepository(database.app),
    analytics: createAnalyticsRepository(database.app),
    anomalies: createAnomaliesRepository(database.app),
    simulator: createSimulatorRepository(database.app),
  };

  const anomalyService = createAnomalyService({
    anomalies: repositories.anomalies,
    logger,
    demoHours: config.anomalies.demoHours,
  });
  const statsService = createStatsService(repositories);
  const simulatorService = createSimulatorService({
    simulator: repositories.simulator,
    logger,
    metrics,
    onStateChange: (state) => publish([simulatorStateMessage(state)]),
    requestTick: () => void scheduler?.runNow(SIMULATOR_JOB),
    afterReset: async () => {
      // Reset deletes and reopens rows in bulk. Vacuuming reclaims them and refreshes the
      // visibility map, so live reads go straight back to index-only scans; the heatmap and
      // anomalies then follow the restored data.
      await database.admin.query('VACUUM (ANALYZE) checkins, payments, members, activity_events');
      await repositories.analytics.refreshHourlyStats(database.admin);
      await anomalyService.runDetectionCycle();
      publish([resyncRequiredMessage('simulator reset to baseline')]);
    },
  });

  const statsController = createStatsController({ stats: statsService });
  const routeModules = [
    gymsRoutes({ controller: statsController }),
    ...analyticsRoutes({ controller: statsController }),
    anomaliesRoutes({ controller: createAnomaliesController({ anomalies: anomalyService }) }),
    simulatorRoutes({ controller: createSimulatorController({ simulator: simulatorService }) }),
  ];

  return {
    repositories,
    services: { anomalyService, statsService, simulatorService },
    routeModules,
    /** @param {import('./websocket/server.js').RealtimeServer} server */
    attachRealtime(server) {
      realtime = server;
    },
    /** @param {import('./jobs/scheduler.js').Scheduler} jobs */
    attachScheduler(jobs) {
      scheduler = jobs;
    },
  };
}
