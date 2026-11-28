import {
  ZERO_CHECKINS_RULE,
  isOpenAt,
  minutesOpenToday,
  toBusinessClock,
} from '@livepulse/contracts';
import { shortGymName } from '../text.js';

const MINUTE_MS = 60_000;

/**
 * Zero check-ins: an active gym that has been trading for at least two hours today and has
 * recorded no check-in in the last two hours. Requiring two hours of trading first prevents
 * every gym from alerting during its opening hours, when the previous check-in was last night.
 * It resolves as soon as the gym records a check-in after the alert was raised.
 *
 * @type {import('../types.js').AnomalyRule}
 */
export const zeroCheckins = {
  type: 'zero_checkins',
  severity: 'warning',

  detect(snapshot, { now, demoHours }) {
    if (snapshot.status !== 'active') {
      return null;
    }
    const { minuteOfDay } = toBusinessClock(now);
    const trading =
      demoHours === 'always' ||
      (isOpenAt(snapshot, minuteOfDay) &&
        minutesOpenToday(snapshot, minuteOfDay) >= ZERO_CHECKINS_RULE.minimumOpenMinutesToday);
    if (!trading) {
      return null;
    }
    const silentMinutes = snapshot.lastCheckinAt
      ? Math.floor((now.getTime() - snapshot.lastCheckinAt.getTime()) / MINUTE_MS)
      : Number.POSITIVE_INFINITY;
    if (silentMinutes < ZERO_CHECKINS_RULE.silenceMinutes) {
      return null;
    }
    const duration = Number.isFinite(silentMinutes)
      ? `${Math.floor(silentMinutes / 60)} h ${silentMinutes % 60} min`
      : 'any time on record';
    return `${shortGymName(snapshot.gymName)} has recorded no check-ins for ${duration} during trading hours`;
  },

  shouldResolve(snapshot, anomaly) {
    return snapshot.lastCheckinAt !== null && snapshot.lastCheckinAt > anomaly.detectedAt;
  },
};
