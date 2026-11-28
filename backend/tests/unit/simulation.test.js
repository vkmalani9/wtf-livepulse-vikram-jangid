import { SIMULATOR_SETTINGS } from '@livepulse/contracts';
import { planTick } from '../../src/domain/simulation.js';
import { createRandom } from '../../src/db/seeds/random.js';

const ist = (local) => new Date(`${local.replace(' ', 'T')}:00+05:30`);

const gym = (overrides = {}) => ({
  id: 'bandra',
  name: 'WTF Gyms — Bandra West',
  capacity: 300,
  opensAt: '05:00',
  closesAt: '23:00',
  occupancy: 50,
  ...overrides,
});

/** Mean arrivals per tick over many draws. */
function meanArrivals({ now, speed = 1, gyms = [gym()] }) {
  const random = createRandom(42).next;
  let total = 0;
  const runs = 2000;
  for (let i = 0; i < runs; i += 1) {
    total += planTick({ gyms, now, speed, random }).gyms[0].arrivals;
  }
  return total / runs;
}

describe('planTick', () => {
  it('follows the traffic model: morning rush busier than mid-afternoon', () => {
    const monday = (time) => ist(`2026-11-30 ${time}`);
    expect(meanArrivals({ now: monday('08:00') })).toBeGreaterThan(
      3 * meanArrivals({ now: monday('15:00') }),
    );
  });

  it('scales arrivals with speed', () => {
    const now = ist('2026-11-30 08:00');
    const ratio = meanArrivals({ now, speed: 10 }) / meanArrivals({ now, speed: 1 });
    expect(ratio).toBeGreaterThan(8);
    expect(ratio).toBeLessThan(12);
  });

  it('sends no arrivals to a closed gym while others trade', () => {
    const now = ist('2026-11-30 22:00');
    const plan = planTick({
      gyms: [
        gym({ id: 'velachery', name: 'WTF Gyms — Velachery', opensAt: '06:00', closesAt: '21:00' }),
        gym(),
      ],
      now,
      speed: 10,
      random: createRandom(1).next,
    });
    expect(plan.gyms[0].arrivals).toBe(0);
    expect(plan.offPeak).toBe(false);
  });

  it('keeps a floor of activity when every gym is closed', () => {
    const now = ist('2026-11-30 02:00');
    expect(meanArrivals({ now })).toBeCloseTo(SIMULATOR_SETTINGS.minimumArrivalsPerTick, 1);
    expect(planTick({ gyms: [gym()], now, speed: 1 }).offPeak).toBe(true);
  });

  it('never plans more arrivals than free capacity', () => {
    const now = ist('2026-11-30 08:00');
    for (let i = 0; i < 200; i += 1) {
      const plan = planTick({
        gyms: [gym({ occupancy: 299 })],
        now,
        speed: 10,
        random: Math.random,
      });
      expect(plan.gyms[0].arrivals).toBeLessThanOrEqual(1);
    }
  });

  it('drains departures gradually and compresses session length with speed', () => {
    const now = ist('2026-11-30 08:00');
    const slow = planTick({ gyms: [gym({ occupancy: 276 })], now, speed: 1 });
    const fast = planTick({ gyms: [gym({ occupancy: 276 })], now, speed: 10 });
    expect(slow.gyms[0].maxCheckouts).toBe(14);
    expect(fast.gyms[0].maxCheckouts).toBe(138);
    expect(slow.sessionAge).toEqual({ minSeconds: 90, maxSeconds: 180 });
    expect(fast.sessionAge).toEqual({ minSeconds: 9, maxSeconds: 18 });
  });
});
