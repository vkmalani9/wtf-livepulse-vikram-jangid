import { Router } from 'express';

/**
 * Prometheus scrape endpoint. Served on the backend port only; the edge proxy routes `/api` and
 * `/ws`, so `/metrics` is not reachable from browsers.
 *
 * @param {{ metrics: import('../platform/metrics.js').Metrics }} deps
 * @returns {import('express').Router}
 */
export function metricsRouter({ metrics }) {
  const router = Router();
  router.get('/metrics', async (_req, res, next) => {
    try {
      res
        .set('Cache-Control', 'no-store')
        .type(metrics.registry.contentType)
        .send(await metrics.registry.metrics());
    } catch (error) {
      next(error);
    }
  });
  return router;
}
