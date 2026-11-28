/**
 * View model consumed by the live dashboard. Containers build it from the stores; the
 * presentational components never read stores or the network directly.
 *
 * @typedef {'normal' | 'elevated' | 'critical'} OccupancyLevel
 *
 * @typedef {object} DashboardSummary
 * @property {number} totalCheckedIn Members inside across all gyms.
 * @property {number} totalCapacity Combined capacity across all gyms.
 * @property {number} todayRevenue Revenue collected today across all gyms, in rupees.
 * @property {number} todayPayments Payments recorded today across all gyms.
 * @property {{ critical: number, warning: number }} activeAnomalies
 * @property {{ id: string, name: string, pct: number } | null} busiestGym
 *
 * @typedef {object} SelectedGym
 * @property {string} id
 * @property {string} name
 * @property {string} city
 * @property {number} capacity
 * @property {string} opensAt
 * @property {string} closesAt
 * @property {boolean} openNow
 * @property {number} occupancy
 * @property {number} pct
 * @property {number} revenueToday
 * @property {number} paymentsToday
 *
 * @typedef {object} FleetRow
 * @property {string} id
 * @property {string} name
 * @property {string} city
 * @property {number} occupancy
 * @property {number} capacity
 * @property {number} pct
 * @property {number} revenueToday
 * @property {number} activeAnomalies
 *
 * @typedef {object} FeedItem
 * @property {number} id
 * @property {'CHECKIN' | 'CHECKOUT' | 'PAYMENT'} type
 * @property {string} memberName
 * @property {string} gymName
 * @property {number | null} amount
 * @property {string | null} planType
 * @property {string} occurredAt
 *
 * @typedef {object} GymAlert
 * @property {string} id
 * @property {'zero_checkins' | 'capacity_breach' | 'revenue_drop'} type
 * @property {'warning' | 'critical'} severity
 * @property {string} message
 * @property {string} detectedAt
 *
 * @typedef {object} DashboardModel
 * @property {DashboardSummary} summary
 * @property {SelectedGym} gym
 * @property {FleetRow[]} fleet
 * @property {FeedItem[]} feed
 * @property {GymAlert[]} gymAlerts
 */

/** Short display name without the brand prefix, e.g. "Bandra West". */
export function shortGymName(name) {
  return name.replace(/^WTF Gyms\s*—\s*/, '');
}

export const ANOMALY_TYPE_LABELS = Object.freeze({
  zero_checkins: 'Zero check-ins',
  capacity_breach: 'Capacity breach',
  revenue_drop: 'Revenue drop',
});
