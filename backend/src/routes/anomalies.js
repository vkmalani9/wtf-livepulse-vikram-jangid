import { Router } from 'express';
import { AnomaliesQuery, IdParams } from '@livepulse/contracts/api';
import { validate } from '../platform/http/validate.js';

/**
 * `/api/anomalies` — anomaly log and dismissal.
 *
 * @param {{ controller: ReturnType<typeof import('../controllers/anomaliesController.js').createAnomaliesController> }} deps
 * @returns {import('./index.js').RouteModule}
 */
export function anomaliesRoutes({ controller }) {
  const router = Router();
  router.get('/', validate({ query: AnomaliesQuery }), controller.list);
  router.patch('/:id/dismiss', validate({ params: IdParams }), controller.dismiss);
  return { path: '/anomalies', router };
}
