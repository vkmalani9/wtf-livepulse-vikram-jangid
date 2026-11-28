import { SIMULATOR_SETTINGS } from '@livepulse/contracts';

/**
 * Simulator tick every two seconds. The tick is a no-op while the engine is paused.
 *
 * @param {{ simulatorService: ReturnType<typeof import('../services/simulatorService.js').createSimulatorService> }} deps
 * @returns {import('./scheduler.js').JobDefinition}
 */
export function simulatorJob({ simulatorService }) {
  return {
    name: 'simulator',
    intervalMs: SIMULATOR_SETTINGS.tickIntervalMs,
    run: () => simulatorService.tick(),
  };
}
