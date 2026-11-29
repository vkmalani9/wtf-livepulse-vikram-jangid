import http from 'node:http';
import { createApp } from './app.js';
import { loadConfig } from './config/index.js';
import { createContainer } from './container.js';
import { getDatabase } from './db/pool.js';
import { ensureSeeded, seedReadinessCheck } from './db/seeds/seed.js';
import { anomalyDetectorJob } from './jobs/anomalyDetector.js';
import { maintenanceJobs } from './jobs/maintenance.js';
import { Scheduler } from './jobs/scheduler.js';
import { simulatorJob } from './jobs/simulator.js';
import { ReadinessRegistry } from './platform/health.js';
import { ShutdownCoordinator } from './platform/lifecycle.js';
import { createLogger } from './platform/logger.js';
import { createMetrics } from './platform/metrics.js';
import { createEventGateway } from './websocket/gateway.js';
import { createRealtimeServer } from './websocket/server.js';

/**
 * Starts the backend process.
 *
 * Start-up order: HTTP server (liveness answers immediately) → database reachable → seed check
 * → realtime gateway → background jobs. Readiness stays false until the seed exists and the
 * gateway is listening. Shutdown runs in reverse: stop accepting traffic, stop jobs, close
 * WebSocket clients, stop listening, release database connections.
 */
export async function startServer() {
  const config = loadConfig();
  const logger = createLogger(config.log);
  const shutdown = new ShutdownCoordinator({ logger, timeoutMs: config.shutdownTimeoutMs });
  const readiness = new ReadinessRegistry();
  const database = getDatabase({ config: config.database, logger });
  const metrics = createMetrics();
  const container = createContainer({ config, logger, database, metrics });
  const { repositories, services } = container;

  const app = createApp({ config, logger, readiness, modules: container.routeModules, metrics });
  const server = http.createServer(app);
  server.keepAliveTimeout = 65_000;

  const gatewayRef = { latestEventId: () => 0 };
  const realtime = createRealtimeServer({
    httpServer: server,
    logger,
    allowedOrigins: config.allowedOrigins,
    hello: async () => {
      const simulator = services.simulatorService.status();
      return {
        server_time: new Date().toISOString(),
        latest_event_id: gatewayRef.latestEventId(),
        simulator: { status: simulator.status, speed: simulator.speed },
      };
    },
  });
  container.attachRealtime(realtime);

  const gateway = createEventGateway({
    connectionString: config.database.appUrl,
    logger,
    realtime,
    gyms: repositories.gyms,
    events: repositories.events,
    anomalies: repositories.anomalies,
    metrics,
  });
  gatewayRef.latestEventId = gateway.latestEventId;
  metrics.bindSources({
    clientCount: realtime.clientCount,
    pools: { app: database.app, admin: database.admin },
    activeAnomalies: repositories.anomalies.activeBreakdown,
  });

  const scheduler = new Scheduler({ pool: database.app, logger, metrics })
    .register(anomalyDetectorJob({ anomalyService: services.anomalyService }))
    .register(simulatorJob({ simulatorService: services.simulatorService }));
  container.attachScheduler(scheduler);
  for (const job of maintenanceJobs({
    adminPool: database.admin,
    analytics: repositories.analytics,
    events: repositories.events,
    anomalyService: services.anomalyService,
    logger,
  })) {
    scheduler.register(job);
  }

  readiness.register('database', database.ping);
  readiness.register('seed', seedReadinessCheck(database.app));
  readiness.register('realtime', gateway.readinessCheck);

  shutdown.register('http', async () => {
    readiness.markDraining();
    await new Promise((resolve) => server.close(() => resolve(undefined)));
  });
  shutdown.register('jobs', () => scheduler.stop());
  shutdown.register('websocket', () => realtime.close());
  shutdown.register('realtime-listener', () => gateway.stop());
  shutdown.register('database', database.close);
  shutdown.installSignalHandlers();

  await new Promise((resolve) => server.listen(config.port, () => resolve(undefined)));
  logger.info({ port: config.port, env: config.env }, 'LivePulse backend listening');

  await database.waitUntilReachable();
  logger.info('database reachable');

  await ensureSeeded({ database, logger });
  await gateway.start();
  await scheduler.start();
}
