import { Router } from 'express';
import { SimulatorStartBody } from '@livepulse/contracts/api';
import { validate } from '../platform/http/validate.js';

/**
 * `/api/simulator` — start, pause, reset and status of the simulation engine.
 *
 * @param {{ controller: ReturnType<typeof import('../controllers/simulatorController.js').createSimulatorController> }} deps
 * @returns {import('./index.js').RouteModule}
 */
export function simulatorRoutes({ controller }) {
  const router = Router();
  router.post('/start', validate({ body: SimulatorStartBody }), controller.start);
  router.post('/stop', validate({}), controller.stop);
  router.post('/reset', validate({}), controller.reset);
  router.get('/status', validate({}), controller.status);
  return { path: '/simulator', router };
}
