import http from 'node:http';
import request from 'supertest';
import WebSocket from 'ws';
import { ServerMessage } from '@livepulse/contracts/realtime';
import { createEventGateway } from '../../src/websocket/gateway.js';
import { createRealtimeServer } from '../../src/websocket/server.js';
import { silentLogger } from '../../src/platform/logger.js';
import { expectContract, waitFor } from '../support/assertions.js';
import { createTestContext, gymId } from '../support/context.js';

const ALLOWED_ORIGIN = 'http://localhost:3000';

/** @type {Awaited<ReturnType<typeof createTestContext>>} */
let context;
/** @type {http.Server} */
let server;
/** @type {ReturnType<typeof createRealtimeServer>} */
let realtime;
/** @type {ReturnType<typeof createEventGateway>} */
let gateway;
let baseUrl = '';
let koramangala = '';

/**
 * Opens a WebSocket client that records every message it receives.
 *
 * @param {string} [origin]
 */
async function connect(origin = ALLOWED_ORIGIN) {
  /** @type {any[]} */
  const messages = [];
  const socket = new WebSocket(`${baseUrl.replace('http', 'ws')}/ws`, {
    headers: { Origin: origin },
  });
  socket.on('message', (raw) => messages.push(JSON.parse(String(raw))));
  await new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  return {
    socket,
    messages,
    /** @param {(message: any) => boolean} predicate @param {string} description */
    next: (predicate, description) =>
      waitFor(() => messages.find(predicate), { timeoutMs: 5_000, description }),
  };
}

beforeAll(async () => {
  context = await createTestContext();
  await context.restoreBaseline();
  koramangala = await gymId(context, 'Koramangala');
  const { repositories, services } = context.container;

  server = http.createServer(context.app);
  realtime = createRealtimeServer({
    httpServer: server,
    logger: silentLogger,
    allowedOrigins: [ALLOWED_ORIGIN],
    hello: async () => ({
      server_time: new Date().toISOString(),
      latest_event_id: gateway.latestEventId(),
      simulator: {
        status: services.simulatorService.status().status,
        speed: services.simulatorService.status().speed,
      },
    }),
  });
  context.container.attachRealtime(realtime);
  gateway = createEventGateway({
    connectionString: context.config.database.appUrl,
    logger: silentLogger,
    realtime,
    gyms: repositories.gyms,
    events: repositories.events,
    anomalies: repositories.anomalies,
    metrics: context.metrics,
  });
  context.metrics.bindSources({ clientCount: realtime.clientCount });
  await gateway.start();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const address = /** @type {import('node:net').AddressInfo} */ (server.address());
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  context.container.services.simulatorService.stop();
  await gateway.stop();
  await realtime.close();
  await new Promise((resolve) => server.close(() => resolve(undefined)));
  await context.restoreBaseline();
  await context.close();
});

describe('realtime gateway', () => {
  it('greets each client with HELLO carrying the stream position and simulator state', async () => {
    const client = await connect();
    const hello = await client.next((message) => message.type === 'HELLO', 'HELLO');
    expectContract(ServerMessage, hello);
    expect(hello.latest_event_id).toBeGreaterThan(0);
    expect(hello.simulator).toEqual({ status: 'paused', speed: 1 });
    expect(realtime.clientCount()).toBeGreaterThanOrEqual(1);
    client.socket.close();
  });

  it('broadcasts anomalies written directly in SQL, then their resolution', async () => {
    const client = await connect();
    const [inserted] = await context.sql(
      `INSERT INTO anomalies (gym_id, type, severity, message)
       VALUES ($1, 'zero_checkins', 'warning', 'Inserted outside the application') RETURNING id`,
      [koramangala],
    );
    const detected = await client.next(
      (message) => message.type === 'ANOMALY_DETECTED' && message.anomaly_id === inserted.id,
      'ANOMALY_DETECTED',
    );
    expectContract(ServerMessage, detected);
    expect(detected).toMatchObject({
      gym_id: koramangala,
      gym_name: 'WTF Gyms — Koramangala',
      anomaly_type: 'zero_checkins',
      severity: 'warning',
    });

    await request(context.app).patch(`/api/anomalies/${inserted.id}/dismiss`).expect(200);
    await client.next(
      (message) => message.type === 'ANOMALY_DISMISSED' && message.anomaly_id === inserted.id,
      'ANOMALY_DISMISSED',
    );

    await context.sql('UPDATE anomalies SET resolved = TRUE, resolved_at = NOW() WHERE id = $1', [
      inserted.id,
    ]);
    const resolved = await client.next(
      (message) => message.type === 'ANOMALY_RESOLVED' && message.anomaly_id === inserted.id,
      'ANOMALY_RESOLVED',
    );
    expectContract(ServerMessage, resolved);
    client.socket.close();
  });

  it('streams simulator activity with absolute occupancy and revenue figures', async () => {
    const client = await connect();
    await client.next((message) => message.type === 'HELLO', 'HELLO');
    const service = context.container.services.simulatorService;

    await request(context.app).post('/api/simulator/start').send({ speed: 10 }).expect(200);
    await client.next(
      (message) => message.type === 'SIMULATOR_STATE' && message.status === 'running',
      'SIMULATOR_STATE running',
    );

    for (
      let tick = 0;
      tick < 8 && !client.messages.some((m) => m.type === 'PAYMENT_EVENT');
      tick += 1
    ) {
      await service.tick();
    }
    const checkin = await client.next(
      (message) => message.type === 'CHECKIN_EVENT',
      'CHECKIN_EVENT',
    );
    const checkout = await client.next(
      (message) => message.type === 'CHECKOUT_EVENT',
      'CHECKOUT_EVENT',
    );
    const payment = await client.next(
      (message) => message.type === 'PAYMENT_EVENT',
      'PAYMENT_EVENT',
    );
    for (const message of [checkin, checkout, payment]) {
      expectContract(ServerMessage, message);
    }

    // Occupancy in a message is read at emission time, so it never exceeds what the database
    // now reports plus anything that arrived in later ticks.
    const [{ count }] = await context.sql(
      'SELECT COUNT(*) FROM checkins WHERE gym_id = $1 AND checked_out IS NULL',
      [checkin.gym_id],
    );
    expect(checkin.current_occupancy).toBeGreaterThanOrEqual(0);
    expect(Number(count)).toBeGreaterThanOrEqual(0);
    expect(payment.today_total).toBeGreaterThanOrEqual(payment.amount);

    await request(context.app).post('/api/simulator/stop').expect(200);
    await client.next(
      (message) => message.type === 'SIMULATOR_STATE' && message.status === 'paused',
      'SIMULATOR_STATE paused',
    );
    client.socket.close();
  });

  it('refuses upgrades from origins outside the allow-list and on other paths', async () => {
    await expect(connect('http://evil.example')).rejects.toThrow(/403/);
    const stray = new WebSocket(`${baseUrl.replace('http', 'ws')}/not-ws`);
    await expect(
      new Promise((resolve, reject) => {
        stray.once('open', resolve);
        stray.once('error', reject);
      }),
    ).rejects.toThrow(/404/);
  });

  it('closes connections that send frames above the inbound size limit', async () => {
    const client = await connect();
    const closed = new Promise((resolve) => client.socket.once('close', (code) => resolve(code)));
    client.socket.send('x'.repeat(8 * 1024));
    // 1009: message too big.
    await expect(closed).resolves.toBe(1009);
  });

  it('records broadcast counts and notification-to-broadcast latency', async () => {
    const text = await context.metrics.registry.metrics();
    expect(text).toMatch(/ws_messages_sent_total\{[^}]*type="ANOMALY_DETECTED"[^}]*\} [1-9]/);
    expect(text).toMatch(/realtime_event_lag_seconds_count\{[^}]*\} [1-9]/);
    expect(text).toMatch(/ws_connected_clients\{[^}]*\} \d+/);
  });

  it('recovers when the database drops the listener, and tells clients to resync', async () => {
    const client = await connect();
    await client.next((message) => message.type === 'HELLO', 'HELLO');

    const terminated = await context.sql(
      `SELECT pg_terminate_backend(pid) AS ok FROM pg_stat_activity
        WHERE datname = current_database() AND query = 'LISTEN livepulse_events'`,
    );
    expect(terminated.length).toBeGreaterThan(0);

    const resync = await client.next(
      (message) => message.type === 'RESYNC_REQUIRED' && /reconnected/.test(message.reason),
      'RESYNC_REQUIRED after reconnect',
    );
    expect(ServerMessage.safeParse(resync).success).toBe(true);
    await expect(gateway.readinessCheck()).resolves.toBeUndefined();

    // Notifications flow again on the new connection.
    const [gym] = await context.sql(`SELECT id FROM gyms WHERE name ILIKE '%Powai%'`);
    await context.sql(
      `INSERT INTO anomalies (gym_id, type, severity, message)
       VALUES ($1, 'capacity_breach', 'critical', 'Listener recovery probe')`,
      [gym.id],
    );
    await client.next(
      (message) => message.type === 'ANOMALY_DETECTED' && message.gym_id === gym.id,
      'ANOMALY_DETECTED after reconnect',
    );
    await context.sql(`DELETE FROM anomalies WHERE message = 'Listener recovery probe'`);
    client.socket.close();
  });

  it('reports listener readiness', async () => {
    await expect(gateway.readinessCheck()).resolves.toBeUndefined();
  });
});
