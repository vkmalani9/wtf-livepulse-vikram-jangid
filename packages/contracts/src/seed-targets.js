/**
 * Calibrated seed targets. Derivation and proofs: docs/data/seed-calibration.md.
 * The seed engine generates data to these numbers and scripts/validate-seed asserts them.
 */

/**
 * Payments per plan that fall inside the trailing 30 days, chosen so each gym lands at the
 * midpoint of its expected revenue band (Data Specification §5.3).
 *
 * @type {Readonly<Record<string, Readonly<{ monthly: number, quarterly: number, annual: number }>>>}
 */
export const THIRTY_DAY_PAYMENT_COUNTS = Object.freeze({
  'lajpat-nagar': Object.freeze({ monthly: 78, quarterly: 25, annual: 9 }),
  'connaught-place': Object.freeze({ monthly: 42, quarterly: 29, annual: 8 }),
  'bandra-west': Object.freeze({ monthly: 108, quarterly: 39, annual: 11 }),
  powai: Object.freeze({ monthly: 113, quarterly: 31, annual: 8 }),
  indiranagar: Object.freeze({ monthly: 59, quarterly: 29, annual: 8 }),
  koramangala: Object.freeze({ monthly: 35, quarterly: 26, annual: 7 }),
  'banjara-hills': Object.freeze({ monthly: 37, quarterly: 18, annual: 6 }),
  'sector-18-noida': Object.freeze({ monthly: 40, quarterly: 13, annual: 4 }),
  'salt-lake': Object.freeze({ monthly: 32, quarterly: 12, annual: 2 }),
  velachery: Object.freeze({ monthly: 27, quarterly: 10, annual: 2 }),
});

/** Expected 30-day revenue band per gym, in rupees (Data Specification §5.3). */
export const THIRTY_DAY_REVENUE_BANDS = Object.freeze({
  'bandra-west': Object.freeze({ min: 350_000, max: 550_000 }),
  powai: Object.freeze({ min: 300_000, max: 480_000 }),
  'lajpat-nagar': Object.freeze({ min: 250_000, max: 400_000 }),
  indiranagar: Object.freeze({ min: 220_000, max: 380_000 }),
  'connaught-place': Object.freeze({ min: 200_000, max: 350_000 }),
  koramangala: Object.freeze({ min: 180_000, max: 300_000 }),
  'banjara-hills': Object.freeze({ min: 150_000, max: 250_000 }),
  'sector-18-noida': Object.freeze({ min: 120_000, max: 200_000 }),
  'salt-lake': Object.freeze({ min: 90_000, max: 150_000 }),
  velachery: Object.freeze({ min: 80_000, max: 130_000 }),
});

/**
 * Open sessions present when the seed completes. Bandra West exceeds 90 % of capacity to stage
 * the capacity-breach scenario; Velachery has none to stage the zero-check-in scenario. The
 * total stays inside the 100–350 validation band.
 */
export const SEED_OPEN_SESSIONS = Object.freeze({
  'bandra-west': 276,
  powai: 12,
  'lajpat-nagar': 10,
  indiranagar: 9,
  'connaught-place': 8,
  koramangala: 8,
  'banjara-hills': 7,
  'sector-18-noida': 6,
  'salt-lake': 5,
  velachery: 0,
});

export const SEED_VOLUMES = Object.freeze({
  historyDays: 90,
  totalCheckins: 265_000,
  renewalMembers: 1_000,
  /** Renewal second payments would fall in the future for annual plans, so none are seeded. */
  renewalPlanTypes: Object.freeze(['monthly', 'quarterly']),
  churnHighMembers: 170,
  churnCriticalMembers: 95,
  activityBackfillEvents: 50,
});

/** Revenue-drop scenario for Salt Lake (Data Specification §6.3). */
export const REVENUE_DROP_SCENARIO = Object.freeze({
  gymSlug: 'salt-lake',
  lastWeekPayments: Object.freeze({ monthly: 6, quarterly: 2 }),
  todayPayments: Object.freeze({ monthly: 1 }),
});

/** Zero-check-in scenario for Velachery (Data Specification §6.1). */
export const ZERO_CHECKIN_SCENARIO = Object.freeze({
  gymSlug: 'velachery',
  minimumSilenceMinutes: 130,
});

/** Capacity-breach scenario for Bandra West (Data Specification §6.2). */
export const CAPACITY_BREACH_SCENARIO = Object.freeze({
  gymSlug: 'bandra-west',
  openSessionsWithinMinutes: 90,
});

/** Post-seed acceptance bands (Data Specification §8), inclusive. */
export const VALIDATION_BANDS = Object.freeze({
  gyms: Object.freeze({ min: 10, max: 10 }),
  members: Object.freeze({ min: 5_000, max: 5_000 }),
  activeMembers: Object.freeze({ min: 4_100, max: 4_400 }),
  checkins: Object.freeze({ min: 250_000, max: 300_000 }),
  openCheckins: Object.freeze({ min: 100, max: 350 }),
  payments: Object.freeze({ min: 5_000, max: 6_000 }),
  churnRiskMembers: Object.freeze({ min: 230, max: Number.POSITIVE_INFINITY }),
  bandraOpenCheckins: Object.freeze({ min: 270, max: 300 }),
  velacheryOpenCheckins: Object.freeze({ min: 0, max: 0 }),
  bandraThirtyDayRevenue: Object.freeze({ min: 350_000, max: 550_000 }),
});
