import {
  GYM_DIRECTORY,
  PLAN_DURATION_DAYS,
  PLAN_PRICES_INR,
  SEED_OPEN_SESSIONS,
  SEED_VOLUMES,
  THIRTY_DAY_PAYMENT_COUNTS,
  THIRTY_DAY_REVENUE_BANDS,
  VALIDATION_BANDS,
  parseClock,
  toBusinessClock,
} from '@livepulse/contracts';
import {
  MINUTE_QUANTILES,
  arrivalMinuteQuantiles,
  buildSeedPlan,
} from '../../src/db/seeds/plan.js';
import { allocateProportionally, createRandom } from '../../src/db/seeds/random.js';

/** Reference times covering trading hours, just after midnight and late evening (IST). */
const REFERENCE_TIMES = {
  morning: new Date('2026-11-30T03:30:00Z'), // Monday 09:00 IST
  afterMidnight: new Date('2026-11-28T18:40:00Z'), // Sunday 00:10 IST
  lateEvening: new Date('2026-11-27T17:00:00Z'), // Friday 22:30 IST
};

const within = (value, band) => value >= band.min && value <= band.max;

/**
 * Payments implied by a plan: first payment at joining, second for renewal members one plan
 * period later. Day offsets are local calendar days before the reference date.
 *
 * @param {ReturnType<typeof buildSeedPlan>} plan
 */
function payments(plan) {
  return plan.members.flatMap((member) => {
    const first = { member, day: member.join_day, minute: member.join_minute, kind: 'new' };
    if (member.member_type !== 'renewal') {
      return [first];
    }
    return [
      first,
      {
        member,
        day: member.join_day - PLAN_DURATION_DAYS[member.plan_type],
        minute: member.join_minute,
        kind: 'renewal',
      },
    ];
  });
}

describe.each(Object.entries(REFERENCE_TIMES))('seed plan at %s', (_label, now) => {
  const plan = buildSeedPlan({ now });
  const clock = toBusinessClock(now);
  const allPayments = payments(plan);

  it('creates exactly the specified members per gym and plan', () => {
    expect(plan.members).toHaveLength(5000);
    for (const gym of GYM_DIRECTORY) {
      const gymMembers = plan.members.filter((member) => member.gym_slug === gym.slug);
      expect(gymMembers).toHaveLength(gym.members);
      for (const planType of ['monthly', 'quarterly', 'annual']) {
        expect(gymMembers.filter((member) => member.plan_type === planType)).toHaveLength(
          gym.planMix[planType],
        );
      }
      const active = gymMembers.filter((member) => member.status === 'active').length;
      expect(active).toBe(Math.round((gym.members * gym.activePct) / 100));
    }
  });

  it('keeps active members, renewals and payments inside their acceptance bands', () => {
    const active = plan.members.filter((member) => member.status === 'active').length;
    expect(within(active, VALIDATION_BANDS.activeMembers)).toBe(true);
    const renewals = plan.members.filter((member) => member.member_type === 'renewal');
    expect(renewals).toHaveLength(SEED_VOLUMES.renewalMembers);
    expect(renewals.every((member) => member.plan_type !== 'annual')).toBe(true);
    expect(within(allPayments.length, VALIDATION_BANDS.payments)).toBe(true);
  });

  it('lands each gym on its calibrated 30-day payment counts and revenue band', () => {
    for (const gym of GYM_DIRECTORY) {
      const inWindow = allPayments.filter(
        (payment) => payment.member.gym_slug === gym.slug && payment.day >= 0 && payment.day <= 29,
      );
      const counts = { monthly: 0, quarterly: 0, annual: 0 };
      for (const payment of inWindow) {
        counts[payment.member.plan_type] += 1;
      }
      expect(counts).toEqual({ ...THIRTY_DAY_PAYMENT_COUNTS[gym.slug] });
      const revenue = inWindow.reduce(
        (sum, payment) => sum + PLAN_PRICES_INR[payment.member.plan_type],
        0,
      );
      expect(within(revenue, THIRTY_DAY_REVENUE_BANDS[gym.slug])).toBe(true);
    }
    expect(allPayments.some((payment) => payment.day === 30)).toBe(false);
  });

  it('never dates a payment in the future', () => {
    for (const payment of allPayments) {
      expect(payment.day).toBeGreaterThanOrEqual(0);
      if (payment.day === 0) {
        expect(payment.minute).toBeLessThan(clock.minuteOfDay);
      }
    }
  });

  it('stages the revenue-drop scenario for Salt Lake only', () => {
    const onDay = (slug, day) =>
      allPayments
        .filter((payment) => payment.member.gym_slug === slug && payment.day === day)
        .reduce((sum, payment) => sum + PLAN_PRICES_INR[payment.member.plan_type], 0);

    const saltLastWeek = allPayments.filter(
      (payment) => payment.member.gym_slug === 'salt-lake' && payment.day === 7,
    );
    expect(saltLastWeek.length).toBeGreaterThanOrEqual(8);
    expect(saltLastWeek.length).toBeLessThanOrEqual(10);
    expect(onDay('salt-lake', 7)).toBeGreaterThanOrEqual(15_000);
    expect(onDay('salt-lake', 0)).toBeLessThanOrEqual(3_000);

    for (const gym of GYM_DIRECTORY.filter((candidate) => candidate.slug !== 'salt-lake')) {
      expect(onDay(gym.slug, 7)).toBe(0);
    }
  });

  it('creates the churn population with final visits inside each tier', () => {
    const high = plan.members.filter((member) => member.segment === 'churn_high');
    const critical = plan.members.filter((member) => member.segment === 'churn_critical');
    expect(high).toHaveLength(SEED_VOLUMES.churnHighMembers);
    expect(critical).toHaveLength(SEED_VOLUMES.churnCriticalMembers);
    for (const member of high) {
      expect(member.status).toBe('active');
      expect(member.last_visit_day).toBeGreaterThanOrEqual(46);
      expect(member.last_visit_day).toBeLessThanOrEqual(60);
      expect(member.join_day).toBeGreaterThan(member.last_visit_day);
      expect(member.visit_end_day).toBe(member.last_visit_day + 1);
    }
    for (const member of critical) {
      expect(member.last_visit_day).toBeGreaterThanOrEqual(62);
      expect(member.join_day).toBeGreaterThan(member.last_visit_day);
    }
    expect(high.length + critical.length).toBeGreaterThanOrEqual(
      VALIDATION_BANDS.churnRiskMembers.min,
    );
  });

  it('seeds open sessions for distinct healthy members, including the capacity breach', () => {
    for (const gym of GYM_DIRECTORY) {
      const inside = plan.members.filter(
        (member) => member.gym_slug === gym.slug && member.inside_minutes_ago !== null,
      );
      expect(inside).toHaveLength(SEED_OPEN_SESSIONS[gym.slug]);
      for (const member of inside) {
        expect(member.status).toBe('active');
        expect(['established', 'renewal', 'window_new']).toContain(member.segment);
        expect(member.join_day).toBeGreaterThanOrEqual(1);
        expect(member.inside_minutes_ago).toBeGreaterThanOrEqual(1);
      }
    }
    const bandra = plan.members.filter(
      (member) => member.gym_slug === 'bandra-west' && member.inside_minutes_ago !== null,
    );
    expect(bandra.every((member) => member.inside_minutes_ago < 90)).toBe(true);
  });

  it('keeps lapsed members inactive or frozen with visits that stop in the past', () => {
    const lapsed = plan.members.filter(
      (member) => member.segment === 'inactive' || member.segment === 'frozen',
    );
    expect(lapsed.length).toBe(469 + 233);
    for (const member of lapsed) {
      expect(member.status).toBe(member.segment);
      expect(member.join_day).toBeGreaterThanOrEqual(91);
      expect(member.visit_end_day).toBe(member.stop_day);
      expect(member.last_visit_day).toBeNull();
    }
  });

  it('produces unique emails and well-formed Indian mobile numbers', () => {
    const emails = new Set(plan.members.map((member) => member.email));
    expect(emails.size).toBe(plan.members.length);
    for (const member of plan.members) {
      expect(member.phone).toMatch(/^[789]\d{9}$/);
      expect(member.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    }
  });

  it('keeps the zero-check-in gym silent for at least 2 h 10 min', () => {
    expect(plan.zero_checkin_gym_slug).toBe('velachery');
    expect(plan.zero_checkin_gym_cutoff_minutes).toBeGreaterThanOrEqual(130);
  });
});

describe('buildSeedPlan determinism', () => {
  it('returns identical plans for the same reference time and seed', () => {
    const now = REFERENCE_TIMES.morning;
    expect(buildSeedPlan({ now })).toEqual(buildSeedPlan({ now }));
    expect(buildSeedPlan({ now, seed: 7 }).members[0]).not.toEqual(
      buildSeedPlan({ now }).members[0],
    );
  });
});

describe('arrivalMinuteQuantiles', () => {
  it('maps quantiles to trading minutes only, weighted towards the rush hours', () => {
    const velachery = GYM_DIRECTORY.find((gym) => gym.slug === 'velachery');
    const quantiles = arrivalMinuteQuantiles(velachery);
    expect(quantiles).toHaveLength(MINUTE_QUANTILES);
    expect(Math.min(...quantiles)).toBeGreaterThanOrEqual(parseClock('06:00'));
    expect(Math.max(...quantiles)).toBeLessThan(parseClock('21:00'));
    const share = (from, to) =>
      quantiles.filter((minute) => minute >= parseClock(from) && minute < parseClock(to)).length /
      MINUTE_QUANTILES;
    const morningRushPerHour = share('07:00', '10:00') / 3;
    const afternoonPerHour = share('14:00', '17:00') / 3;
    expect(morningRushPerHour / afternoonPerHour).toBeCloseTo(5, 0);
  });
});

describe('random helpers', () => {
  it('allocates totals proportionally and exactly', () => {
    expect(allocateProportionally(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(allocateProportionally(1000, [1, 3]).reduce((a, b) => a + b, 0)).toBe(1000);
    expect(() => allocateProportionally(5, [0, 0])).toThrow(RangeError);
  });

  it('generates integers within inclusive bounds and rejects empty ranges', () => {
    const random = createRandom(1);
    for (let i = 0; i < 1000; i += 1) {
      const value = random.int(3, 5);
      expect(value).toBeGreaterThanOrEqual(3);
      expect(value).toBeLessThanOrEqual(5);
    }
    expect(() => random.int(5, 3)).toThrow(RangeError);
    expect(() => random.pick([])).toThrow(RangeError);
  });
});
