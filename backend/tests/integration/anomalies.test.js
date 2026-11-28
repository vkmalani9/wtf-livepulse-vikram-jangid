import request from 'supertest';
import { AnomalyList } from '@livepulse/contracts/api';
import { expectContract } from '../support/assertions.js';
import { createTestContext, gymId } from '../support/context.js';

/** @type {Awaited<ReturnType<typeof createTestContext>>} */
let context;
let bandra = '';
let saltLake = '';

const detect = () => context.container.services.anomalyService.runDetectionCycle();
const list = (query = '') => request(context.app).get(`/api/anomalies${query}`);

beforeAll(async () => {
  context = await createTestContext();
  await context.restoreBaseline();
  bandra = await gymId(context, 'Bandra');
  saltLake = await gymId(context, 'Salt Lake');
});

afterAll(async () => {
  await context.restoreBaseline();
  await context.close();
});

describe('anomaly detection and the anomaly log', () => {
  it('returns an empty list when no anomalies exist', async () => {
    const response = await list();
    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it('detects the seeded capacity breach and revenue drop, and nothing else of those types', async () => {
    const outcome = await detect();
    expect(outcome.created).toBeGreaterThanOrEqual(2);
    const { body } = await list();
    expectContract(AnomalyList, body);
    const keyed = body.map((item) => `${item.gym_id}:${item.type}`);
    expect(keyed).toContain(`${bandra}:capacity_breach`);
    expect(keyed).toContain(`${saltLake}:revenue_drop`);
    expect(body.filter((item) => item.type === 'capacity_breach')).toHaveLength(1);
    expect(body.filter((item) => item.type === 'revenue_drop')).toHaveLength(1);
    const breach = body.find((item) => item.type === 'capacity_breach');
    expect(breach).toMatchObject({ severity: 'critical', status: 'active' });
    expect(breach.message).toBe('Bandra West at 92.0% capacity (276 / 300)');
  });

  it('is idempotent while conditions persist', async () => {
    expect(await detect()).toMatchObject({ created: 0, resolved: 0 });
  });

  it('filters by severity and gym and validates the query', async () => {
    const critical = await list('?severity=critical');
    expect(critical.body.every((item) => item.severity === 'critical')).toBe(true);
    const scoped = await list(`?gym_id=${saltLake}`);
    expect(scoped.body.every((item) => item.gym_id === saltLake)).toBe(true);
    await list('?severity=info').expect(400);
    await list('?include=everything').expect(400);
    await list('?gym_id=nope').expect(400);
  });

  it('refuses to dismiss a critical anomaly with 403', async () => {
    const { body } = await list('?severity=critical');
    const response = await request(context.app).patch(`/api/anomalies/${body[0].id}/dismiss`);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ANOMALY_NOT_DISMISSIBLE');
  });

  it('dismisses a warning, hides it from the open list and keeps it on request', async () => {
    const [warning] = (await list(`?gym_id=${saltLake}`)).body;
    const response = await request(context.app).patch(`/api/anomalies/${warning.id}/dismiss`);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: warning.id, status: 'dismissed' });

    expect((await list()).body.some((item) => item.id === warning.id)).toBe(false);
    expect((await list('?include=dismissed')).body.some((item) => item.id === warning.id)).toBe(
      true,
    );
    await request(context.app).patch(`/api/anomalies/${warning.id}/dismiss`).expect(200);
  });

  it('does not raise a dismissed warning again while its condition persists', async () => {
    expect((await detect()).created).toBe(0);
  });

  it('answers 404 for unknown and 400 for malformed anomaly ids', async () => {
    await request(context.app)
      .patch('/api/anomalies/00000000-0000-4000-8000-000000000000/dismiss')
      .expect(404);
    await request(context.app).patch('/api/anomalies/abc/dismiss').expect(400);
  });

  it('auto-resolves the capacity breach once occupancy falls below 85%', async () => {
    await context.sql(
      `UPDATE checkins SET checked_out = NOW()
        WHERE id IN (SELECT id FROM checkins WHERE gym_id = $1 AND checked_out IS NULL LIMIT 30)`,
      [bandra],
    );
    const outcome = await detect();
    expect(outcome.resolved).toBeGreaterThanOrEqual(1);
    const { body } = await list('?include=resolved_24h');
    const breach = body.find((item) => item.type === 'capacity_breach');
    expect(breach.status).toBe('resolved');
    expect(breach.resolved_at).not.toBeNull();

    const conflict = await request(context.app).patch(`/api/anomalies/${breach.id}/dismiss`);
    expect([403, 409]).toContain(conflict.status);
  });

  it('archives anomalies resolved more than 24 hours ago', async () => {
    await context.sql(
      "UPDATE anomalies SET resolved_at = NOW() - INTERVAL '25 hours' WHERE resolved = TRUE",
    );
    const archived = await context.container.services.anomalyService.archiveResolved();
    expect(archived).toBeGreaterThanOrEqual(1);
    const { body } = await list('?include=resolved_24h');
    expect(body.some((item) => item.status === 'resolved')).toBe(false);
  });
});
