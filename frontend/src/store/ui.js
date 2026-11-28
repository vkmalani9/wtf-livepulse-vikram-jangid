import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * @typedef {'dark' | 'light'} Theme
 *
 * @typedef {object} UiState
 * @property {Theme} theme
 * @property {boolean} sidebarCollapsed
 * @property {(theme: Theme) => void} setTheme
 * @property {() => void} toggleSidebar
 */

/** Storage key shared with public/theme-init.js, which applies the theme before first paint. */
export const UI_STORAGE_KEY = 'livepulse.ui';

/**
 * User interface preferences, persisted per browser. Dark is the default because the
 * dashboard runs on operations-floor screens; light is an explicit user choice.
 */
export const useUiStore = create(
  persist(
    /** @returns {UiState} */
    (set) => ({
      theme: 'dark',
      sidebarCollapsed: false,
      setTheme: (theme) => {
        // Applied synchronously so components re-rendering for the new theme already read the
        // new token values (charts resolve colours from CSS variables during render).
        document.documentElement.setAttribute('data-theme', theme);
        set({ theme });
      },
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
    }),
    {
      name: UI_STORAGE_KEY,
      storage: createJSONStorage(() => window.localStorage),
      partialize: (state) => ({ theme: state.theme, sidebarCollapsed: state.sidebarCollapsed }),
      version: 1,
    },
  ),
);
