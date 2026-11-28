import { CHURN_RISK_RULE, OCCUPANCY_LEVEL_THRESHOLDS } from './thresholds.js';

/**
 * Occupancy as a percentage of capacity, rounded to one decimal.
 *
 * @param {number} occupancy
 * @param {number} capacity
 * @returns {number}
 */
export function capacityPct(occupancy, capacity) {
  if (!Number.isFinite(occupancy) || !Number.isFinite(capacity) || capacity <= 0) {
    return 0;
  }
  return Math.round((occupancy / capacity) * 1000) / 10;
}

/**
 * Colour band for an occupancy percentage.
 *
 * @param {number} pct
 * @returns {'normal' | 'elevated' | 'critical'}
 */
export function occupancyLevel(pct) {
  if (pct < OCCUPANCY_LEVEL_THRESHOLDS.elevatedFromPct) {
    return 'normal';
  }
  if (pct <= OCCUPANCY_LEVEL_THRESHOLDS.criticalAbovePct) {
    return 'elevated';
  }
  return 'critical';
}

/**
 * Churn tier for days since an active member's last check-in.
 *
 * @param {number} daysSinceLastCheckin
 * @returns {'HIGH' | 'CRITICAL' | null} `null` when the member is not at risk.
 */
export function churnRiskLevel(daysSinceLastCheckin) {
  if (daysSinceLastCheckin < CHURN_RISK_RULE.highFromDays) {
    return null;
  }
  return daysSinceLastCheckin > CHURN_RISK_RULE.criticalAboveDays ? 'CRITICAL' : 'HIGH';
}
