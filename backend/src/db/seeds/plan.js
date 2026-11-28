import {
  GYM_DIRECTORY,
  PLAN_DURATION_DAYS,
  PLAN_PRICES_INR,
  REVENUE_DROP_SCENARIO,
  SEED_OPEN_SESSIONS,
  SEED_VOLUMES,
  THIRTY_DAY_PAYMENT_COUNTS,
  WEEKDAY_TRAFFIC_MULTIPLIERS,
  ZERO_CHECKIN_SCENARIO,
  CAPACITY_BREACH_SCENARIO,
  MINUTES_PER_DAY,
  isOpenAt,
  minutesOpenToday,
  parseClock,
  toBusinessClock,
  trafficWeightAt,
} from '@livepulse/contracts';
import { FIRST_NAMES, LAST_NAMES } from './names.js';
import { allocateProportionally, createRandom } from './random.js';

/** Default generator seed; a fixed value keeps seeded datasets reproducible. */
export const DEFAULT_SEED = 20_261_128;

/**
 * Payments dated on day offsets 0–29 always satisfy `paid_at >= now() - 30 days`; offsets from
 * 31 onward never do. Day 30 is avoided entirely because it straddles the boundary.
 */
const WINDOW_LAST_DAY = 29;
const OUTSIDE_WINDOW_FIRST_DAY = 31;

/** Earliest day offset with check-in history (90 days: offsets 0–89). */
const HISTORY_LAST_DAY = SEED_VOLUMES.historyDays - 1;

/** Same weekday one week earlier: the revenue-drop comparison day. */
const COMPARISON_DAY = 7;

/** Share of each in-window plan target served by renewal second payments. */
const RENEWAL_WINDOW_SHARE = Object.freeze({ monthly: 0.3, quarterly: 0.35 });

/** Join and visit days for churn tiers, chosen strictly inside each tier's day range. */
const CHURN_DAYS = Object.freeze({
  high: Object.freeze({ min: 46, max: 60 }),
  critical: Object.freeze({ min: 62, max: 85 }),
});

/** Inactive and frozen members joined 91–180 days ago and stopped visiting 46–85 days ago. */
const LAPSED = Object.freeze({ joinMin: 91, joinMax: 180, stopMin: 46, stopMax: 85 });

/** Open sessions started within the last 90 minutes (Data Specification §6.2). */
const OPEN_SESSION_MAX_MINUTES = CAPACITY_BREACH_SCENARIO.openSessionsWithinMinutes - 1;

/** A payment dated today needs a few minutes of headroom before the reference time. */
const TODAY_MIN_HEADROOM_MINUTES = 20;

/**
 * Closed sessions end 45–90 minutes after they start, so generated history stops 90 minutes
 * before the reference time; anyone checked in more recently is one of the open sessions.
 */
export const CLOSED_HISTORY_CUTOFF_MINUTES = 90;

/** Resolution of each gym's arrival-time distribution passed to SQL. */
export const MINUTE_QUANTILES = 1000;

/**
 * Generated visits occasionally overlap another visit by the same member and are discarded in
 * SQL; the raw target is raised slightly so the final count lands on the calibrated volume.
 */
const VISIT_LOSS_COMPENSATION = 1.03;

/**
 * @typedef {'monthly' | 'quarterly' | 'annual'} PlanType
 * @typedef {'renewal' | 'window_new' | 'established' | 'churn_high' | 'churn_critical' | 'inactive' | 'frozen'} Segment
 *
 * @typedef {object} PlannedMember
 * @property {number} seq Global 1-based sequence, also used to make emails unique.
 * @property {string} gym_slug
 * @property {string} name
 * @property {string} email
 * @property {string} phone
 * @property {PlanType} plan_type
 * @property {'new' | 'renewal'} member_type
 * @property {'active' | 'inactive' | 'frozen'} status
 * @property {Segment} segment
 * @property {number} join_day Days before the reference date (local calendar days).
 * @property {number} join_minute Local minute of day of joining (and of the first payment).
 * @property {number | null} last_visit_day Churn members: day of their final visit.
 * @property {number | null} last_visit_minute Churn members: local minute of their final visit.
 * @property {number | null} stop_day Inactive and frozen members: last day with visits.
 * @property {number} visit_start_day Earliest day with generated visits (inclusive).
 * @property {number} visit_end_day Latest day with generated visits (inclusive); start < end means none.
 * @property {number | null} inside_minutes_ago Open session start, in minutes before the reference time.
 *
 * @typedef {object} SeedPlan
 * @property {string} now Reference time (ISO-8601) shared by every seed statement.
 * @property {number} now_minute Local minute of day of the reference time.
 * @property {Array<{ slug: string, name: string, city: string, capacity: number, opens_at: string, closes_at: string }>} gyms
 * @property {PlannedMember[]} members
 * @property {Record<PlanType, number>} prices
 * @property {Record<PlanType, number>} durations
 * @property {number[]} weekday_multipliers
 * @property {Record<string, number[]>} minute_quantiles Arrival minute for each quantile, per gym.
 * @property {number} minute_quantile_count Quantiles per gym.
 * @property {number} visit_target Raw visits to generate before overlap removal.
 * @property {number} closed_history_cutoff_minutes
 * @property {number} zero_checkin_gym_cutoff_minutes Velachery's silence before the reference time.
 * @property {string} zero_checkin_gym_slug
 */

/**
 * Builds the complete member population and generation parameters for one seed run.
 *
 * All calendar placement happens here, so the calibration that keeps the dataset inside the
 * acceptance bands is unit-tested without a database; SQL only materialises the plan in bulk.
 *
 * @param {object} options
 * @param {Date} options.now Reference time; the database's `now()` at seed start.
 * @param {number} [options.seed]
 * @returns {SeedPlan}
 */
export function buildSeedPlan({ now, seed = DEFAULT_SEED }) {
  const random = createRandom(seed);
  const clock = toBusinessClock(now);
  const todayAvailable = clock.minuteOfDay >= TODAY_MIN_HEADROOM_MINUTES;

  const renewalsByGym = allocateProportionally(
    SEED_VOLUMES.renewalMembers,
    GYM_DIRECTORY.map((gym) => gym.planMix.monthly + gym.planMix.quarterly),
  );
  const activeByGym = GYM_DIRECTORY.map((gym) => Math.round((gym.members * gym.activePct) / 100));
  const churnHighByGym = allocateProportionally(SEED_VOLUMES.churnHighMembers, activeByGym);
  const churnCriticalByGym = allocateProportionally(SEED_VOLUMES.churnCriticalMembers, activeByGym);

  /** @type {PlannedMember[]} */
  const members = [];
  const sequence = { next: 1 };

  GYM_DIRECTORY.forEach((gym, index) => {
    members.push(
      ...planGym({
        gym,
        random,
        clock,
        todayAvailable,
        sequence,
        active: activeByGym[index],
        renewals: renewalsByGym[index],
        churnHigh: churnHighByGym[index],
        churnCritical: churnCriticalByGym[index],
      }),
    );
  });

  const forcedVisits =
    members.filter((member) => member.last_visit_day !== null).length +
    members.filter((member) => member.inside_minutes_ago !== null).length;

  return {
    now: now.toISOString(),
    now_minute: clock.minuteOfDay,
    gyms: GYM_DIRECTORY.map((gym) => ({
      slug: gym.slug,
      name: gym.name,
      city: gym.city,
      capacity: gym.capacity,
      opens_at: gym.opensAt,
      closes_at: gym.closesAt,
    })),
    members,
    prices: { ...PLAN_PRICES_INR },
    durations: { ...PLAN_DURATION_DAYS },
    weekday_multipliers: [...WEEKDAY_TRAFFIC_MULTIPLIERS],
    minute_quantiles: Object.fromEntries(
      GYM_DIRECTORY.map((gym) => [gym.slug, arrivalMinuteQuantiles(gym)]),
    ),
    minute_quantile_count: MINUTE_QUANTILES,
    visit_target: Math.round(SEED_VOLUMES.totalCheckins * VISIT_LOSS_COMPENSATION) - forcedVisits,
    closed_history_cutoff_minutes: CLOSED_HISTORY_CUTOFF_MINUTES,
    zero_checkin_gym_cutoff_minutes:
      ZERO_CHECKIN_SCENARIO.minimumSilenceMinutes + random.int(0, 20),
    zero_checkin_gym_slug: ZERO_CHECKIN_SCENARIO.gymSlug,
  };
}

/**
 * @param {object} input
 * @param {import('@livepulse/contracts').GymDefinition} input.gym
 * @param {import('./random.js').Random} input.random
 * @param {{ minuteOfDay: number }} input.clock
 * @param {boolean} input.todayAvailable
 * @param {{ next: number }} input.sequence
 * @param {number} input.active
 * @param {number} input.renewals
 * @param {number} input.churnHigh
 * @param {number} input.churnCritical
 * @returns {PlannedMember[]}
 */
function planGym({
  gym,
  random,
  clock,
  todayAvailable,
  sequence,
  active,
  renewals,
  churnHigh,
  churnCritical,
}) {
  const lapsed = gym.members - active;
  const inactive = Math.round((lapsed * 2) / 3);
  const frozen = lapsed - inactive;
  const isRevenueDropGym = gym.slug === REVENUE_DROP_SCENARIO.gymSlug;

  const [renewalsMonthly, renewalsQuarterly] = allocateProportionally(renewals, [
    gym.planMix.monthly,
    gym.planMix.quarterly,
  ]);
  const target = THIRTY_DAY_PAYMENT_COUNTS[gym.slug];
  const renewalsInWindow = {
    monthly: Math.min(renewalsMonthly, Math.round(target.monthly * RENEWAL_WINDOW_SHARE.monthly)),
    quarterly: Math.min(
      renewalsQuarterly,
      Math.round(target.quarterly * RENEWAL_WINDOW_SHARE.quarterly),
    ),
  };
  const windowNew = {
    monthly: target.monthly - renewalsInWindow.monthly,
    quarterly: target.quarterly - renewalsInWindow.quarterly,
    annual: target.annual,
  };
  const renewalsByPlan = { monthly: renewalsMonthly, quarterly: renewalsQuarterly, annual: 0 };

  const opens = parseClock(gym.opensAt);
  const closes = parseClock(gym.closesAt);
  const tradingMinute = () => random.int(opens, closes - 30);

  /** Allowed in-window days for new joiners: never the comparison day, today only if feasible. */
  const windowDays = [];
  for (let day = isRevenueDropGym || !todayAvailable ? 1 : 0; day <= WINDOW_LAST_DAY; day += 1) {
    if (day !== COMPARISON_DAY) {
      windowDays.push(day);
    }
  }
  /** Renewal second payments land on days 1–29, never on the comparison day. */
  const renewalWindowDays = windowDays.filter((day) => day >= 1);

  const todayMinute = () => {
    const latest = clock.minuteOfDay - 10;
    return latest >= opens ? random.int(opens, latest) : random.int(0, latest);
  };

  /** @type {Omit<PlannedMember, 'seq' | 'gym_slug' | 'name' | 'email' | 'phone' | 'visit_start_day' | 'visit_end_day' | 'inside_minutes_ago'>[]} */
  const drafts = [];
  /** @type {PlanType[]} */
  const leftover = [];

  for (const plan of /** @type {PlanType[]} */ (['monthly', 'quarterly', 'annual'])) {
    const renewalCount = renewalsByPlan[plan];
    const windowCount = windowNew[plan];
    const remaining = gym.planMix[plan] - renewalCount - windowCount;
    if (remaining < 0) {
      throw new RangeError(`${gym.slug}: ${plan} targets exceed members on that plan`);
    }

    for (let i = 0; i < renewalCount; i += 1) {
      const duration = PLAN_DURATION_DAYS[plan];
      const inWindow =
        plan !== 'annual' && i < renewalsInWindow[/** @type {'monthly' | 'quarterly'} */ (plan)];
      const secondPaymentDay = inWindow
        ? random.pick(renewalWindowDays)
        : random.int(OUTSIDE_WINDOW_FIRST_DAY, plan === 'monthly' ? 59 : 90);
      drafts.push({
        plan_type: plan,
        member_type: 'renewal',
        status: 'active',
        segment: 'renewal',
        join_day: secondPaymentDay + duration,
        join_minute: tradingMinute(),
        last_visit_day: null,
        last_visit_minute: null,
        stop_day: null,
      });
    }

    let scenarioLastWeek = isRevenueDropGym
      ? (REVENUE_DROP_SCENARIO.lastWeekPayments[/** @type {'monthly' | 'quarterly'} */ (plan)] ?? 0)
      : 0;
    let scenarioToday =
      isRevenueDropGym && todayAvailable
        ? (REVENUE_DROP_SCENARIO.todayPayments[/** @type {'monthly'} */ (plan)] ?? 0)
        : 0;

    for (let i = 0; i < windowCount; i += 1) {
      let joinDay;
      let joinMinute;
      if (scenarioLastWeek > 0) {
        scenarioLastWeek -= 1;
        joinDay = COMPARISON_DAY;
        joinMinute = tradingMinute();
      } else if (scenarioToday > 0) {
        scenarioToday -= 1;
        joinDay = 0;
        joinMinute = todayMinute();
      } else {
        joinDay = random.pick(windowDays);
        joinMinute = joinDay === 0 ? todayMinute() : tradingMinute();
      }
      drafts.push({
        plan_type: plan,
        member_type: 'new',
        status: 'active',
        segment: 'window_new',
        join_day: joinDay,
        join_minute: joinMinute,
        last_visit_day: null,
        last_visit_minute: null,
        stop_day: null,
      });
    }

    for (let i = 0; i < remaining; i += 1) {
      leftover.push(plan);
    }
  }

  const shuffled = random.shuffle(leftover);
  const segmentQuota = [
    { segment: /** @type {const} */ ('churn_critical'), count: churnCritical },
    { segment: /** @type {const} */ ('churn_high'), count: churnHigh },
    { segment: /** @type {const} */ ('inactive'), count: inactive },
    { segment: /** @type {const} */ ('frozen'), count: frozen },
  ];
  const quotaTotal = segmentQuota.reduce((sum, quota) => sum + quota.count, 0);
  if (quotaTotal > shuffled.length) {
    throw new RangeError(`${gym.slug}: not enough members for churn and lapsed segments`);
  }

  let cursor = 0;
  for (const { segment, count } of segmentQuota) {
    for (let i = 0; i < count; i += 1) {
      const plan = shuffled[cursor];
      cursor += 1;
      if (segment === 'churn_critical' || segment === 'churn_high') {
        const range = segment === 'churn_critical' ? CHURN_DAYS.critical : CHURN_DAYS.high;
        const lastVisitDay = random.int(range.min, range.max);
        drafts.push({
          plan_type: plan,
          member_type: 'new',
          status: 'active',
          segment,
          join_day: random.int(lastVisitDay + 3, HISTORY_LAST_DAY),
          join_minute: tradingMinute(),
          last_visit_day: lastVisitDay,
          last_visit_minute: tradingMinute(),
          stop_day: null,
        });
      } else {
        drafts.push({
          plan_type: plan,
          member_type: 'new',
          status: segment,
          segment,
          join_day: random.int(LAPSED.joinMin, LAPSED.joinMax),
          join_minute: tradingMinute(),
          last_visit_day: null,
          last_visit_minute: null,
          stop_day: random.int(LAPSED.stopMin, LAPSED.stopMax),
        });
      }
    }
  }
  for (; cursor < shuffled.length; cursor += 1) {
    drafts.push({
      plan_type: shuffled[cursor],
      member_type: 'new',
      status: 'active',
      segment: 'established',
      join_day: random.int(OUTSIDE_WINDOW_FIRST_DAY, HISTORY_LAST_DAY),
      join_minute: tradingMinute(),
      last_visit_day: null,
      last_visit_minute: null,
      stop_day: null,
    });
  }

  const insideCount = /** @type {Record<string, number>} */ (SEED_OPEN_SESSIONS)[gym.slug];
  const insideCandidates = random.shuffle(
    drafts
      .map((draft, index) => ({ draft, index }))
      .filter(
        ({ draft }) =>
          draft.status === 'active' &&
          (draft.segment === 'established' ||
            draft.segment === 'renewal' ||
            (draft.segment === 'window_new' && draft.join_day >= 1)),
      ),
  );
  if (insideCandidates.length < insideCount) {
    throw new RangeError(`${gym.slug}: not enough healthy members for open sessions`);
  }
  const insideMinutes = new Map(
    insideCandidates
      .slice(0, insideCount)
      .map(({ index }) => [index, openSessionMinutesAgo(gym, clock.minuteOfDay, random)]),
  );

  return random.shuffle(drafts).map((draft) => {
    const seq = sequence.next;
    sequence.next += 1;
    const first = random.pick(FIRST_NAMES);
    const last = random.pick(LAST_NAMES);
    const insideMinutesAgo = insideMinutes.get(drafts.indexOf(draft)) ?? null;
    return {
      seq,
      gym_slug: gym.slug,
      name: `${first} ${last}`,
      email: `${first}.${last}${seq}@gmail.com`.toLowerCase(),
      phone: `${random.pick([9, 8, 7])}${String(random.int(0, 999_999_999)).padStart(9, '0')}`,
      ...draft,
      ...visitWindow(draft),
      inside_minutes_ago: insideMinutesAgo,
    };
  });
}

/**
 * Days with generated visits. Members visit from the day after joining; churn members stop the
 * day before their recorded final visit, which is inserted separately; lapsed members stop at
 * their stop day; everyone else visits up to today.
 *
 * @param {Pick<PlannedMember, 'segment' | 'join_day' | 'last_visit_day' | 'stop_day'>} draft
 * @returns {{ visit_start_day: number, visit_end_day: number }}
 */
function visitWindow(draft) {
  const start = Math.min(draft.join_day - 1, HISTORY_LAST_DAY);
  if (draft.segment === 'churn_high' || draft.segment === 'churn_critical') {
    return {
      visit_start_day: start,
      visit_end_day: /** @type {number} */ (draft.last_visit_day) + 1,
    };
  }
  if (draft.segment === 'inactive' || draft.segment === 'frozen') {
    return { visit_start_day: start, visit_end_day: /** @type {number} */ (draft.stop_day) };
  }
  return { visit_start_day: start, visit_end_day: 0 };
}

/**
 * Start of a seeded open session, in minutes before the reference time.
 *
 * Bandra West's sessions are always within the last 90 minutes to stage the capacity breach.
 * Other gyms place sessions in the current trading window when open; when closed, they sit in
 * the 90 minutes before the most recent closing time, so no session starts while a gym is shut.
 *
 * @param {import('@livepulse/contracts').GymDefinition} gym
 * @param {number} nowMinute
 * @param {import('./random.js').Random} random
 * @returns {number}
 */
function openSessionMinutesAgo(gym, nowMinute, random) {
  if (gym.slug === CAPACITY_BREACH_SCENARIO.gymSlug) {
    return random.int(1, OPEN_SESSION_MAX_MINUTES);
  }
  const openFor = minutesOpenToday(gym, nowMinute);
  if (isOpenAt(gym, nowMinute) && openFor >= 2) {
    return random.int(1, Math.min(OPEN_SESSION_MAX_MINUTES, openFor - 1));
  }
  const closes = parseClock(gym.closesAt);
  const sinceClose =
    nowMinute >= closes ? nowMinute - closes : nowMinute + MINUTES_PER_DAY - closes;
  return sinceClose + random.int(1, OPEN_SESSION_MAX_MINUTES);
}

/**
 * Inverse CDF of a gym's arrival-time distribution, sampled at evenly spaced quantiles. SQL
 * draws a uniform quantile index and looks up the minute, which reproduces the hourly traffic
 * multipliers without evaluating them per row.
 *
 * @param {import('@livepulse/contracts').GymDefinition} gym
 * @returns {number[]} Minute of day for each quantile, ascending.
 */
export function arrivalMinuteQuantiles(gym) {
  const cumulative = new Array(MINUTES_PER_DAY);
  let total = 0;
  for (let minute = 0; minute < MINUTES_PER_DAY; minute += 1) {
    total += trafficWeightAt(gym, minute);
    cumulative[minute] = total;
  }
  const quantiles = [];
  let minute = 0;
  for (let q = 0; q < MINUTE_QUANTILES; q += 1) {
    const threshold = ((q + 0.5) / MINUTE_QUANTILES) * total;
    while (cumulative[minute] < threshold) {
      minute += 1;
    }
    quantiles.push(minute);
  }
  return quantiles;
}
