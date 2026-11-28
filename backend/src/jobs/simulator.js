import { SIMULATOR_SETTINGS } from '@livepulse/contracts';

export const SIMULATOR_JOB = 'simulator';

/**
 * Simulator tick every two seconds. The tick is a no-op while the engine is paused.
 *
 * @param {{ simulatorService: ReturnType<typeof import('../services/simulatorService.js').createSimulatorService> }} deps
 * @returns {import('./scheduler.js').JobDefinition}
 */
export function simulatorJob({ simulatorService }) {
  return {
    name: SIMULATOR_JOB,
    intervalMs: SIMULATOR_SETTINGS.tickIntervalMs,
    run: () => simulatorService.tick(),
  };
}
