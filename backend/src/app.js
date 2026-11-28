import http from 'node:http';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { loadConfig } from './config/index.js';
import { createContainer } from './container.js';
import { getDatabase } from './db/pool.js';
import { ensureSeeded, seedReadinessCheck } from './db/seeds/seed.js';
import { anomalyDetectorJob } from './jobs/anomalyDetector.js';
import { maintenanceJobs } from './jobs/maintenance.js';
import { Scheduler } from './jobs/scheduler.js';
import { simulatorJob } from './jobs/simulator.js';
import { createEventGateway } from './websocket/gateway.js';
import { createRealtimeServer } from './websocket/server.js';
import { ReadinessRegistry } from './platform/health.js';
import { errorHandler, notFound } from './platform/http/errors.js';
import { apiRateLimits } from './platform/http/rate-limit.js';
import { requestContext } from './platform/http/request-context.js';
import { requestLogger } from './platform/http/request-logger.js';
import { securityMiddleware } from './platform/http/security.js';
import { ShutdownCoordinator } from './platform/lifecycle.js';
import { createLogger } from './platform/logger.js';
import { healthRouter } from './routes/health.js';
import { apiRouter } from './routes/index.js';

const REQUEST_BODY_LIMIT = '10kb';

/**
 * Builds the Express application without binding a port, so tests can drive it directly.
 *
 * @param {object} deps
 * @param {Pick<import('./config/index.js').AppConfig, 'allowedOrigins' | 'trustProxyHops'>} deps.config
 * @param {import('pino').Logger} deps.logger
 * @param {ReadinessRegistry} deps.readiness
 * @param {import('./routes/index.js').RouteModule[]} [deps.modules]
 * @returns {import('express').Express}
 */
export function createApp({ config, logger, readiness, modules = [] }) {
  const app = express();
  app.disable('x-powered-by');
  // Requests arrive through the edge proxy; trusting exactly that hop makes rate limiting
  // key on the real client address without letting clients spoof X-Forwarded-For.
  app.set('trust proxy', config.trustProxyHops);

  app.use(requestContext());
  app.use(requestLogger(logger));
  app.use(securityMiddleware({ allowedOrigins: config.allowedOrigins }));
  app.use(express.json({ limit: REQUEST_BODY_LIMIT }));

  app.use(healthRouter({ readiness }));
  app.use('/api', apiRateLimits(), apiRouter(modules));

  app.use(notFound());
  app.use(errorHandler(logger));
  return app;
}

/**
 * Process entry point.
 *
 * Start-up order: HTTP server (liveness answers immediately) → database reachable → seed check
 * → realtime gateway → background jobs. Readiness stays false until the seed exists and the
 * gateway is listening. Shutdown runs in reverse: stop accepting traffic, stop jobs, close
 * WebSocket clients, stop listening, release database connections.
 */
async function main() {
  const config = loadConfig();
  const logger = createLogger(config.log);
  const shutdown = new ShutdownCoordinator({ logger, timeoutMs: config.shutdownTimeoutMs });
  const readiness = new ReadinessRegistry();
  const database = getDatabase({ config: config.database, logger });
  const container = createContainer({ config, logger, database });
  const { repositories, services } = container;

  const app = createApp({ config, logger, readiness, modules: container.routeModules });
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
  });
  gatewayRef.latestEventId = gateway.latestEventId;

  const scheduler = new Scheduler({ pool: database.app, logger })
    .register(anomalyDetectorJob({ anomalyService: services.anomalyService }))
    .register(simulatorJob({ simulatorService: services.simulatorService }));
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

const isEntryPoint = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntryPoint) {
  main().catch((error) => {
    // The logger may not exist if configuration failed, so the failure is written to stderr
    // directly; ConfigError messages never include variable values.
    process.stderr.write(
      `LivePulse backend failed to start: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exit(1);
  });
}
