import { MINUTES_PER_DAY, parseClock } from './time.js';

/**
 * Hourly traffic multipliers (Data Specification §4.1). Windows are half-open
 * `[from, to)` in local minutes; 22:31 closes the late-evening block so 22:30 is included.
 */
export const HOURLY_TRAFFIC_BLOCKS = Object.freeze(
  [
    { label: 'Dead night', from: '00:00', to: '05:30', multiplier: 0 },
    { label: 'Early morning', from: '05:30', to: '07:00', multiplier: 0.6 },
    { label: 'Morning rush', from: '07:00', to: '10:00', multiplier: 1.0 },
    { label: 'Mid morning', from: '10:00', to: '12:00', multiplier: 0.4 },
    { label: 'Lunch', from: '12:00', to: '14:00', multiplier: 0.3 },
    { label: 'Afternoon', from: '14:00', to: '17:00', multiplier: 0.2 },
    { label: 'Evening rush', from: '17:00', to: '21:00', multiplier: 0.9 },
    { label: 'Late evening', from: '21:00', to: '22:31', multiplier: 0.35 },
    { label: 'After closing', from: '22:31', to: '24:00', multiplier: 0 },
  ].map((block) =>
    Object.freeze({
      ...block,
      fromMinute: parseClock(block.from),
      toMinute: block.to === '24:00' ? MINUTES_PER_DAY : parseClock(block.to),
    }),
  ),
);

/** Day-of-week multipliers keyed by PostgreSQL DOW (0 = Sunday), Data Specification §4.2. */
export const WEEKDAY_TRAFFIC_MULTIPLIERS = Object.freeze([0.45, 1.0, 0.95, 0.9, 0.95, 0.85, 0.7]);

const MEAN_WEEKDAY_MULTIPLIER =
  WEEKDAY_TRAFFIC_MULTIPLIERS.reduce((sum, value) => sum + value, 0) /
  WEEKDAY_TRAFFIC_MULTIPLIERS.length;

/**
 * @typedef {object} OperatingHours
 * @property {string} opensAt Local opening time, HH:MM.
 * @property {string} closesAt Local closing time, HH:MM.
 */

/**
 * Hourly multiplier for a local minute, before applying gym opening hours.
 *
 * @param {number} minuteOfDay
 * @returns {number}
 */
export function hourlyMultiplierAt(minuteOfDay) {
  const block = HOURLY_TRAFFIC_BLOCKS.find(
    (candidate) => minuteOfDay >= candidate.fromMinute && minuteOfDay < candidate.toMinute,
  );
  return block ? block.multiplier : 0;
}

/**
 * Whether a gym is trading at a local minute. Opening is inclusive, closing exclusive.
 *
 * @param {OperatingHours} hours
 * @param {number} minuteOfDay
 * @returns {boolean}
 */
export function isOpenAt(hours, minuteOfDay) {
  return minuteOfDay >= parseClock(hours.opensAt) && minuteOfDay < parseClock(hours.closesAt);
}

/**
 * Minutes the gym has been open so far today, or 0 when it has not opened yet.
 *
 * @param {OperatingHours} hours
 * @param {number} minuteOfDay
 * @returns {number}
 */
export function minutesOpenToday(hours, minuteOfDay) {
  const opens = parseClock(hours.opensAt);
  const closes = parseClock(hours.closesAt);
  return Math.max(0, Math.min(minuteOfDay, closes) - opens);
}

/**
 * Relative arrival intensity at a local minute: the hourly multiplier inside opening hours,
 * zero outside them.
 *
 * @param {OperatingHours} hours
 * @param {number} minuteOfDay
 * @returns {number}
 */
export function trafficWeightAt(hours, minuteOfDay) {
  return isOpenAt(hours, minuteOfDay) ? hourlyMultiplierAt(minuteOfDay) : 0;
}

/** @type {Map<string, number>} */
const dailyWeightCache = new Map();

/**
 * Sum of per-minute weights over a full trading day. Dividing a minute's weight by this value
 * gives the share of the day's arrivals that land in that minute.
 *
 * @param {OperatingHours} hours
 * @returns {number}
 */
export function dailyTrafficWeight(hours) {
  const key = `${hours.opensAt}-${hours.closesAt}`;
  const cached = dailyWeightCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  let total = 0;
  for (let minute = 0; minute < MINUTES_PER_DAY; minute += 1) {
    total += trafficWeightAt(hours, minute);
  }
  dailyWeightCache.set(key, total);
  return total;
}

/**
 * Expected arrivals for a gym over a short interval.
 *
 * @param {object} input
 * @param {OperatingHours} input.hours Gym opening hours.
 * @param {number} input.averageDailyCheckins Mean check-ins per day across a week.
 * @param {number} input.dayOfWeek PostgreSQL DOW, 0 = Sunday.
 * @param {number} input.minuteOfDay Local minute after midnight.
 * @param {number} input.intervalMinutes Length of the interval being simulated.
 * @param {number} [input.speed] Simulation speed multiplier.
 * @returns {number} Expected (fractional) arrivals in the interval.
 */
export function expectedArrivals({
  hours,
  averageDailyCheckins,
  dayOfWeek,
  minuteOfDay,
  intervalMinutes,
  speed = 1,
}) {
  const dailyWeight = dailyTrafficWeight(hours);
  if (dailyWeight === 0) {
    return 0;
  }
  const weekdayFactor = (WEEKDAY_TRAFFIC_MULTIPLIERS[dayOfWeek] ?? 0) / MEAN_WEEKDAY_MULTIPLIER;
  const minuteShare = trafficWeightAt(hours, minuteOfDay) / dailyWeight;
  return averageDailyCheckins * weekdayFactor * minuteShare * intervalMinutes * speed;
}
