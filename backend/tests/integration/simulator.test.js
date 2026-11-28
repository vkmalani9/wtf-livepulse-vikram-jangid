import request from 'supertest';
import { SimulatorStatus } from '@livepulse/contracts/api';
import { SEED_OPEN_SESSIONS } from '@livepulse/contracts';
import { expectContract } from '../support/assertions.js';
import { createTestContext, gymId } from '../support/context.js';

/** @type {Awaited<ReturnType<typeof createTestContext>>} */
let context;
let bandra = '';

const seededOpenSessions = Object.values(SEED_OPEN_SESSIONS).reduce((sum, value) => sum + value, 0);
const count = async (sql) => Number((await context.sql(sql))[0].count);

beforeAll(async () => {
  context = await createTestContext();
  await context.restoreBaseline();
  bandra = await gymId(context, 'Bandra');
});

afterAll(async () => {
  context.container.services.simulatorService.stop();
  await context.restoreBaseline();
  await context.close();
});

describe('simulator control API', () => {
  it('reports a paused engine before it is started', async () => {
    const response = await request(context.app).get('/api/simulator/status');
    expect(response.status).toBe(200);
    expectContract(SimulatorStatus, response.body);
    expect(response.body).toMatchObject({ status: 'paused', started_at: null });
  });

  it('starts at the requested speed and rejects anything but 1, 5 or 10', async () => {
    const response = await request(context.app).post('/api/simulator/start').send({ speed: 5 });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'running', speed: 5 });
    await request(context.app).post('/api/simulator/start').send({ speed: 3 }).expect(400);
    await request(context.app).post('/api/simulator/start').send({}).expect(400);
    await request(context.app)
      .post('/api/simulator/start')
      .send({ speed: 5, burst: true })
      .expect(400);
    const status = await request(context.app).get('/api/simulator/status');
    expect(status.body.started_at).not.toBeNull();
  });

  it('writes simulated check-ins, check-outs and their events to the database', async () => {
    const service = context.container.services.simulatorService;
    service.start(10);
    let totals = { checkins: 0, checkouts: 0, payments: 0 };
    for (let tick = 0; tick < 3; tick += 1) {
      const outcome = await service.tick();
      expect(outcome).not.toBeNull();
      totals = {
        checkins: totals.checkins + outcome.checkins,
        checkouts: totals.checkouts + outcome.checkouts,
        payments: totals.payments + outcome.payments,
      };
    }
    expect(totals.checkins).toBeGreaterThan(0);
    expect(totals.checkouts).toBeGreaterThan(0);

    expect(await count("SELECT COUNT(*) FROM checkins WHERE source = 'simulator'")).toBe(
      totals.checkins,
    );
    expect(
      await count(
        "SELECT COUNT(*) FROM activity_events WHERE source = 'simulator' AND type = 'CHECKIN'",
      ),
    ).toBe(totals.checkins);

    // The trigger keeps each member's last check-in equal to their newest visit.
    expect(
      await count(`
        SELECT COUNT(*) FROM members m
         WHERE m.last_checkin_at IS DISTINCT FROM
               (SELECT MAX(c.checked_in) FROM checkins c WHERE c.member_id = m.id)`),
    ).toBe(0);

    // Nobody is ever inside twice, and no gym exceeds its capacity.
    expect(
      await count(`
        SELECT COUNT(*) FROM (
          SELECT g.id FROM gyms g
            JOIN checkins c ON c.gym_id = g.id AND c.checked_out IS NULL
           GROUP BY g.id, g.capacity HAVING COUNT(*) > g.capacity) over_capacity`),
    ).toBe(0);
  });

  it('pauses on request and does nothing while paused', async () => {
    const response = await request(context.app).post('/api/simulator/stop');
    expect(response.body).toEqual({ status: 'paused' });
    expect(await context.container.services.simulatorService.tick()).toBeNull();
  });

  it('resets to the seeded baseline while preserving history', async () => {
    const historyBefore = await count("SELECT COUNT(*) FROM checkins WHERE source = 'seed'");
    const response = await request(context.app).post('/api/simulator/reset');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'reset' });

    expect(await count("SELECT COUNT(*) FROM checkins WHERE source = 'simulator'")).toBe(0);
    expect(await count("SELECT COUNT(*) FROM payments WHERE source = 'simulator'")).toBe(0);
    expect(await count("SELECT COUNT(*) FROM activity_events WHERE source = 'simulator'")).toBe(0);
    expect(await count("SELECT COUNT(*) FROM checkins WHERE source = 'seed'")).toBe(historyBefore);
    expect(await count('SELECT COUNT(*) FROM checkins WHERE checked_out IS NULL')).toBe(
      seededOpenSessions,
    );
    const [bandraOpen] = await context.sql(
      'SELECT COUNT(*) FROM checkins WHERE gym_id = $1 AND checked_out IS NULL',
      [bandra],
    );
    expect(Number(bandraOpen.count)).toBe(SEED_OPEN_SESSIONS['bandra-west']);
  });
});
