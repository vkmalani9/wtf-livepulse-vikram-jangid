/*
 * Builders for server messages in the shape the realtime contract defines. Defaults describe a
 * valid message; tests override only the fields they care about.
 */

export const GYM_A = '11111111-1111-4111-8111-111111111111';
export const GYM_B = '22222222-2222-4222-8222-222222222222';

const NOW = '2026-11-29T10:00:00.000+05:30';

/** @param {string} type @param {Record<string, unknown>} fields @param {number | null} [eventId] */
const envelope = (type, fields, eventId = null) => ({
  v: 1,
  type,
  event_id: eventId,
  emitted_at: NOW,
  ...fields,
});

export const hello = (overrides = {}) =>
  envelope('HELLO', {
    server_time: NOW,
    latest_event_id: 10,
    simulator: { status: 'paused', speed: 1 },
    ...overrides,
  });

export const checkin = (overrides = {}, eventId = 101) =>
  envelope(
    'CHECKIN_EVENT',
    {
      gym_id: GYM_A,
      gym_name: 'WTF Gyms — Bandra West',
      member_name: 'Asha Rao',
      timestamp: NOW,
      current_occupancy: 120,
      capacity_pct: 40,
      ...overrides,
    },
    eventId,
  );

export const payment = (overrides = {}, eventId = 102) =>
  envelope(
    'PAYMENT_EVENT',
    {
      gym_id: GYM_A,
      gym_name: 'WTF Gyms — Bandra West',
      amount: 1499,
      plan_type: 'monthly',
      member_name: 'Ravi Iyer',
      today_total: 9995,
      timestamp: NOW,
      ...overrides,
    },
    eventId,
  );

export const anomalyDetected = (overrides = {}, eventId = 103) =>
  envelope(
    'ANOMALY_DETECTED',
    {
      anomaly_id: '33333333-3333-4333-8333-333333333333',
      gym_id: GYM_A,
      gym_name: 'WTF Gyms — Bandra West',
      anomaly_type: 'capacity_breach',
      severity: 'critical',
      message: 'Bandra West at 92.0% capacity (276 / 300)',
      detected_at: NOW,
      ...overrides,
    },
    eventId,
  );

export const anomalyResolved = (overrides = {}, eventId = 104) =>
  envelope(
    'ANOMALY_RESOLVED',
    {
      anomaly_id: '33333333-3333-4333-8333-333333333333',
      gym_id: GYM_A,
      resolved_at: NOW,
      ...overrides,
    },
    eventId,
  );

export const anomalyDismissed = (overrides = {}, eventId = 105) =>
  envelope(
    'ANOMALY_DISMISSED',
    { anomaly_id: '33333333-3333-4333-8333-333333333333', gym_id: GYM_A, ...overrides },
    eventId,
  );

/** A gym summary row as `GET /api/gyms` returns it. */
export const gymRow = (overrides = {}) => ({
  id: GYM_A,
  name: 'WTF Gyms — Bandra West',
  city: 'Mumbai',
  capacity: 300,
  status: 'active',
  opens_at: '05:00',
  closes_at: '23:00',
  current_occupancy: 100,
  capacity_pct: 33.3,
  today_revenue: 8496,
  today_payments: 4,
  active_anomalies: 0,
  ...overrides,
});
