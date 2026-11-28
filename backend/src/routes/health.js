import { Router } from 'express';

/**
 * Liveness and readiness probes.
 *
 * `/livez` answers whether the process can serve a request at all. `/readyz` answers whether
 * it should receive traffic: every registered dependency check must pass.
 *
 * @param {{ readiness: import('../platform/health.js').ReadinessRegistry }} deps
 * @returns {import('express').Router}
 */
export function healthRouter({ readiness }) {
  const router = Router();

  router.get('/livez', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });

  router.get('/readyz', async (_req, res, next) => {
    try {
      const { ready, checks } = await readiness.evaluate();
      res
        .set('Cache-Control', 'no-store')
        .status(ready ? 200 : 503)
        .json({ status: ready ? 'ready' : 'not_ready', checks });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
