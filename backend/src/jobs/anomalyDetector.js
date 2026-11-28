import { ANOMALY_LIFECYCLE } from '@livepulse/contracts';

export const ANOMALY_DETECTOR_JOB = 'anomaly-detector';

/**
 * Detection cycle every 30 seconds, and once immediately at start-up so the seeded scenarios
 * surface within seconds of the stack becoming ready.
 *
 * @param {{ anomalyService: ReturnType<typeof import('../services/anomalyService.js').createAnomalyService> }} deps
 * @returns {import('./scheduler.js').JobDefinition}
 */
export function anomalyDetectorJob({ anomalyService }) {
  return {
    name: ANOMALY_DETECTOR_JOB,
    intervalMs: ANOMALY_LIFECYCLE.detectionIntervalMs,
    runOnStart: true,
    run: () => anomalyService.runDetectionCycle(),
  };
}
