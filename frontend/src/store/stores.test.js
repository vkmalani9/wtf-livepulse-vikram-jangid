import { beforeEach, describe, expect, it } from 'vitest';
import { ACTIVITY_FEED } from '@livepulse/contracts';
import { selectActiveAnomalies, selectUnreadCount, useAnomaliesStore } from './anomalies.js';
import { useFeedStore } from './feed.js';

/** @param {number} id */
const feedItem = (id) => ({
  id,
  type: /** @type {const} */ ('CHECKIN'),
  memberName: `Member ${id}`,
  gymName: 'WTF Gyms — Powai',
  amount: null,
  planType: null,
  occurredAt: '2026-11-29T10:00:00.000+05:30',
});

/** @param {string} id @param {'active' | 'resolved' | 'dismissed'} status @param {string} at */
const anomaly = (id, status, at) => ({
  id,
  gym_id: 'gym',
  gym_name: 'WTF Gyms — Powai',
  type: 'revenue_drop',
  severity: 'warning',
  message: 'Revenue drop',
  status,
  detected_at: at,
  resolved_at: null,
});

describe('activity feed store', () => {
  beforeEach(() => useFeedStore.setState({ items: [], status: 'idle' }));

  it('keeps only the newest items up to the feed limit', () => {
    for (let id = 1; id <= ACTIVITY_FEED.maxItems + 5; id += 1) {
      useFeedStore.getState().add(feedItem(id));
    }
    const ids = useFeedStore.getState().items.map((item) => item.id);
    expect(ids).toHaveLength(ACTIVITY_FEED.maxItems);
    expect(ids[0]).toBe(ACTIVITY_FEED.maxItems + 5);
    expect(ids.at(-1)).toBe(6);
  });

  it('orders by event id, so a late older event lands in place', () => {
    useFeedStore.getState().replace([feedItem(30), feedItem(10)]);
    useFeedStore.getState().add(feedItem(20));
    expect(useFeedStore.getState().items.map((item) => item.id)).toEqual([30, 20, 10]);
  });

  it('reports an error only when nothing is on screen yet', () => {
    useFeedStore.getState().setError();
    expect(useFeedStore.getState().status).toBe('error');

    useFeedStore.getState().replace([feedItem(1)]);
    useFeedStore.getState().setError();
    expect(useFeedStore.getState().status).toBe('ready');
  });
});

describe('anomalies store', () => {
  beforeEach(() =>
    useAnomaliesStore.setState({ items: [], status: 'idle', error: null, seenIds: new Set() }),
  );

  it('sorts newest first and counts only unseen active anomalies as unread', () => {
    useAnomaliesStore
      .getState()
      .replace([
        anomaly('a', 'active', '2026-11-29T08:00:00Z'),
        anomaly('b', 'active', '2026-11-29T09:00:00Z'),
        anomaly('c', 'resolved', '2026-11-29T10:00:00Z'),
      ]);
    const state = useAnomaliesStore.getState();
    expect(state.items.map((item) => item.id)).toEqual(['c', 'b', 'a']);
    expect(selectActiveAnomalies(state).map((item) => item.id)).toEqual(['b', 'a']);
    expect(selectUnreadCount(state)).toBe(2);

    useAnomaliesStore.getState().markSeen(['a']);
    expect(selectUnreadCount(useAnomaliesStore.getState())).toBe(1);
  });

  it('remembers seen anomalies in this browser', () => {
    useAnomaliesStore.getState().markSeen(['x', 'y']);
    expect(JSON.parse(window.localStorage.getItem('livepulse.seenAnomalies') ?? '[]')).toEqual([
      'x',
      'y',
    ]);
  });
});
