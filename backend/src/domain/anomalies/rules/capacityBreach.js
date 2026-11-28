import { CAPACITY_BREACH_RULE, capacityPct, formatPct } from '@livepulse/contracts';
import { shortGymName } from '../text.js';

/**
 * Capacity breach: occupancy above 90 % of capacity. It resolves only once occupancy falls
 * below 85 %, so a gym hovering around the threshold raises one alert rather than many.
 *
 * @type {import('../types.js').AnomalyRule}
 */
export const capacityBreach = {
  type: 'capacity_breach',
  severity: 'critical',

  detect(snapshot) {
    const pct = capacityPct(snapshot.occupancy, snapshot.capacity);
    if (pct <= CAPACITY_BREACH_RULE.triggerAbovePct) {
      return null;
    }
    return `${shortGymName(snapshot.gymName)} at ${formatPct(pct)} capacity (${snapshot.occupancy} / ${snapshot.capacity})`;
  },

  shouldResolve(snapshot) {
    return (
      capacityPct(snapshot.occupancy, snapshot.capacity) < CAPACITY_BREACH_RULE.resolveBelowPct
    );
  },
};
