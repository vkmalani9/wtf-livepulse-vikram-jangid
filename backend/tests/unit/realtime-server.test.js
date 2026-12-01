import http from 'node:http';
import { afterEach, describe, expect, it } from '@jest/globals';
import WebSocket from 'ws';
import { createRealtimeServer } from '../../src/websocket/server.js';
import { silentLogger } from '../../src/platform/logger.js';
import { envelope } from '../../src/websocket/messages.js';

const ORIGIN = 'http://localhost:3000';

/** @type {Array<() => Promise<void>>} */
let cleanups = [];

afterEach(async () => {
  for (const cleanup of cleanups.reverse()) {
    await cleanup();
  }
  cleanups = [];
});

/** @param {Parameters<typeof createRealtimeServer>[0]['limits']} [limits] */
async function startServer(limits) {
  const httpServer = http.createServer();
  const realtime = createRealtimeServer({
    httpServer,
    logger: silentLogger,
    allowedOrigins: [ORIGIN],
    hello: async () => ({ server_time: new Date().toISOString() }),
    limits,
  });
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve(undefined)));
  const { port } = /** @type {import('node:net').AddressInfo} */ (httpServer.address());
  cleanups.push(async () => {
    await realtime.close();
    await new Promise((resolve) => httpServer.close(() => resolve(undefined)));
  });
  return { realtime, url: `ws://127.0.0.1:${port}/ws` };
}

/**
 * Opens a client and records its messages and closure.
 *
 * @param {string} url
 * @param {import('ws').ClientOptions} [options]
 */
async function connect(url, options = {}) {
  /** @type {any[]} */
  const messages = [];
  const socket = new WebSocket(url, { headers: { Origin: ORIGIN }, ...options });
  socket.on('message', (raw) => messages.push(JSON.parse(String(raw))));
  const closed = new Promise((resolve) =>
    socket.once('close', (code, reason) => resolve({ code, reason: String(reason) })),
  );
  await new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  cleanups.push(async () => {
    socket.terminate();
  });
  return { socket, messages, closed };
}

/** @param {() => boolean} predicate */
async function until(predicate, timeoutMs = 3_000) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error('condition not met in time');
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('realtime server origin policy', () => {
  /** @param {string} url @param {Record<string, string>} headers */
  const attempt = (url, headers) =>
    new Promise((resolve, reject) => {
      const socket = new WebSocket(url, { headers });
      socket.once('open', () => {
        socket.terminate();
        resolve('open');
      });
      socket.once('error', reject);
    });

  it('accepts a page served from the same host it connects to', async () => {
    const { url } = await startServer();
    const host = new URL(url).host;
    await expect(attempt(url, { Origin: `https://${host}`, Host: host })).resolves.toBe('open');
    await expect(
      attempt(url, { Origin: 'https://demo.example.com', Host: 'demo.example.com' }),
    ).resolves.toBe('open');
  });

  it('refuses a page from any other host', async () => {
    const { url } = await startServer();
    await expect(
      attempt(url, { Origin: 'https://evil.example', Host: 'demo.example.com' }),
    ).rejects.toThrow(/403/);
    await expect(attempt(url, { Origin: 'not a url', Host: 'demo.example.com' })).rejects.toThrow(
      /403/,
    );
  });
});

describe('realtime server limits', () => {
  it('refuses upgrades beyond the connection cap with 503', async () => {
    const { realtime, url } = await startServer({ maxClients: 2 });
    await connect(url);
    await connect(url);
    await until(() => realtime.clientCount() === 2);

    await expect(connect(url)).rejects.toThrow(/503/);
    expect(realtime.clientCount()).toBe(2);
  });

  it('sheds a client whose backlog exceeds the limit, telling it to resync', async () => {
    // A negative limit marks every connected client as behind, exercising the shedding path.
    const { realtime, url } = await startServer({ maxBufferedBytes: -1 });
    const client = await connect(url);
    await until(() => realtime.clientCount() === 1);

    realtime.broadcast([envelope('SIMULATOR_STATE', { status: 'running', speed: 1 })]);

    await expect(client.closed).resolves.toEqual({ code: 1013, reason: 'slow consumer' });
    expect(client.messages.map((message) => message.type)).toContain('RESYNC_REQUIRED');
    expect(client.messages.map((message) => message.type)).not.toContain('SIMULATOR_STATE');
  });

  it('delivers broadcasts in order to clients that keep up', async () => {
    const { realtime, url } = await startServer();
    const client = await connect(url);
    await until(() => client.messages.some((message) => message.type === 'HELLO'));

    realtime.broadcast([
      envelope('SIMULATOR_STATE', { status: 'running', speed: 5 }),
      envelope('SIMULATOR_STATE', { status: 'paused', speed: 5 }),
    ]);

    await until(() => client.messages.length >= 3);
    expect(client.messages.slice(1).map((message) => message.status)).toEqual([
      'running',
      'paused',
    ]);
  });

  it('keeps answering peers alive with heartbeats and terminates silent ones', async () => {
    const { realtime, url } = await startServer({ heartbeatIntervalMs: 40 });
    const healthy = await connect(url);
    const silent = await connect(url, { autoPong: false });
    await until(() => realtime.clientCount() === 2);

    const silentClosed = await Promise.race([
      silent.closed,
      new Promise((resolve) => setTimeout(() => resolve('timeout'), 2_000)),
    ]);
    expect(silentClosed).toMatchObject({ code: 1006 });
    expect(healthy.socket.readyState).toBe(WebSocket.OPEN);
    expect(
      healthy.messages.filter((message) => message.type === 'HEARTBEAT').length,
    ).toBeGreaterThan(1);
    await until(() => realtime.clientCount() === 1);
  });

  it('closes clients with "going away" on shutdown', async () => {
    const { realtime, url } = await startServer();
    const client = await connect(url);
    await until(() => realtime.clientCount() === 1);

    await realtime.close();
    await expect(client.closed).resolves.toEqual({ code: 1001, reason: 'server restarting' });
  });
});
