import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GYM_DIRECTORY,
  PLAN_PRICES_INR,
  SEED_OPEN_SESSIONS,
  SEED_VOLUMES,
  THIRTY_DAY_PAYMENT_COUNTS,
  THIRTY_DAY_REVENUE_BANDS,
  TOTAL_MEMBERS,
  VALIDATION_BANDS,
  gymBySlug,
} from '../src/index.js';

const within = (value, band) => value >= band.min && value <= band.max;

test('directory holds the ten specified gyms with consistent plan mixes', () => {
  assert.equal(GYM_DIRECTORY.length, 10);
  assert.equal(TOTAL_MEMBERS, 5000);
  for (const gym of GYM_DIRECTORY) {
    const { monthly, quarterly, annual } = gym.planMix;
    assert.equal(monthly + quarterly + annual, gym.members, gym.slug);
    assert.match(gym.name, /^WTF Gyms — /);
  }
  assert.equal(gymBySlug('bandra-west').capacity, 300);
  assert.throws(() => gymBySlug('unknown'), RangeError);
});

test('active member total lands inside the V3 band', () => {
  const active = GYM_DIRECTORY.reduce(
    (sum, gym) => sum + Math.round((gym.members * gym.activePct) / 100),
    0,
  );
  assert.equal(active, 4298);
  assert.ok(within(active, VALIDATION_BANDS.activeMembers));
});

test('30-day payment targets fall inside every revenue band and keep the expected ranking', () => {
  const revenueBySlug = Object.fromEntries(
    Object.entries(THIRTY_DAY_PAYMENT_COUNTS).map(([slug, counts]) => [
      slug,
      counts.monthly * PLAN_PRICES_INR.monthly +
        counts.quarterly * PLAN_PRICES_INR.quarterly +
        counts.annual * PLAN_PRICES_INR.annual,
    ]),
  );
  for (const [slug, revenue] of Object.entries(revenueBySlug)) {
    assert.ok(within(revenue, THIRTY_DAY_REVENUE_BANDS[slug]), `${slug}: ${revenue}`);
  }
  const ranked = Object.entries(revenueBySlug)
    .sort(([, a], [, b]) => b - a)
    .map(([slug]) => slug);
  assert.deepEqual(ranked, Object.keys(THIRTY_DAY_REVENUE_BANDS));
});

test('seed open sessions satisfy V5, V8 and V9 and stage the capacity breach', () => {
  const total = Object.values(SEED_OPEN_SESSIONS).reduce((sum, value) => sum + value, 0);
  assert.ok(within(total, VALIDATION_BANDS.openCheckins), `total ${total}`);
  assert.ok(within(SEED_OPEN_SESSIONS['bandra-west'], VALIDATION_BANDS.bandraOpenCheckins));
  assert.equal(SEED_OPEN_SESSIONS.velachery, 0);
  assert.ok(SEED_OPEN_SESSIONS['bandra-west'] / gymBySlug('bandra-west').capacity > 0.9);
  for (const gym of GYM_DIRECTORY) {
    assert.ok(SEED_OPEN_SESSIONS[gym.slug] <= gym.capacity, gym.slug);
  }
});

test('seed volumes respect the payment, check-in and churn bands', () => {
  assert.ok(within(TOTAL_MEMBERS + SEED_VOLUMES.renewalMembers, VALIDATION_BANDS.payments));
  assert.ok(within(SEED_VOLUMES.totalCheckins, VALIDATION_BANDS.checkins));
  assert.ok(SEED_VOLUMES.churnHighMembers >= 150);
  assert.ok(SEED_VOLUMES.churnCriticalMembers >= 80);
  assert.ok(
    SEED_VOLUMES.churnHighMembers + SEED_VOLUMES.churnCriticalMembers >=
      VALIDATION_BANDS.churnRiskMembers.min,
  );
  assert.ok(!SEED_VOLUMES.renewalPlanTypes.includes('annual'));
});
