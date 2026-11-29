import { pathToFileURL } from 'node:url';
import express from 'express';
import { errorHandler, notFound } from './platform/http/errors.js';
import { apiRateLimits } from './platform/http/rate-limit.js';
import { requestContext } from './platform/http/request-context.js';
import { requestLogger } from './platform/http/request-logger.js';
import { securityMiddleware } from './platform/http/security.js';
import { docsRouter } from './routes/docs.js';
import { healthRouter } from './routes/health.js';
import { metricsRouter } from './routes/metrics.js';
import { apiRouter } from './routes/index.js';

const REQUEST_BODY_LIMIT = '10kb';

/**
 * Builds the Express application without binding a port, so tests can drive it directly.
 *
 * @param {object} deps
 * @param {Pick<import('./config/index.js').AppConfig, 'allowedOrigins' | 'trustProxyHops'>} deps.config
 * @param {import('pino').Logger} deps.logger
 * @param {import('./platform/health.js').ReadinessRegistry} deps.readiness
 * @param {import('./routes/index.js').RouteModule[]} [deps.modules]
 * @param {import('./platform/metrics.js').Metrics} [deps.metrics]
 * @returns {import('express').Express}
 */
export function createApp({ config, logger, readiness, modules = [], metrics }) {
  const app = express();
  app.disable('x-powered-by');
  // API responses are live figures served with `Cache-Control: no-store`, so a validator would
  // never be used; skipping it avoids hashing every response body.
  app.disable('etag');
  // Requests arrive through the edge proxy; trusting exactly that hop makes rate limiting
  // key on the real client address without letting clients spoof X-Forwarded-For.
  app.set('trust proxy', config.trustProxyHops);

  app.use(requestContext());
  app.use(requestLogger(logger, metrics));
  app.use(securityMiddleware({ allowedOrigins: config.allowedOrigins }));
  app.use(express.json({ limit: REQUEST_BODY_LIMIT }));

  app.use(healthRouter({ readiness }));
  if (metrics) {
    app.use(metricsRouter({ metrics }));
  }
  app.use('/api', docsRouter());
  app.use('/api', apiRateLimits(), apiRouter(modules));

  app.use(notFound());
  app.use(errorHandler(logger));
  return app;
}

// `node src/app.js` is the container entry point; importing this module only builds the app.
const isEntryPoint = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntryPoint) {
  // Loaded without top-level await: server.js imports createApp from this module, so this
  // module must finish evaluating before server.js runs, or the two would wait on each other.
  import('./server.js')
    .then(({ startServer }) => startServer())
    .catch((error) => {
      // The logger may not exist if configuration failed, so the failure is written to stderr
      // directly; ConfigError messages never include variable values.
      process.stderr.write(
        `LivePulse backend failed to start: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      process.exit(1);
    });
}
