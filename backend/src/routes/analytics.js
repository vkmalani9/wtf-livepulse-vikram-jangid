import { Router } from 'express';
import { RecentEventsQuery } from '@livepulse/contracts/api';
import { validate } from '../platform/http/validate.js';

/**
 * `/api/analytics`, `/api/summary` and `/api/events` — network-wide read models.
 *
 * @param {{ controller: ReturnType<typeof import('../controllers/statsController.js').createStatsController> }} deps
 * @returns {import('./index.js').RouteModule[]}
 */
export function analyticsRoutes({ controller }) {
  const analytics = Router();
  analytics.get('/cross-gym', validate({}), controller.crossGymRevenue);

  const summary = Router();
  summary.get('/', validate({}), controller.summary);

  const events = Router();
  events.get('/recent', validate({ query: RecentEventsQuery }), controller.recentEvents);

  return [
    { path: '/analytics', router: analytics },
    { path: '/summary', router: summary },
    { path: '/events', router: events },
  ];
}
