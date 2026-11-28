/** Membership prices in rupees. Revenue validation bands are derived from these exact values. */
export const PLAN_PRICES_INR = Object.freeze({
  monthly: 1499,
  quarterly: 3999,
  annual: 11999,
});

/** Plan length used for `plan_expires_at` and renewal timing. */
export const PLAN_DURATION_DAYS = Object.freeze({
  monthly: 30,
  quarterly: 90,
  annual: 365,
});
