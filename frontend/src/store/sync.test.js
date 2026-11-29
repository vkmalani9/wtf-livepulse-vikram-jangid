import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerMessage } from '@livepulse/contracts/realtime';
import {
  GYM_A,
  GYM_B,
  anomalyDetected,
  anomalyDismissed,
  anomalyResolved,
  checkin,
  gymRow,
  hello,
  payment,
} from '../test/messages.js';
import { useAnomaliesStore } from './anomalies.js';
import { useFeedStore } from './feed.js';
import { useGymsStore } from './gyms.js';
import { useSimulatorStore } from './simulator.js';
import { applyServerMessage } from './sync.js';

vi.mock('../lib/api.js', () => ({
  api: {
    gyms: vi.fn(async () => [gymRow({ current_occupancy: 210 })]),
    anomalies: vi.fn(async () => []),
    recentEvents: vi.fn(async () => [
      {
        event_id: 9,
        type: 'CHECKIN',
        gym_id: GYM_A,
        gym_name: 'WTF Gyms — Bandra West',
        member_name: 'Asha Rao',
        amount: null,
        plan_type: null,
        occurred_at: '2026-11-29T09:59:00.000+05:30',
      },
    ]),
    simulatorStatus: vi.fn(async () => ({
      status: 'running',
      speed: 5,
      started_at: '2026-11-29T09:00:00.000+05:30',
      last_error: null,
    })),
  },
}));

const gym = (id = GYM_A) => useGymsStore.getState().gyms.find((row) => row.id === id);

beforeEach(() => {
  useGymsStore.setState({
    gyms: [gymRow(), gymRow({ id: GYM_B, name: 'WTF Gyms — Powai', capacity: 250 })],
    status: 'ready',
    error: null,
  });
  useFeedStore.setState({ items: [], status: 'ready' });
  useAnomaliesStore.setState({ items: [], status: 'ready', error: null, seenIds: new Set() });
});

describe('message fixtures', () => {
  it('match the realtime contract', () => {
    for (const message of [
      hello(),
      checkin(),
      payment(),
      anomalyDetected(),
      anomalyResolved(),
      anomalyDismissed(),
    ]) {
      expect(ServerMessage.safeParse(message).success).toBe(true);
    }
  });
});

describe('applyServerMessage', () => {
  it('applies absolute occupancy from a check-in and recomputes capacity share', () => {
    applyServerMessage(checkin({ current_occupancy: 150 }));

    expect(gym().current_occupancy).toBe(150);
    expect(gym().capacity_pct).toBe(50);
    expect(gym(GYM_B).current_occupancy).toBe(100);
  });

  it('adds feed items once, even when the same event arrives twice', () => {
    applyServerMessage(checkin({}, 200));
    applyServerMessage(checkin({}, 200));
    applyServerMessage(checkin({ member_name: 'Kiran Shah' }, 201));

    const items = useFeedStore.getState().items;
    expect(items.map((item) => item.id)).toEqual([201, 200]);
    expect(items[0]).toMatchObject({ type: 'CHECKIN', memberName: 'Kiran Shah' });
  });

  it('takes the server total for revenue and counts the payment', () => {
    applyServerMessage(payment({ today_total: 12345 }));

    expect(gym().today_revenue).toBe(12345);
    expect(gym().today_payments).toBe(5);
    expect(useFeedStore.getState().items[0]).toMatchObject({ type: 'PAYMENT', amount: 1499 });
  });

  it('counts a detected anomaly once per id, however often it is announced', () => {
    applyServerMessage(anomalyDetected());
    applyServerMessage(anomalyDetected());

    expect(gym().active_anomalies).toBe(1);
    expect(useAnomaliesStore.getState().items).toHaveLength(1);
  });

  it('decrements the count once when a dismissed anomaly later resolves', () => {
    applyServerMessage(anomalyDetected());
    applyServerMessage(anomalyDismissed());
    expect(gym().active_anomalies).toBe(0);

    applyServerMessage(anomalyResolved());
    expect(gym().active_anomalies).toBe(0);
    expect(useAnomaliesStore.getState().items[0].status).toBe('resolved');
  });

  it('ignores resolution of an anomaly it never saw', () => {
    applyServerMessage(anomalyResolved());

    expect(gym().active_anomalies).toBe(0);
    expect(useAnomaliesStore.getState().items).toEqual([]);
  });

  it('refetches every read model when the server says hello', async () => {
    applyServerMessage(hello());

    await vi.waitFor(() => expect(gym().current_occupancy).toBe(210));
    expect(useFeedStore.getState().items).toHaveLength(1);
    expect(useSimulatorStore.getState()).toMatchObject({ status: 'running', speed: 5 });
  });
});
