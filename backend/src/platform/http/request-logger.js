/** Probe endpoints are polled continuously; logging them at info level would drown real traffic. */
const PROBE_PATHS = new Set(['/livez', '/readyz']);

/**
 * Logs one structured line per completed request with its route template, status and latency.
 *
 * @param {import('pino').Logger} logger
 * @returns {import('express').RequestHandler}
 */
export function requestLogger(logger) {
  return (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      const route = req.route ? `${req.baseUrl}${req.route.path}` : req.path;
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
