/**
 * Shared shapes for the anomaly rule engine.
 *
 * @typedef {object} GymSnapshot Point-in-time state of one gym, loaded in a single query.
 * @property {string} gymId
 * @property {string} gymName
 * @property {'active' | 'inactive' | 'maintenance'} status
 * @property {number} capacity
 * @property {string} opensAt Local opening time, HH:MM.
 * @property {string} closesAt Local closing time, HH:MM.
 * @property {number} occupancy Open sessions right now.
 * @property {Date | null} lastCheckinAt Most recent check-in at this gym.
 * @property {number} revenueToday Rupees collected today (IST).
 * @property {number} revenueLastWeek Rupees collected on the same weekday one week earlier.
 *
 * @typedef {object} OpenAnomaly An unresolved anomaly, dismissed or not.
 * @property {string} id
 * @property {string} gymId
 * @property {'zero_checkins' | 'capacity_breach' | 'revenue_drop'} type
 * @property {Date} detectedAt
 * @property {boolean} dismissed
 *
 * @typedef {object} RuleContext
 * @property {Date} now Reference time from the database clock.
 * @property {'off' | 'always'} demoHours `always` evaluates opening-hour conditions as open.
 *
 * @typedef {object} AnomalyRule
 * @property {'zero_checkins' | 'capacity_breach' | 'revenue_drop'} type
 * @property {'warning' | 'critical'} severity
 * @property {(snapshot: GymSnapshot, context: RuleContext) => string | null} detect
 *   Returns the alert message when the condition holds, otherwise null.
 * @property {(snapshot: GymSnapshot, anomaly: OpenAnomaly, context: RuleContext) => boolean} shouldResolve
 *
 * @typedef {object} AnomalyToCreate
 * @property {string} gymId
 * @property {AnomalyRule['type']} type
 * @property {AnomalyRule['severity']} severity
 * @property {string} message
 *
 * @typedef {object} Evaluation
 * @property {AnomalyToCreate[]} toCreate
 * @property {OpenAnomaly[]} toResolve
 */

export {};
