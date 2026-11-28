import { create } from 'zustand';

/**
 * @typedef {object} SimulatorState
 * @property {'running' | 'paused'} status
 * @property {1 | 5 | 10} speed
 * @property {string | null} startedAt
 * @property {string | null} lastError
 * @property {boolean} loaded
 * @property {(changes: Partial<Omit<SimulatorState, 'set'>>) => void} set
 */

/** Simulation engine state, mirrored from the server via REST and SIMULATOR_STATE messages. */
export const useSimulatorStore = create(
  /** @returns {SimulatorState} */
  (set) => ({
    status: 'paused',
    speed: 1,
    startedAt: null,
    lastError: null,
    loaded: false,
    set: (changes) => set({ ...changes, loaded: true }),
  }),
);
