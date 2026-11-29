/** Probe endpoints are polled continuously; logging them at info level would drown real traffic. */
const PROBE_PATHS = new Set(['/livez', '/readyz']);

/**
 * Logs one structured line per completed request with its route template, status and latency,
 * and records the latency histogram when metrics are enabled. Unmatched paths are reported as
 * `unmatched` so arbitrary URLs cannot create unbounded metric label values.
 *
 * @param {import('pino').Logger} logger
 * @param {import('../metrics.js').Metrics} [metrics]
 * @returns {import('express').RequestHandler}
 */
export function requestLogger(logger, metrics) {
  return (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      // A router-root route ('/') under '/api/gyms' is reported as '/api/gyms', not '/api/gyms/'.
      const route = req.route
        ? `${req.baseUrl}${req.route.path}`.replace(/(.)\/$/, '$1')
        : req.path;
      if (metrics && !PROBE_PATHS.has(req.path)) {
        metrics.observeRequest({
          method: req.method,
          route: req.route ? route : 'unmatched',
          status: res.statusCode,
          seconds: durationMs / 1e3,
        });
      }
      const entry = {
        requestId: res.locals.requestId,
        method: req.method,
        route,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
      };
      // A 503 from /readyz while seeding or draining is the probe working as designed, not a
      // failure; the readiness registry reports the failing check itself.
      if (PROBE_PATHS.has(req.path)) {
        logger.debug(entry, 'probe served');
      } else if (res.statusCode >= 500) {
        logger.error(entry, 'request failed');
      } else if (res.statusCode >= 400) {
        logger.warn(entry, 'request rejected');
      } else {
        logger.info(entry, 'request completed');
      }
    });
    next();
  };
}
