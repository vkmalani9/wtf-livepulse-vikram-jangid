/** All business-day calculations use Indian Standard Time, matching the database timezone. */
export const BUSINESS_TIME_ZONE = 'Asia/Kolkata';

const MINUTES_PER_DAY = 24 * 60;

const WEEKDAY_INDEX = Object.freeze({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 });

const clockFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: BUSINESS_TIME_ZONE,
  weekday: 'short',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * Converts `HH:MM` to minutes after local midnight.
 *
 * @param {string} clock
 * @returns {number}
 * @throws {RangeError} When the value is not a valid 24-hour clock time.
 */
export function parseClock(clock) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clock);
  if (!match) {
    throw new RangeError(`Invalid clock time: ${clock}`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Projects an instant onto the business clock.
 *
 * @param {Date} instant
 * @returns {{ isoDate: string, dayOfWeek: number, minuteOfDay: number }}
 *   `dayOfWeek` follows PostgreSQL `EXTRACT(DOW)`: 0 = Sunday … 6 = Saturday.
 */
export function toBusinessClock(instant) {
  /** @type {Record<string, string>} */
  const parts = {};
  for (const part of clockFormatter.formatToParts(instant)) {
    parts[part.type] = part.value;
  }
  const weekday = /** @type {keyof typeof WEEKDAY_INDEX} */ (parts.weekday);
  return {
    isoDate: `${parts.year}-${parts.month}-${parts.day}`,
    dayOfWeek: WEEKDAY_INDEX[weekday],
    minuteOfDay: (Number(parts.hour) * 60 + Number(parts.minute)) % MINUTES_PER_DAY,
  };
}

export { MINUTES_PER_DAY };
