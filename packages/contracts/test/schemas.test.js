import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AnalyticsQuery,
  AnomaliesQuery,
  ErrorEnvelope,
  RecentEventsQuery,
  SimulatorStartBody,
} from '../src/api/index.js';
import { SERVER_MESSAGE_TYPES, ServerMessage } from '../src/realtime/index.js';

const GYM_ID = '0b9f7c34-9a5e-4c1b-8f0e-2f6d2f1c1a11';
const NOW = '2026-11-28T09:30:00+05:30';

test('server message union covers the five spec events and the control messages', () => {
  for (const type of [
    'CHECKIN_EVENT',
    'CHECKOUT_EVENT',
    'PAYMENT_EVENT',
    'ANOMALY_DETECTED',
    'ANOMALY_RESOLVED',
    'HELLO',
    'HEARTBEAT',
    'SIMULATOR_STATE',
    'ANOMALY_DISMISSED',
    'RESYNC_REQUIRED',
  ]) {
    assert.ok(SERVER_MESSAGE_TYPES.includes(type), type);
  }
});

test('a check-in event with the spec fields validates; unknown fields are rejected', () => {
  const message = {
    v: 1,
    event_id: 42,
    emitted_at: NOW,
    type: 'CHECKIN_EVENT',
    gym_id: GYM_ID,
    gym_name: 'WTF Gyms — Bandra West',
    member_name: 'Priya Mehta',
    timestamp: NOW,
    current_occupancy: 277,
    capacity_pct: 92.3,
  };
  assert.equal(ServerMessage.safeParse(message).success, true);
  assert.equal(ServerMessage.safeParse({ ...message, extra: true }).success, false);
  assert.equal(ServerMessage.safeParse({ ...message, current_occupancy: -1 }).success, false);
});

test('analytics query defaults to 30 days and rejects unknown ranges', () => {
  assert.deepEqual(AnalyticsQuery.parse({}), { dateRange: '30d' });
  assert.equal(AnalyticsQuery.safeParse({ dateRange: '1y' }).success, false);
  assert.equal(AnalyticsQuery.safeParse({ dateRange: '7d', other: 'x' }).success, false);
});

test('anomaly query parses the include list and validates ids and severities', () => {
  assert.deepEqual(AnomaliesQuery.parse({ include: 'resolved_24h, dismissed,dismissed' }), {
    include: ['resolved_24h', 'dismissed'],
  });
  assert.equal(AnomaliesQuery.safeParse({ include: 'everything' }).success, false);
  assert.equal(AnomaliesQuery.safeParse({ gym_id: 'not-a-uuid' }).success, false);
  assert.equal(AnomaliesQuery.safeParse({ severity: 'info' }).success, false);
});

test('simulator start accepts only the three speeds', () => {
  for (const speed of [1, 5, 10]) {
    assert.equal(SimulatorStartBody.safeParse({ speed }).success, true);
  }
  for (const speed of [0, 3, '5', null]) {
    assert.equal(SimulatorStartBody.safeParse({ speed }).success, false);
  }
});

test('recent events limit is coerced and capped at the feed size', () => {
  assert.deepEqual(RecentEventsQuery.parse({}), { limit: 20 });
  assert.deepEqual(RecentEventsQuery.parse({ limit: '5' }), { limit: 5 });
  assert.equal(RecentEventsQuery.safeParse({ limit: '21' }).success, false);
});

test('error envelope shape', () => {
  assert.equal(
    ErrorEnvelope.safeParse({
      error: { code: 'NOT_FOUND', message: 'Gym not found', requestId: 'r1' },
    }).success,
    true,
  );
  assert.equal(ErrorEnvelope.safeParse({ message: 'flat' }).success, false);
});
