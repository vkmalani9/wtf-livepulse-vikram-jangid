import { asyncHandler } from '../platform/http/async-handler.js';

/**
 * HTTP adapters for the anomaly log.
 *
 * @param {{ anomalies: ReturnType<typeof import('../services/anomalyService.js').createAnomalyService> }} deps
 */
export function createAnomaliesController({ anomalies }) {
  return {
    list: asyncHandler(async (_req, res) => {
      res.set('Cache-Control', 'no-store').json(await anomalies.list(res.locals.valid.query));
    }),

    dismiss: asyncHandler(async (_req, res) => {
      res.json(await anomalies.dismiss(res.locals.valid.params.id));
    }),
  };
}
