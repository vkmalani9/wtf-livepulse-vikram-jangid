import { create } from 'zustand';

const TOAST_LIFETIME_MS = 6_000;
const MAX_TOASTS = 4;

/**
 * @typedef {object} Toast
 * @property {number} id
 * @property {'critical' | 'warning' | 'success' | 'info'} tone
 * @property {string} title
 * @property {string} message
 *
 * @typedef {object} ToastsState
 * @property {Toast[]} toasts
 * @property {(toast: Omit<Toast, 'id'>) => void} push
 * @property {(id: number) => void} dismiss
 */

let nextId = 1;

/** Transient notifications; the newest few are kept and each expires on its own. */
export const useToastStore = create(
  /** @returns {ToastsState} */
  (set, get) => ({
    toasts: [],
    push: (toast) => {
      const id = nextId;
      nextId += 1;
      set((state) => ({ toasts: [...state.toasts, { ...toast, id }].slice(-MAX_TOASTS) }));
      setTimeout(() => get().dismiss(id), TOAST_LIFETIME_MS);
    },
    dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
  }),
);
