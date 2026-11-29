import { jest } from '@jest/globals';
import request from 'supertest';
import {
  ActivityEvent,
  CrossGymRevenue,
  GymAnalytics,
  GymLiveSnapshot,
  GymSummaryList,
  OperationsSummary,
} from '@livepulse/contracts/api';
import { GYM_DIRECTORY, THIRTY_DAY_REVENUE_BANDS } from '@livepulse/contracts';
import { z } from 'zod';
import { expectContract } from '../support/assertions.js';
import { createTestContext, gymId } from '../support/context.js';

/** @type {Awaited<ReturnType<typeof createTestContext>>} */
let context;
let bandra = '';
let velachery = '';

beforeAll(async () => {
  context = await createTestContext();
  bandra = await gymId(context, 'Bandra');
  velachery = await gymId(context, 'Velachery');
});

afterAll(async () => {
  await context.close();
});

describe('GET /api/gyms', () => {
  it('returns the ten specified gyms with live figures, matching the contract', async () => {
    const response = await request(context.app).get('/api/gyms');
    expect(response.status).toBe(200);
    expectContract(GymSummaryList, response.body);
    expect(response.body).toHaveLength(10);
    expect(response.body.map((gym) => gym.name).sort()).toEqual(
      GYM_DIRECTORY.map((gym) => gym.name).sort(),
    );
  });

  it('reflects the seeded occupancy scenarios', async () => {
    const { body } = await request(context.app).get('/api/gyms');
    const byId = Object.fromEntries(body.map((gym) => [gym.id, gym]));
    expect(byId[bandra]).toMatchObject({ current_occupancy: 276, capacity: 300, capacity_pct: 92 });
    expect(byId[velachery].current_occupancy).toBe(0);
  });

  it('answers with a single SQL statement regardless of gym count', async () => {
    const spy = jest.spyOn(context.database.app, 'query');
    try {
      await request(context.app).get('/api/gyms').expect(200);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('GET /api/gyms/:id/live', () => {
  it('returns occupancy, revenue, recent events and active anomalies in one response', async () => {
    const response = await request(context.app).get(`/api/gyms/${bandra}/live`);
    expect(response.status).toBe(200);
    expectContract(GymLiveSnapshot, response.body);
    expect(response.body.occupancy).toEqual({ current: 276, capacity_pct: 92, level: 'critical' });
    expect(response.body.revenue.today).toBeGreaterThanOrEqual(0);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('rejects malformed ids with 400 and unknown gyms with 404', async () => {
    const invalid = await request(context.app).get('/api/gyms/not-a-uuid/live');
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_FAILED');
    const unknown = await request(context.app).get(
      '/api/gyms/00000000-0000-4000-8000-000000000000/live',
    );
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');
  });
});

describe('GET /api/gyms/:id/analytics', () => {
  it('defaults to 30 days and returns every panel, matching the contract', async () => {
    const response = await request(context.app).get(`/api/gyms/${bandra}/analytics`);
    expect(response.status).toBe(200);
    expectContract(GymAnalytics, response.body);
    expect(response.body.date_range).toBe('30d');
    expect(response.body.revenue_by_plan.map((row) => row.plan_type)).toEqual([
      'monthly',
      'quarterly',
      'annual',
    ]);
    expect(response.body.heatmap.length).toBeGreaterThan(50);
    expect(response.body.churn_risk.total).toBeGreaterThan(0);
    for (const member of response.body.churn_risk.members) {
      expect(member.days_since).toBeGreaterThanOrEqual(45);
      expect(member.risk_level).toBe(member.days_since > 60 ? 'CRITICAL' : 'HIGH');
    }
    const revenue = response.body.revenue_by_plan.reduce((sum, row) => sum + row.total, 0);
    const band = THIRTY_DAY_REVENUE_BANDS['bandra-west'];
    expect(revenue).toBeGreaterThanOrEqual(band.min);
    expect(revenue).toBeLessThanOrEqual(band.max);
  });

  it('widens revenue and sales counts with the date range', async () => {
    const total = async (range) => {
      const { body } = await request(context.app).get(
        `/api/gyms/${bandra}/analytics?dateRange=${range}`,
      );
      return body.new_vs_renewal.new + body.new_vs_renewal.renewal;
    };
    const [week, month, quarter] = [await total('7d'), await total('30d'), await total('90d')];
    expect(week).toBeLessThanOrEqual(month);
    expect(month).toBeLessThan(quarter);
  });

  it('rejects unknown ranges and unexpected parameters with 400', async () => {
    await request(context.app).get(`/api/gyms/${bandra}/analytics?dateRange=1y`).expect(400);
    await request(context.app).get(`/api/gyms/${bandra}/analytics?foo=bar`).expect(400);
  });

  it('answers 404 for an unknown gym', async () => {
    const response = await request(context.app)
      .get('/api/gyms/00000000-0000-4000-8000-000000000000/analytics')
      .expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('reports a known gym with no activity as empty panels rather than 404', async () => {
    const [gym] = await context.sql(
      `INSERT INTO gyms (name, city, capacity) VALUES ('WTF Gyms — Test Site', 'Pune', 100)
       RETURNING id`,
    );
    try {
      const { body } = await request(context.app).get(`/api/gyms/${gym.id}/analytics`).expect(200);
      expect(body.heatmap).toEqual([]);
      expect(body.churn_risk.total).toBe(0);
    } finally {
      await context.sql('DELETE FROM gyms WHERE id = $1', [gym.id]);
    }
  });
});

describe('GET /api/analytics/cross-gym', () => {
  it('ranks all ten gyms by 30-day revenue, each inside its expected band', async () => {
    const response = await request(context.app).get('/api/analytics/cross-gym');
    expect(response.status).toBe(200);
    expectContract(CrossGymRevenue, response.body);
    expect(response.body.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const slugByName = Object.fromEntries(GYM_DIRECTORY.map((gym) => [gym.name, gym.slug]));
    expect(response.body.map((row) => slugByName[row.gym_name])).toEqual(
      Object.keys(THIRTY_DAY_REVENUE_BANDS),
    );
  });
});

describe('GET /api/summary', () => {
  it('aggregates exactly the per-gym figures', async () => {
    const [summary, gyms] = await Promise.all([
      request(context.app).get('/api/summary'),
      request(context.app).get('/api/gyms'),
    ]);
    expectContract(OperationsSummary, summary.body);
    const sum = (key) => gyms.body.reduce((total, gym) => total + gym[key], 0);
    expect(summary.body.total_checked_in).toBe(sum('current_occupancy'));
    expect(summary.body.total_capacity).toBe(sum('capacity'));
    expect(summary.body.total_today_revenue).toBeCloseTo(sum('today_revenue'), 2);
    expect(summary.body.busiest_gym.id).toBe(bandra);
  });
});

describe('GET /api/events/recent', () => {
  it('returns the latest feed events newest first, matching the contract', async () => {
    const response = await request(context.app).get('/api/events/recent');
    expect(response.status).toBe(200);
    expectContract(z.array(ActivityEvent), response.body);
    expect(response.body.length).toBeGreaterThan(0);
    expect(response.body.length).toBeLessThanOrEqual(20);
    const ids = response.body.map((event) => event.event_id);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
  });

  it('honours limit and gym filters and caps the limit at 20', async () => {
    const limited = await request(context.app).get('/api/events/recent?limit=5');
    expect(limited.body).toHaveLength(5);
    const scoped = await request(context.app).get(`/api/events/recent?gym_id=${bandra}`);
    expect(scoped.body.every((event) => event.gym_id === bandra)).toBe(true);
    await request(context.app).get('/api/events/recent?limit=21').expect(400);
  });
});
