import { create } from 'zustand';

const WINDOW_MS = 60_000;

/**
 * @typedef {object} ThroughputState
 * @property {number[]} checkins Receipt times within the last minute.
 * @property {number[]} checkouts
 * @property {number[]} payments
 * @property {(kind: 'checkins' | 'checkouts' | 'payments') => void} record
 */

/** Live events received per minute, shown on the simulator page. */
export const useThroughputStore = create(
  /** @returns {ThroughputState} */
  (set) => ({
    checkins: [],
    checkouts: [],
    payments: [],
    record: (kind) =>
      set((state) => {
        const now = Date.now();
        return { [kind]: [...state[kind].filter((at) => now - at < WINDOW_MS), now] };
      }),
  }),
);

/**
 * Count of events of one kind in the trailing minute.
 *
 * @param {number[]} times
 * @param {number} now
 */
export const perMinute = (times, now) => times.filter((at) => now - at < WINDOW_MS).length;
