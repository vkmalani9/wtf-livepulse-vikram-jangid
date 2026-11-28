/**
 * Closed vocabularies shared by the database CHECK constraints, the API schemas and the UI.
 * Values mirror the specification exactly; changing one here requires a migration.
 */

export const GYM_STATUSES = Object.freeze(
  /** @type {const} */ (['active', 'inactive', 'maintenance']),
);

export const PLAN_TYPES = Object.freeze(/** @type {const} */ (['monthly', 'quarterly', 'annual']));

export const MEMBER_TYPES = Object.freeze(/** @type {const} */ (['new', 'renewal']));

export const PAYMENT_TYPES = MEMBER_TYPES;

export const MEMBER_STATUSES = Object.freeze(
  /** @type {const} */ (['active', 'inactive', 'frozen']),
);

export const ANOMALY_TYPES = Object.freeze(
  /** @type {const} */ (['zero_checkins', 'capacity_breach', 'revenue_drop']),
);

export const ANOMALY_SEVERITIES = Object.freeze(/** @type {const} */ (['warning', 'critical']));

/** Severity is a property of the anomaly type, not of an individual occurrence. */
export const ANOMALY_SEVERITY_BY_TYPE = Object.freeze({
  zero_checkins: 'warning',
  capacity_breach: 'critical',
  revenue_drop: 'warning',
});

/** Presentation status derived from the `resolved` and `dismissed` flags. */
export const ANOMALY_STATUSES = Object.freeze(
  /** @type {const} */ (['active', 'dismissed', 'resolved']),
);

/** Rows written to the `activity_events` outbox. */
export const ACTIVITY_EVENT_TYPES = Object.freeze(
  /** @type {const} */ ([
    'CHECKIN',
    'CHECKOUT',
    'PAYMENT',
    'ANOMALY_DETECTED',
    'ANOMALY_RESOLVED',
    'ANOMALY_DISMISSED',
  ]),
);

/** Activity types that appear in the operations feed. */
export const FEED_EVENT_TYPES = Object.freeze(
  /** @type {const} */ (['CHECKIN', 'CHECKOUT', 'PAYMENT']),
);

/** Provenance of check-in and payment rows; Reset removes only simulator rows. */
export const DATA_SOURCES = Object.freeze(/** @type {const} */ (['seed', 'simulator']));

export const SIMULATOR_SPEEDS = Object.freeze(/** @type {const} */ ([1, 5, 10]));

export const SIMULATOR_STATES = Object.freeze(/** @type {const} */ (['running', 'paused']));

export const ANALYTICS_DATE_RANGES = Object.freeze(/** @type {const} */ (['7d', '30d', '90d']));

/** Number of days covered by each analytics date range. */
export const DATE_RANGE_DAYS = Object.freeze({ '7d': 7, '30d': 30, '90d': 90 });

export const CHURN_RISK_LEVELS = Object.freeze(/** @type {const} */ (['HIGH', 'CRITICAL']));

export const OCCUPANCY_LEVELS = Object.freeze(
  /** @type {const} */ (['normal', 'elevated', 'critical']),
);

/** Optional extras for the anomaly list endpoint. */
export const ANOMALY_LIST_INCLUDES = Object.freeze(
  /** @type {const} */ (['resolved_24h', 'dismissed']),
);
