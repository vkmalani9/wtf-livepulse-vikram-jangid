import { asyncHandler } from '../platform/http/async-handler.js';

/**
 * HTTP adapters for gyms, analytics, the network summary and the activity feed. Handlers read
 * only contract-validated input from `res.locals.valid`.
 *
 * @param {{ stats: ReturnType<typeof import('../services/statsService.js').createStatsService> }} deps
 */
export function createStatsController({ stats }) {
  const noStore = (/** @type {import('express').Response} */ res) =>
    res.set('Cache-Control', 'no-store');

  return {
    listGyms: asyncHandler(async (_req, res) => {
      noStore(res).json(await stats.listGyms());
    }),

    liveSnapshot: asyncHandler(async (_req, res) => {
      noStore(res).json(await stats.liveSnapshot(res.locals.valid.params.id));
    }),

    gymAnalytics: asyncHandler(async (_req, res) => {
      const { params, query } = res.locals.valid;
      noStore(res).json(await stats.gymAnalytics(params.id, query.dateRange));
    }),

    crossGymRevenue: asyncHandler(async (_req, res) => {
      noStore(res).json(await stats.crossGymRevenue());
    }),

    summary: asyncHandler(async (_req, res) => {
      noStore(res).json(await stats.summary());
    }),

    recentEvents: asyncHandler(async (_req, res) => {
      const { limit, gym_id: gymId } = res.locals.valid.query;
      noStore(res).json(await stats.recentEvents({ limit, gymId }));
    }),
  };
}
