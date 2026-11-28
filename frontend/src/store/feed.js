import { create } from 'zustand';
import { ACTIVITY_FEED } from '@livepulse/contracts';

/**
 * @typedef {import('../features/live-dashboard/model.js').FeedItem} FeedItem
 *
 * @typedef {object} FeedState
 * @property {FeedItem[]} items Newest first, at most 20.
 * @property {'idle' | 'ready' | 'error'} status
 * @property {(items: FeedItem[]) => void} replace
 * @property {(item: FeedItem) => void} add
 * @property {() => void} setError
 */

/**
 * Network-wide activity feed as a bounded ring buffer. Items are keyed by outbox event id, so
 * an event seen both in a REST resync and on the live stream appears once.
 */
export const useFeedStore = create(
  /** @returns {FeedState} */
  (set) => ({
    items: [],
    status: 'idle',
    replace: (items) => set({ items: items.slice(0, ACTIVITY_FEED.maxItems), status: 'ready' }),
    add: (item) =>
      set((state) => {
        if (state.items.some((existing) => existing.id === item.id)) {
          return state;
        }
        const items = [item, ...state.items]
          .sort((a, b) => b.id - a.id)
          .slice(0, ACTIVITY_FEED.maxItems);
        return { items, status: 'ready' };
      }),
    setError: () => set((state) => ({ status: state.items.length ? state.status : 'error' })),
  }),
);
