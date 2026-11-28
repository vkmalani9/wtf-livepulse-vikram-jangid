import { create } from 'zustand';

/**
 * @typedef {import('zod').infer<typeof import('@livepulse/contracts/api').GymSummary>} GymSummary
 *
 * @typedef {object} GymsState
 * @property {GymSummary[]} gyms Directory with live occupancy and revenue, ordered by name.
 * @property {string | null} selectedGymId Gym driving the gym-scoped widgets.
 * @property {'idle' | 'loading' | 'ready' | 'error'} status
 * @property {(gyms: GymSummary[]) => void} setGyms
 * @property {(id: string) => void} selectGym
 */

/** Gym directory and the operator's current selection. */
export const useGymsStore = create(
  /** @returns {GymsState} */
  (set, get) => ({
    gyms: [],
    selectedGymId: null,
    status: 'idle',
    setGyms: (gyms) =>
      set({
        gyms,
        status: 'ready',
        selectedGymId: get().selectedGymId ?? gyms[0]?.id ?? null,
      }),
    selectGym: (id) => set({ selectedGymId: id }),
  }),
);
