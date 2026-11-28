import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_VALUE,
  capacityPct,
  churnRiskLevel,
  formatCount,
  formatINR,
  formatISTDate,
  formatISTTime,
  formatLakh,
  formatPct,
  occupancyLevel,
  parseClock,
  toBusinessClock,
} from '../src/index.js';

test('capacity percentage rounds to one decimal and guards bad input', () => {
  assert.equal(capacityPct(276, 300), 92);
  assert.equal(capacityPct(47, 76), 61.8);
  assert.equal(capacityPct(5, 0), 0);
  assert.equal(capacityPct(Number.NaN, 100), 0);
});

test('occupancy level boundaries: <60 normal, 60–85 elevated, >85 critical', () => {
  assert.equal(occupancyLevel(59.9), 'normal');
  assert.equal(occupancyLevel(60), 'elevated');
  assert.equal(occupancyLevel(85), 'elevated');
  assert.equal(occupancyLevel(85.1), 'critical');
});

test('churn tiers: HIGH from 45 to 60 days, CRITICAL beyond 60', () => {
  assert.equal(churnRiskLevel(44), null);
  assert.equal(churnRiskLevel(45), 'HIGH');
  assert.equal(churnRiskLevel(60), 'HIGH');
  assert.equal(churnRiskLevel(61), 'CRITICAL');
});

test('rupee formatting uses Indian digit grouping and never renders NaN', () => {
  assert.equal(formatINR(350000), '₹3,50,000');
  assert.equal(formatINR(1499.5, { fractionDigits: 2 }), '₹1,499.50');
  assert.equal(formatINR(undefined), EMPTY_VALUE);
  assert.equal(formatINR(Number.NaN), EMPTY_VALUE);
  assert.equal(formatLakh(449842), '₹4.50 L');
  assert.equal(formatCount(265000), '2,65,000');
  assert.equal(formatPct(92), '92.0%');
  assert.equal(formatPct(null), EMPTY_VALUE);
});

test('IST formatting and business clock projection', () => {
  const instant = new Date('2026-11-28T00:00:00Z');
  assert.equal(formatISTTime(instant), '05:30:00');
  assert.equal(formatISTDate('2026-11-28T00:00:00Z'), '28 Nov 2026');
  assert.equal(formatISTTime('not a date'), EMPTY_VALUE);
  assert.deepEqual(toBusinessClock(instant), {
    isoDate: '2026-11-28',
    dayOfWeek: 6,
    minuteOfDay: 330,
  });
});

test('clock parsing rejects malformed values', () => {
  assert.equal(parseClock('21:30'), 1290);
  assert.throws(() => parseClock('24:00'), RangeError);
  assert.throws(() => parseClock('7:00'), RangeError);
});
