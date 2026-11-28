import { evaluateAnomalies } from '../../src/domain/anomalies/engine.js';
import { capacityBreach } from '../../src/domain/anomalies/rules/capacityBreach.js';
import { revenueDrop } from '../../src/domain/anomalies/rules/revenueDrop.js';
import { zeroCheckins } from '../../src/domain/anomalies/rules/zeroCheckins.js';

/** @param {string} local IST wall time, e.g. `2026-11-30 10:30`. */
const ist = (local) => new Date(`${local.replace(' ', 'T')}:00+05:30`);
const minutesBefore = (instant, minutes) => new Date(instant.getTime() - minutes * 60_000);

/** @returns {import('../../src/domain/anomalies/types.js').GymSnapshot} */
const snapshot = (overrides = {}) => ({
  gymId: 'gym-1',
  gymName: 'WTF Gyms — Velachery',
  status: 'active',
  capacity: 100,
  opensAt: '06:00',
  closesAt: '21:00',
  occupancy: 10,
  lastCheckinAt: null,
  revenueToday: 5000,
  revenueLastWeek: 5000,
  ...overrides,
});

const context = (now, demoHours = 'off') => ({ now, demoHours });

describe('zero check-ins rule', () => {
  const now = ist('2026-11-30 10:30');

  it('fires after two silent hours once the gym has traded for two hours', () => {
    const message = zeroCheckins.detect(
      snapshot({ lastCheckinAt: minutesBefore(now, 130) }),
      context(now),
    );
    expect(message).toBe('Velachery has recorded no check-ins for 2 h 10 min during trading hours');
  });

  it('does not fire when the last check-in is under two hours old', () => {
    expect(
      zeroCheckins.detect(snapshot({ lastCheckinAt: minutesBefore(now, 119) }), context(now)),
    ).toBeNull();
  });

  it('does not fire in the first two hours after opening', () => {
    const early = ist('2026-11-30 07:30');
    expect(
      zeroCheckins.detect(snapshot({ lastCheckinAt: minutesBefore(early, 600) }), context(early)),
    ).toBeNull();
  });

  it('does not fire while the gym is closed, unless demo hours are enabled', () => {
    const night = ist('2026-11-30 23:00');
    const silent = snapshot({ lastCheckinAt: minutesBefore(night, 300) });
    expect(zeroCheckins.detect(silent, context(night))).toBeNull();
    expect(zeroCheckins.detect(silent, context(night, 'always'))).not.toBeNull();
  });

  it('ignores gyms that are not active', () => {
    expect(
      zeroCheckins.detect(snapshot({ status: 'maintenance', lastCheckinAt: null }), context(now)),
    ).toBeNull();
  });

  it('resolves on the first check-in after detection', () => {
    const anomaly = {
      id: 'a1',
      gymId: 'gym-1',
      type: 'zero_checkins',
      detectedAt: now,
      dismissed: false,
    };
    expect(
      zeroCheckins.shouldResolve(snapshot({ lastCheckinAt: minutesBefore(now, 1) }), anomaly),
    ).toBe(false);
    expect(
      zeroCheckins.shouldResolve(
        snapshot({ lastCheckinAt: new Date(now.getTime() + 1000) }),
        anomaly,
      ),
    ).toBe(true);
  });
});

describe('capacity breach rule', () => {
  it('fires strictly above 90% and names the gym and counts', () => {
    expect(capacityBreach.detect(snapshot({ occupancy: 90 }))).toBeNull();
    expect(capacityBreach.detect(snapshot({ occupancy: 91 }))).toBe(
      'Velachery at 91.0% capacity (91 / 100)',
    );
  });

  it('holds between 85% and 90% and resolves below 85%', () => {
    expect(capacityBreach.shouldResolve(snapshot({ occupancy: 86 }))).toBe(false);
    expect(capacityBreach.shouldResolve(snapshot({ occupancy: 85 }))).toBe(false);
    expect(capacityBreach.shouldResolve(snapshot({ occupancy: 84 }))).toBe(true);
  });
});

describe('revenue drop rule', () => {
  const now = ist('2026-11-28 12:00');

  it('fires when today is at or below 70% of the same weekday last week', () => {
    expect(
      revenueDrop.detect(snapshot({ revenueToday: 7100, revenueLastWeek: 10000 }), context(now)),
    ).toBeNull();
    expect(
      revenueDrop.detect(snapshot({ revenueToday: 7000, revenueLastWeek: 10000 }), context(now)),
    ).toBe('Velachery revenue today ₹7,000 is 30% below last Saturday (₹10,000)');
  });

  it('needs a non-zero baseline', () => {
    expect(
      revenueDrop.detect(snapshot({ revenueToday: 0, revenueLastWeek: 0 }), context(now)),
    ).toBeNull();
  });

  it('holds below 80% and resolves at 80% recovery', () => {
    expect(
      revenueDrop.shouldResolve(snapshot({ revenueToday: 7900, revenueLastWeek: 10000 })),
    ).toBe(false);
    expect(
      revenueDrop.shouldResolve(snapshot({ revenueToday: 8000, revenueLastWeek: 10000 })),
    ).toBe(true);
  });
});

describe('evaluateAnomalies', () => {
  const now = ist('2026-11-30 10:30');

  it('creates one anomaly per breached rule and gym', () => {
    const evaluation = evaluateAnomalies(
      [
        snapshot({ gymId: 'bandra', occupancy: 92, lastCheckinAt: now }),
        snapshot({
          gymId: 'salt-lake',
          revenueToday: 1499,
          revenueLastWeek: 16992,
          lastCheckinAt: now,
        }),
        snapshot({ gymId: 'velachery', lastCheckinAt: minutesBefore(now, 150) }),
      ],
      [],
      context(now),
    );
    expect(
      evaluation.toCreate.map((item) => `${item.gymId}:${item.type}:${item.severity}`).sort(),
    ).toEqual([
      'bandra:capacity_breach:critical',
      'salt-lake:revenue_drop:warning',
      'velachery:zero_checkins:warning',
    ]);
    expect(evaluation.toResolve).toEqual([]);
  });

  it('never re-creates an open or dismissed anomaly while its condition persists', () => {
    const open = [
      { id: 'a1', gymId: 'bandra', type: 'capacity_breach', detectedAt: now, dismissed: false },
      { id: 'a2', gymId: 'salt-lake', type: 'revenue_drop', detectedAt: now, dismissed: true },
    ];
    const evaluation = evaluateAnomalies(
      [
        snapshot({ gymId: 'bandra', occupancy: 95, lastCheckinAt: now }),
        snapshot({
          gymId: 'salt-lake',
          revenueToday: 0,
          revenueLastWeek: 16992,
          lastCheckinAt: now,
        }),
      ],
      open,
      context(now),
    );
    expect(evaluation).toEqual({ toCreate: [], toResolve: [] });
  });

  it('resolves open anomalies, including dismissed ones, once conditions clear', () => {
    const open = [
      { id: 'a1', gymId: 'bandra', type: 'capacity_breach', detectedAt: now, dismissed: false },
      { id: 'a2', gymId: 'salt-lake', type: 'revenue_drop', detectedAt: now, dismissed: true },
    ];
    const evaluation = evaluateAnomalies(
      [
        snapshot({ gymId: 'bandra', occupancy: 80, lastCheckinAt: now }),
        snapshot({
          gymId: 'salt-lake',
          revenueToday: 14000,
          revenueLastWeek: 16992,
          lastCheckinAt: now,
        }),
      ],
      open,
      context(now),
    );
    expect(evaluation.toResolve.map((anomaly) => anomaly.id).sort()).toEqual(['a1', 'a2']);
    expect(evaluation.toCreate).toEqual([]);
  });
});
