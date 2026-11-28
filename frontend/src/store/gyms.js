import { create } from 'zustand';
import { capacityPct } from '@livepulse/contracts';

const SELECTED_GYM_KEY = 'livepulse.selectedGym';

/**
 * @typedef {object} GymRow
 * @property {string} id
 * @property {string} name
 * @property {string} city
 * @property {number} capacity
 * @property {'active' | 'inactive' | 'maintenance'} status
 * @property {string} opens_at
 * @property {string} closes_at
 * @property {number} current_occupancy
 * @property {number} capacity_pct
 * @property {number} today_revenue
 * @property {number} today_payments
 * @property {number} active_anomalies
 *
 * @typedef {object} GymsState
 * @property {GymRow[]} gyms Directory with live figures, ordered by name.
 * @property {string | null} selectedGymId
 * @property {'idle' | 'loading' | 'ready' | 'error'} status
 * @property {string | null} error
 * @property {() => void} setLoading
 * @property {(gyms: GymRow[]) => void} setGyms
 * @property {(message: string) => void} setError
 * @property {(id: string) => void} selectGym
 * @property {(id: string, occupancy: number) => void} setOccupancy
 * @property {(id: string, todayRevenue: number) => void} recordPayment
 * @property {(id: string, delta: number) => void} adjustAnomalies
 */

const readSavedSelection = () => {
  try {
    return window.localStorage.getItem(SELECTED_GYM_KEY);
  } catch {
    return null;
  }
};

/**
 * Gym directory with live occupancy and revenue, plus the operator's selected location. Live
 * events patch individual gyms in place; a resync replaces the whole list.
 */
export const useGymsStore = create(
  /** @returns {GymsState} */
  (set, get) => ({
    gyms: [],
    selectedGymId: readSavedSelection(),
    status: 'idle',
    error: null,

    setLoading: () => set((state) => ({ status: state.gyms.length ? state.status : 'loading' })),

    setGyms: (gyms) => {
      const saved = get().selectedGymId;
      const selected = gyms.some((gym) => gym.id === saved) ? saved : (gyms[0]?.id ?? null);
      set({ gyms, status: 'ready', error: null, selectedGymId: selected });
    },

    setError: (message) =>
      set((state) => ({ error: message, status: state.gyms.length ? 'ready' : 'error' })),

    selectGym: (id) => {
      try {
        window.localStorage.setItem(SELECTED_GYM_KEY, id);
      } catch {
        // Selection still works for this session when storage is unavailable.
      }
      set({ selectedGymId: id });
    },

    setOccupancy: (id, occupancy) =>
      set((state) => ({
        gyms: state.gyms.map((gym) =>
          gym.id === id
            ? {
                ...gym,
                current_occupancy: occupancy,
                capacity_pct: capacityPct(occupancy, gym.capacity),
              }
            : gym,
        ),
      })),

    recordPayment: (id, todayRevenue) =>
      set((state) => ({
        gyms: state.gyms.map((gym) =>
          gym.id === id
            ? { ...gym, today_revenue: todayRevenue, today_payments: gym.today_payments + 1 }
            : gym,
        ),
      })),

    adjustAnomalies: (id, delta) =>
      set((state) => ({
        gyms: state.gyms.map((gym) =>
          gym.id === id
            ? { ...gym, active_anomalies: Math.max(0, gym.active_anomalies + delta) }
            : gym,
        ),
      })),
  }),
);
