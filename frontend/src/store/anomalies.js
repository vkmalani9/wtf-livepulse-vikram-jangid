import { create } from 'zustand';

const SEEN_KEY = 'livepulse.seenAnomalies';
const MAX_SEEN = 500;

/**
 * @typedef {object} AnomalyRow
 * @property {string} id
 * @property {string} gym_id
 * @property {string} gym_name
 * @property {'zero_checkins' | 'capacity_breach' | 'revenue_drop'} type
 * @property {'warning' | 'critical'} severity
 * @property {string} message
 * @property {'active' | 'dismissed' | 'resolved'} status
 * @property {string} detected_at
 * @property {string | null} resolved_at
 *
 * @typedef {object} AnomaliesState
 * @property {AnomalyRow[]} items Active and recently resolved, newest first.
 * @property {'idle' | 'loading' | 'ready' | 'error'} status
 * @property {string | null} error
 * @property {Set<string>} seenIds Anomalies already viewed on the Anomalies page in this browser.
 * @property {() => void} setLoading
 * @property {(items: AnomalyRow[]) => void} replace
 * @property {(message: string) => void} setError
 * @property {(item: AnomalyRow) => void} upsert
 * @property {(id: string, changes: Partial<AnomalyRow>) => void} update
 * @property {(ids: string[]) => void} markSeen
 */

/** @returns {Set<string>} */
const loadSeen = () => {
  try {
    return new Set(JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
};

/** @param {Set<string>} seen */
const saveSeen = (seen) => {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-MAX_SEEN)));
  } catch {
    // Unread tracking degrades to this session when storage is unavailable.
  }
};

const byNewest = (/** @type {AnomalyRow} */ a, /** @type {AnomalyRow} */ b) =>
  b.detected_at.localeCompare(a.detected_at);

/** Anomaly log state and the per-browser record of which anomalies have been seen. */
export const useAnomaliesStore = create(
  /** @returns {AnomaliesState} */
  (set) => ({
    items: [],
    status: 'idle',
    error: null,
    seenIds: loadSeen(),

    setLoading: () => set((state) => ({ status: state.items.length ? state.status : 'loading' })),
    replace: (items) => set({ items: [...items].sort(byNewest), status: 'ready', error: null }),
    setError: (message) =>
      set((state) => ({ error: message, status: state.items.length ? 'ready' : 'error' })),

    upsert: (item) =>
      set((state) => ({
        items: [item, ...state.items.filter((existing) => existing.id !== item.id)].sort(byNewest),
      })),

    update: (id, changes) =>
      set((state) => ({
        items: state.items.map((item) => (item.id === id ? { ...item, ...changes } : item)),
      })),

    markSeen: (ids) =>
      set((state) => {
        if (ids.every((id) => state.seenIds.has(id))) {
          return state;
        }
        const seenIds = new Set([...state.seenIds, ...ids]);
        saveSeen(seenIds);
        return { seenIds };
      }),
  }),
);

/** Active anomalies (neither resolved nor dismissed). @param {AnomaliesState} state */
export const selectActiveAnomalies = (state) =>
  state.items.filter((item) => item.status === 'active');

/** Active anomalies not yet viewed in this browser. @param {AnomaliesState} state */
export const selectUnreadCount = (state) =>
  state.items.filter((item) => item.status === 'active' && !state.seenIds.has(item.id)).length;
