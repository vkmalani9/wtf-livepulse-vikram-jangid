import { SIMULATOR_SETTINGS } from '@livepulse/contracts';
import { planTick } from '../domain/simulation.js';

/**
 * @typedef {object} SimulatorState
 * @property {'running' | 'paused'} status
 * @property {1 | 5 | 10} speed
 * @property {string | null} startedAt
 * @property {string | null} lastError
 */

/**
 * Simulation engine control and tick execution.
 *
 * State lives in this process. The scheduler runs ticks only on the instance holding the job
 * leadership lock, so a single engine drives the database at any time.
 *
 * @param {object} deps
 * @param {ReturnType<typeof import('../repositories/simulatorRepository.js').createSimulatorRepository>} deps.simulator
 * @param {import('pino').Logger} deps.logger
 * @param {() => Promise<void>} deps.afterReset Maintenance after a reset (statistics, detection).
 * @param {(state: SimulatorState) => void} [deps.onStateChange]
 * @param {() => void} [deps.requestTick] Asks the scheduler for an immediate tick.
 * @param {() => number} [deps.random]
 * @param {import('../platform/metrics.js').Metrics} [deps.metrics]
 */
export function createSimulatorService({
  simulator,
  logger,
  afterReset,
  onStateChange = () => undefined,
  requestTick = () => undefined,
  random = Math.random,
  metrics,
}) {
  /** @type {SimulatorState} */
  let state = { status: 'paused', speed: 1, startedAt: null, lastError: null };
  let consecutiveFailures = 0;

  /** @param {Partial<SimulatorState>} changes */
  const update = (changes) => {
    state = { ...state, ...changes };
    onStateChange(state);
    return state;
  };

  return {
    /** @returns {SimulatorState} */
    status() {
      return state;
    },

    /**
     * Starts the engine, or changes speed while running. Idempotent.
     *
     * @param {1 | 5 | 10} speed
     */
    start(speed) {
      const wasRunning = state.status === 'running';
      consecutiveFailures = 0;
      logger.info({ speed }, 'simulator running');
      const next = update({
        status: 'running',
        speed,
        startedAt: wasRunning ? state.startedAt : new Date().toISOString(),
        lastError: null,
      });
      // The first tick runs immediately rather than at the next interval boundary, so activity
      // appears within the tick latency of pressing Start, not up to two seconds later.
      if (!wasRunning) {
        requestTick();
      }
      return next;
    },

    stop() {
      if (state.status === 'running') {
        logger.info('simulator paused');
      }
      return update({ status: 'paused' });
    },

    /** Stops the engine and restores the post-seed state; history is preserved. */
    async reset() {
      update({ status: 'paused' });
      const summary = await simulator.resetToBaseline();
      logger.info({ ...summary }, 'simulator reset to baseline');
      await afterReset();
      return summary;
    },

    /**
     * Executes one tick when running. A run of consecutive failures pauses the engine with the
     * reason, instead of retrying a broken operation every two seconds indefinitely.
     */
    async tick() {
      if (state.status !== 'running') {
        return null;
      }
      try {
        const gyms = await simulator.gymStates();
        const plan = planTick({
          gyms: gyms.map((gym) => ({
            id: gym.id,
            name: gym.name,
            capacity: gym.capacity,
            opensAt: gym.opens_at,
            closesAt: gym.closes_at,
            occupancy: gym.occupancy,
          })),
          now: new Date(),
          speed: state.speed,
          random,
        });
        const outcome = await simulator.applyTick(plan);
        consecutiveFailures = 0;
        metrics?.countSimulatorTick(outcome);
        logger.debug({ ...outcome, offPeak: plan.offPeak }, 'simulator tick');
        return outcome;
      } catch (error) {
        consecutiveFailures += 1;
        logger.error({ err: error, consecutiveFailures }, 'simulator tick failed');
        if (consecutiveFailures >= SIMULATOR_SETTINGS.maxConsecutiveFailures) {
          update({
            status: 'paused',
            lastError: error instanceof Error ? error.message : 'simulator tick failed',
          });
        }
        return null;
      }
    },
  };
}
