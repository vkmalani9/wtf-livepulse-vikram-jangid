import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MINUTES_PER_DAY,
  WEEKDAY_TRAFFIC_MULTIPLIERS,
  dailyTrafficWeight,
  expectedArrivals,
  gymBySlug,
  hourlyMultiplierAt,
  isOpenAt,
  minutesOpenToday,
  parseClock,
  trafficWeightAt,
} from '../src/index.js';

const bandra = gymBySlug('bandra-west');
const velachery = gymBySlug('velachery');

test('hourly multipliers follow the specified blocks', () => {
  assert.equal(hourlyMultiplierAt(parseClock('03:00')), 0);
  assert.equal(hourlyMultiplierAt(parseClock('05:29')), 0);
  assert.equal(hourlyMultiplierAt(parseClock('05:30')), 0.6);
  assert.equal(hourlyMultiplierAt(parseClock('08:15')), 1.0);
  assert.equal(hourlyMultiplierAt(parseClock('15:00')), 0.2);
  assert.equal(hourlyMultiplierAt(parseClock('18:30')), 0.9);
  assert.equal(hourlyMultiplierAt(parseClock('22:30')), 0.35);
  assert.equal(hourlyMultiplierAt(parseClock('22:31')), 0);
});

test('traffic is zero outside each gym opening hours', () => {
  assert.equal(isOpenAt(velachery, parseClock('05:45')), false);
  assert.equal(trafficWeightAt(velachery, parseClock('05:45')), 0);
  assert.equal(trafficWeightAt(velachery, parseClock('21:00')), 0);
  assert.ok(trafficWeightAt(bandra, parseClock('05:45')) > 0);
});

test('morning rush is the peak, evening rush second, afternoon the quietest open block', () => {
  const at = (clock) => trafficWeightAt(bandra, parseClock(clock));
  assert.ok(at('08:00') > at('18:00'));
  assert.ok(at('18:00') > at('11:00'));
  assert.ok(at('11:00') > at('15:00'));
  assert.ok(at('15:00') > 0);
});

test('weekday multipliers make Monday busiest and Sunday quietest', () => {
  const max = Math.max(...WEEKDAY_TRAFFIC_MULTIPLIERS);
  const min = Math.min(...WEEKDAY_TRAFFIC_MULTIPLIERS);
  assert.equal(WEEKDAY_TRAFFIC_MULTIPLIERS[1], max);
  assert.equal(WEEKDAY_TRAFFIC_MULTIPLIERS[0], min);
});

test('expected arrivals integrate to the weekday-adjusted daily volume', () => {
  const averageDailyCheckins = 442;
  for (const dayOfWeek of [0, 1, 6]) {
    let total = 0;
    for (let minute = 0; minute < MINUTES_PER_DAY; minute += 1) {
      total += expectedArrivals({
        hours: bandra,
        averageDailyCheckins,
        dayOfWeek,
        minuteOfDay: minute,
        intervalMinutes: 1,
      });
    }
    const mean = WEEKDAY_TRAFFIC_MULTIPLIERS.reduce((a, b) => a + b, 0) / 7;
    const expected = (averageDailyCheckins * WEEKDAY_TRAFFIC_MULTIPLIERS[dayOfWeek]) / mean;
    assert.ok(Math.abs(total - expected) < 1e-6, `dow ${dayOfWeek}: ${total} vs ${expected}`);
  }
});

test('speed scales expected arrivals linearly', () => {
  const base = {
    hours: bandra,
    averageDailyCheckins: 400,
    dayOfWeek: 1,
    minuteOfDay: parseClock('08:00'),
    intervalMinutes: 2 / 60,
  };
  assert.ok(
    Math.abs(expectedArrivals({ ...base, speed: 10 }) - 10 * expectedArrivals(base)) < 1e-12,
  );
});

test('daily weight and open minutes reflect gym hours', () => {
  assert.ok(dailyTrafficWeight(bandra) > dailyTrafficWeight(velachery));
  assert.equal(minutesOpenToday(velachery, parseClock('05:00')), 0);
  assert.equal(minutesOpenToday(velachery, parseClock('08:00')), 120);
  assert.equal(minutesOpenToday(velachery, parseClock('23:00')), 15 * 60);
});
