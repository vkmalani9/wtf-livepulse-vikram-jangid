import {
  GYM_DIRECTORY,
  SEED_VOLUMES,
  SIMULATOR_SETTINGS,
  TOTAL_MEMBERS,
  expectedArrivals,
  isOpenAt,
  toBusinessClock,
} from '@livepulse/contracts';

/**
 * @typedef {object} SimulatedGym
 * @property {string} id
 * @property {string} name
 * @property {number} capacity
 * @property {string} opensAt
 * @property {string} closesAt
 * @property {number} occupancy Open sessions right now.
 *
 * @typedef {object} GymTickPlan
 * @property {string} gymId
 * @property {number} arrivals Members to check in this tick (already capped by free capacity).
 * @property {number} maxCheckouts Upper bound on departures this tick.
 * @property {boolean} payment Whether to record a renewal payment this tick.
 *
 * @typedef {object} TickPlan
 * @property {GymTickPlan[]} gyms
 * @property {boolean} offPeak True when no gym is trading and the activity floor is in effect.
 * @property {{ minSeconds: number, maxSeconds: number }} sessionAge
 *   Real-time age range after which a session becomes due to check out.
 */

/** Average check-ins per day for a gym, from its share of the calibrated seed volume. */
const averageDailyCheckins = new Map(
  GYM_DIRECTORY.map((gym) => [
    gym.name,
    (SEED_VOLUMES.totalCheckins / SEED_VOLUMES.historyDays) * (gym.members / TOTAL_MEMBERS),
  ]),
);
const fallbackDailyCheckins =
  SEED_VOLUMES.totalCheckins / SEED_VOLUMES.historyDays / GYM_DIRECTORY.length;

/**
 * Draws an integer whose expectation equals `expected`: the whole part plus one more with
 * probability equal to the fractional part.
 *
 * @param {number} expected
 * @param {() => number} random
 */
function drawCount(expected, random) {
  const whole = Math.floor(expected);
  return whole + (random() < expected - whole ? 1 : 0);
}

/**
 * Plans one simulator tick. Pure apart from the injected random source.
 *
 * Arrivals follow the shared traffic model (hourly × weekday × gym size) in compressed time:
 * one tick at 1× represents `simulatedMinutesPerTick` of gym activity, and `speed` multiplies
 * that. When no gym is trading the simulator keeps a small floor of activity everywhere, so a
 * running simulator always produces events. Arrivals never exceed free capacity.
 *
 * @param {object} input
 * @param {readonly SimulatedGym[]} input.gyms
 * @param {Date} input.now
 * @param {1 | 5 | 10} input.speed
 * @param {() => number} [input.random]
 * @returns {TickPlan}
 */
export function planTick({ gyms, now, speed, random = Math.random }) {
  const { dayOfWeek, minuteOfDay } = toBusinessClock(now);
  const anyOpen = gyms.some((gym) => isOpenAt(gym, minuteOfDay));
  const floor = SIMULATOR_SETTINGS.minimumArrivalsPerTick * speed;

  const plans = gyms.map((gym) => {
    const open = isOpenAt(gym, minuteOfDay);
    const modelled = expectedArrivals({
      hours: gym,
      averageDailyCheckins: averageDailyCheckins.get(gym.name) ?? fallbackDailyCheckins,
      dayOfWeek,
      minuteOfDay,
      intervalMinutes: SIMULATOR_SETTINGS.simulatedMinutesPerTick,
      speed,
    });
    const expected = open || !anyOpen ? Math.max(modelled, floor) : 0;
    const freeCapacity = Math.max(0, gym.capacity - gym.occupancy);
    return {
      gymId: gym.id,
      arrivals: Math.min(freeCapacity, drawCount(expected, random)),
      maxCheckouts: Math.max(
        SIMULATOR_SETTINGS.minCheckoutsPerTick,
        Math.ceil(gym.occupancy * SIMULATOR_SETTINGS.maxCheckoutShare * speed),
      ),
      payment: random() < SIMULATOR_SETTINGS.paymentProbabilityPerTick * speed,
    };
  });

  // Session lengths are 45–90 simulated minutes; converted to real seconds at this speed.
  const realSecondsPerSimulatedMinute =
    SIMULATOR_SETTINGS.tickIntervalMs / 1000 / SIMULATOR_SETTINGS.simulatedMinutesPerTick / speed;
  return {
    gyms: plans,
    offPeak: !anyOpen,
    sessionAge: {
      minSeconds: SIMULATOR_SETTINGS.sessionMinMinutes * realSecondsPerSimulatedMinute,
      maxSeconds: SIMULATOR_SETTINGS.sessionMaxMinutes * realSecondsPerSimulatedMinute,
    },
  };
}
