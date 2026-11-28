/**
 * Business thresholds. Fire and resolve values differ deliberately: the gap (hysteresis band)
 * stops an anomaly from flapping when a metric hovers around a single threshold.
 */

/** Occupancy colour bands: below 60 % normal, 60–85 % inclusive elevated, above 85 % critical. */
export const OCCUPANCY_LEVEL_THRESHOLDS = Object.freeze({
  elevatedFromPct: 60,
  criticalAbovePct: 85,
});

/** Capacity breach fires above 90 % of capacity and resolves once occupancy is below 85 %. */
export const CAPACITY_BREACH_RULE = Object.freeze({
  triggerAbovePct: 90,
  resolveBelowPct: 85,
});

/**
 * Revenue drop compares today with the same weekday one week earlier. It fires when today is
 * 30 % or more below that baseline and resolves once today is within 20 % of it.
 */
export const REVENUE_DROP_RULE = Object.freeze({
  triggerAtOrBelowRatio: 0.7,
  resolveAtOrAboveRatio: 0.8,
  comparisonOffsetDays: 7,
});

/**
 * Zero check-ins fires after two silent hours, but only once the gym has itself been open for
 * two hours today; otherwise every gym would alert during its first two hours of trading.
 */
export const ZERO_CHECKINS_RULE = Object.freeze({
  silenceMinutes: 120,
  minimumOpenMinutesToday: 120,
});

/** Churn tiers for active members by days since their last check-in. */
export const CHURN_RISK_RULE = Object.freeze({
  highFromDays: 45,
  criticalAboveDays: 60,
  panelLimit: 200,
});

export const ANOMALY_LIFECYCLE = Object.freeze({
  detectionIntervalMs: 30_000,
  resolvedVisibilityHours: 24,
  archiveIntervalMs: 60 * 60 * 1000,
});

export const SIMULATOR_SETTINGS = Object.freeze({
  tickIntervalMs: 2_000,
  /**
   * Simulated gym minutes represented by one tick at 1×. Real gym traffic is roughly one arrival
   * per gym every few minutes, so the simulator compresses time to make every tick eventful
   * while keeping the hourly and weekday shape of the traffic model.
   */
  simulatedMinutesPerTick: 1,
  sessionMinMinutes: 45,
  sessionMaxMinutes: 90,
  /** Lower bound on expected arrivals per open gym per tick so a running simulator is never silent. */
  minimumArrivalsPerTick: 0.15,
  /** Share of a gym's open sessions that may check out in one tick, which smooths departures. */
  maxCheckoutShare: 0.05,
  /** Minimum departures allowed per gym per tick once sessions are due. */
  minCheckoutsPerTick: 1,
  /** Probability per gym per tick (at 1×) that a renewal payment is recorded. */
  paymentProbabilityPerTick: 0.02,
  /** Members absent longer than this are left out of simulated arrivals, keeping churn intact. */
  churnExclusionDays: 40,
  maxConsecutiveFailures: 5,
});

export const ACTIVITY_FEED = Object.freeze({
  maxItems: 20,
  retentionHours: 48,
  pruneIntervalMs: 60 * 60 * 1000,
});

export const MATERIALIZED_VIEW_REFRESH_INTERVAL_MS = 15 * 60 * 1000;
