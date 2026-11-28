import { create } from 'zustand';

/**
 * @typedef {'live' | 'connecting' | 'offline'} ConnectionStatus
 *
 * @typedef {object} ConnectionState
 * @property {ConnectionStatus} status Real-time link state; only `live` may show a live indicator.
 * @property {string | null} lastMessageAt ISO time of the last message received.
 * @property {(status: ConnectionStatus) => void} setStatus
 * @property {(at: string) => void} markMessage
 */

/**
 * Real-time connection state. It starts `offline` and only the WebSocket client moves it to
 * `live`, so the interface can never claim a live link that does not exist.
 */
export const useConnectionStore = create(
  /** @returns {ConnectionState} */
  (set) => ({
    status: 'offline',
    lastMessageAt: null,
    setStatus: (status) => set({ status }),
    markMessage: (at) => set({ lastMessageAt: at }),
  }),
);
