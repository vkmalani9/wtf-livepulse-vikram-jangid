import { Router } from 'express';
import { AnalyticsQuery, IdParams } from '@livepulse/contracts/api';
import { validate } from '../platform/http/validate.js';

/**
 * `/api/gyms` — directory, live snapshot and per-gym analytics.
 *
 * @param {{ controller: ReturnType<typeof import('../controllers/statsController.js').createStatsController> }} deps
 * @returns {import('./index.js').RouteModule}
 */
export function gymsRoutes({ controller }) {
  const router = Router();
  router.get('/', validate({}), controller.listGyms);
  router.get('/:id/live', validate({ params: IdParams }), controller.liveSnapshot);
  router.get(
    '/:id/analytics',
    validate({ params: IdParams, query: AnalyticsQuery }),
    controller.gymAnalytics,
  );
  return { path: '/gyms', router };
}
