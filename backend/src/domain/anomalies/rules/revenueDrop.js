import { REVENUE_DROP_RULE, formatINR } from '@livepulse/contracts';
import { shortGymName } from '../text.js';

const WEEKDAY = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long' });

/**
 * Revenue drop: today's revenue at or below 70 % of the same weekday last week. It resolves
 * once today recovers to at least 80 % of that baseline. A week with no revenue on that day is
 * no baseline at all, so it can neither raise nor hold the alert.
 *
 * @type {import('../types.js').AnomalyRule}
 */
export const revenueDrop = {
  type: 'revenue_drop',
  severity: 'warning',

  detect(snapshot, { now }) {
    const baseline = snapshot.revenueLastWeek;
    if (
      baseline <= 0 ||
      snapshot.revenueToday > baseline * REVENUE_DROP_RULE.triggerAtOrBelowRatio
    ) {
      return null;
    }
    const dropPct = Math.round((1 - snapshot.revenueToday / baseline) * 100);
    return `${shortGymName(snapshot.gymName)} revenue today ${formatINR(snapshot.revenueToday)} is ${dropPct}% below last ${WEEKDAY.format(now)} (${formatINR(baseline)})`;
  },

  shouldResolve(snapshot) {
    const baseline = snapshot.revenueLastWeek;
    return (
      baseline <= 0 || snapshot.revenueToday >= baseline * REVENUE_DROP_RULE.resolveAtOrAboveRatio
    );
  },
};
