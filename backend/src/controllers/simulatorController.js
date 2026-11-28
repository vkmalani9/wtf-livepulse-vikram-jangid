import { asyncHandler } from '../platform/http/async-handler.js';

/**
 * HTTP adapters for simulator control. Responses follow the specified shapes exactly.
 *
 * @param {{ simulator: ReturnType<typeof import('../services/simulatorService.js').createSimulatorService> }} deps
 */
export function createSimulatorController({ simulator }) {
  return {
    start: asyncHandler(async (_req, res) => {
      const state = simulator.start(res.locals.valid.body.speed);
      res.json({ status: 'running', speed: state.speed });
    }),

    stop: asyncHandler(async (_req, res) => {
      simulator.stop();
      res.json({ status: 'paused' });
    }),

    reset: asyncHandler(async (_req, res) => {
      await simulator.reset();
      res.json({ status: 'reset' });
    }),

    status: asyncHandler(async (_req, res) => {
      const state = simulator.status();
      res.set('Cache-Control', 'no-store').json({
        status: state.status,
        speed: state.speed,
        started_at: state.startedAt,
        last_error: state.lastError,
      });
    }),
  };
}
