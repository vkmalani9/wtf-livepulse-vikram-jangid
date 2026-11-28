import { BUSINESS_TIME_ZONE } from './time.js';

/** Placeholder rendered for missing or non-numeric values so the UI never shows `NaN`. */
export const EMPTY_VALUE = '—';

const inrFormatters = new Map();

/**
 * @param {number} fractionDigits
 * @returns {Intl.NumberFormat}
 */
function inrFormatter(fractionDigits) {
  let formatter = inrFormatters.get(fractionDigits);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    });
    inrFormatters.set(fractionDigits, formatter);
  }
  return formatter;
}

/**
 * Formats rupees with Indian digit grouping, e.g. `₹3,50,000`.
 *
 * @param {number | null | undefined} amount
 * @param {{ fractionDigits?: number }} [options]
 * @returns {string}
 */
export function formatINR(amount, { fractionDigits = 0 } = {}) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    return EMPTY_VALUE;
  }
  return inrFormatter(fractionDigits).format(amount);
}

/**
 * Formats rupees in lakhs for compact chart labels, e.g. `₹4.50 L`.
 *
 * @param {number | null | undefined} amount
 * @returns {string}
 */
export function formatLakh(amount) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    return EMPTY_VALUE;
  }
  return `₹${(amount / 100_000).toFixed(2)} L`;
}

/**
 * Formats an integer with Indian digit grouping.
 *
 * @param {number | null | undefined} value
 * @returns {string}
 */
export function formatCount(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return EMPTY_VALUE;
  }
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value);
}

const timeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: BUSINESS_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: BUSINESS_TIME_ZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

/**
 * @param {string | Date | null | undefined} value
 * @returns {Date | null}
 */
function toDate(value) {
  if (value === null || value === undefined) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Local IST clock time, e.g. `07:45:12`.
 *
 * @param {string | Date | null | undefined} value
 * @returns {string}
 */
export function formatISTTime(value) {
  const date = toDate(value);
  return date ? timeFormatter.format(date) : EMPTY_VALUE;
}

/**
 * Local IST calendar date, e.g. `28 Nov 2026`.
 *
 * @param {string | Date | null | undefined} value
 * @returns {string}
 */
export function formatISTDate(value) {
  const date = toDate(value);
  return date ? dateFormatter.format(date) : EMPTY_VALUE;
}

/**
 * Percentage with one decimal, e.g. `92.0%`.
 *
 * @param {number | null | undefined} value
 * @returns {string}
 */
export function formatPct(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return EMPTY_VALUE;
  }
  return `${value.toFixed(1)}%`;
}
