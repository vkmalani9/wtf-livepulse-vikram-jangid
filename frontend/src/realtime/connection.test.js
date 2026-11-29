import { afterEach, describe, expect, it, vi } from 'vitest';
import { REALTIME_TIMINGS } from '@livepulse/contracts/realtime/constants';
import { checkin, hello } from '../test/messages.js';
import { createRealtimeConnection } from './connection.js';

/** Minimal stand-in for a browser WebSocket, driven by the test. */
class FakeSocket {
  /** @param {string} url */
  constructor(url) {
    this.url = url;
    /** @type {{ code: number, reason: string } | null} */
    this.closed = null;
    /** @type {(() => void) | null} */ this.onopen = null;
    /** @type {((event: { data: string }) => void) | null} */ this.onmessage = null;
    /** @type {(() => void) | null} */ this.onclose = null;
    /** @type {(() => void) | null} */ this.onerror = null;
  }
  open() {
    this.onopen?.();
  }
  /** @param {unknown} message */
  receive(message) {
    this.onmessage?.({ data: typeof message === 'string' ? message : JSON.stringify(message) });
  }
  close(code = 1006, reason = '') {
    if (!this.closed) {
      this.closed = { code, reason };
      this.onclose?.();
    }
  }
}

function setup() {
  /** @type {FakeSocket[]} */
  const sockets = [];
  /** @type {string[]} */
  const statuses = [];
  /** @type {any[]} */
  const messages = [];
  const connection = createRealtimeConnection({
    onMessage: (message) => messages.push(message),
    onStatus: (status) => statuses.push(status),
    createSocket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return /** @type {any} */ (socket);
    },
  });
  return { connection, sockets, statuses, messages };
}

/** The message schema loads asynchronously; wait until a socket has been created. */
const socketCount = async (/** @type {FakeSocket[]} */ sockets, count) =>
  vi.waitFor(() => expect(sockets).toHaveLength(count));

afterEach(() => {
  vi.useRealTimers();
});

describe('realtime connection', () => {
  it('connects to the same-origin stream and reports live only after HELLO', async () => {
    const { connection, sockets, statuses } = setup();
    connection.start();
    await socketCount(sockets, 1);

    expect(sockets[0].url).toBe(`ws://${window.location.host}/ws`);
    sockets[0].open();
    expect(statuses).toEqual(['connecting']);

    sockets[0].receive(hello());
    expect(statuses).toEqual(['connecting', 'live']);
    connection.stop();
  });

  it('delivers valid messages and drops malformed or off-contract ones', async () => {
    const { connection, sockets, messages } = setup();
    connection.start();
    await socketCount(sockets, 1);
    sockets[0].open();

    sockets[0].receive('{not json');
    sockets[0].receive({ type: 'CHECKIN_EVENT', gym_id: 'nope' });
    sockets[0].receive(checkin({ current_occupancy: -1 }));
    sockets[0].receive(checkin());

    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ type: 'CHECKIN_EVENT', current_occupancy: 120 });
    connection.stop();
  });

  it('reconnects with backoff after the socket drops', async () => {
    const { connection, sockets, statuses } = setup();
    connection.start();
    await socketCount(sockets, 1);
    vi.useFakeTimers();

    sockets[0].open();
    sockets[0].close();
    expect(statuses.at(-1)).toBe('offline');

    vi.advanceTimersByTime(REALTIME_TIMINGS.reconnectBaseDelayMs);
    expect(sockets).toHaveLength(2);
    connection.stop();
  });

  it('closes a connection that has gone silent past the stale threshold', async () => {
    const { connection, sockets } = setup();
    connection.start();
    await socketCount(sockets, 1);
    vi.useFakeTimers();

    sockets[0].open();
    vi.advanceTimersByTime(REALTIME_TIMINGS.clientStaleAfterMs - 1);
    expect(sockets[0].closed).toBeNull();
    vi.advanceTimersByTime(1);
    expect(sockets[0].closed).toEqual({ code: 4000, reason: 'stale connection' });
    connection.stop();
  });

  it('keeps the watchdog alive while heartbeats arrive', async () => {
    const { connection, sockets } = setup();
    connection.start();
    await socketCount(sockets, 1);
    vi.useFakeTimers();

    sockets[0].open();
    for (let i = 0; i < 4; i += 1) {
      vi.advanceTimersByTime(REALTIME_TIMINGS.heartbeatIntervalMs);
      sockets[0].receive({
        v: 1,
        type: 'HEARTBEAT',
        event_id: null,
        emitted_at: new Date().toISOString(),
        server_time: new Date().toISOString(),
      });
    }
    expect(sockets[0].closed).toBeNull();
    connection.stop();
  });

  it('does not reconnect after it is stopped', async () => {
    const { connection, sockets } = setup();
    connection.start();
    await socketCount(sockets, 1);
    vi.useFakeTimers();

    sockets[0].open();
    connection.stop();
    expect(sockets[0].closed?.code).toBe(1000);
    vi.advanceTimersByTime(REALTIME_TIMINGS.reconnectMaxDelayMs * 2);
    expect(sockets).toHaveLength(1);
  });
});
