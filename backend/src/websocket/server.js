import { WebSocket, WebSocketServer } from 'ws';
import { REALTIME_PATH, REALTIME_TIMINGS } from '@livepulse/contracts/realtime';
import { envelope, heartbeatMessage, resyncRequiredMessage } from './messages.js';

const MAX_CLIENTS = 500;
const MAX_INBOUND_BYTES = 4 * 1024;
/** A client this far behind is shed and told to resync rather than buffered without bound. */
const MAX_BUFFERED_BYTES = 1024 * 1024;
const CLOSE_GOING_AWAY = 1001;
const CLOSE_TRY_AGAIN_LATER = 1013;

/**
 * True when the page that opened the socket is served from the host it connects to. A hostile
 * page's Origin never matches this host, so same-origin connections are safe to accept from any
 * public hostname the deployment is reached through (the edge proxy forwards the client's Host).
 *
 * @param {string} origin
 * @param {string | undefined} host
 */
function isSameOrigin(origin, host) {
  if (!host) {
    return false;
  }
  try {
    return new URL(origin).host === host.toLowerCase();
  } catch {
    return false;
  }
}

/**
 * @typedef {object} RealtimeServer
 * @property {(messages: object[]) => void} broadcast
 * @property {() => number} clientCount
 * @property {() => Promise<void>} close
 */

/**
 * Server-to-client WebSocket endpoint at `/ws`.
 *
 * Security and robustness: the Origin header is checked against the allow-list before the
 * upgrade (browsers always send it, which blocks cross-site WebSocket hijacking): connections
 * from the configured origins or from the host itself are accepted; inbound
 * frames are capped and ignored; connections are capped; dead peers are detected with protocol
 * pings; and slow consumers are shed with a resync instruction instead of growing memory.
 *
 * @param {object} deps
 * @param {import('node:http').Server} deps.httpServer
 * @param {import('pino').Logger} deps.logger
 * @param {readonly string[]} deps.allowedOrigins
 * @param {() => Promise<Record<string, unknown>>} deps.hello Fields of the HELLO message.
 * @param {object} [deps.limits] Operating limits; the defaults are the production values.
 * @param {number} [deps.limits.maxClients]
 * @param {number} [deps.limits.maxBufferedBytes] Backlog beyond which a client is shed.
 * @param {number} [deps.limits.heartbeatIntervalMs]
 * @returns {RealtimeServer}
 */
export function createRealtimeServer({
  httpServer,
  logger,
  allowedOrigins,
  hello,
  limits: {
    maxClients = MAX_CLIENTS,
    maxBufferedBytes = MAX_BUFFERED_BYTES,
    heartbeatIntervalMs = REALTIME_TIMINGS.heartbeatIntervalMs,
  } = {},
}) {
  const allowed = new Set(allowedOrigins);
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_INBOUND_BYTES,
    perMessageDeflate: false,
  });
  /** @type {WeakMap<WebSocket, boolean>} */
  const alive = new WeakMap();

  /**
   * @param {import('node:stream').Duplex} socket
   * @param {number} status
   * @param {string} reason
   */
  const refuse = (socket, status, reason) => {
    socket.write(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  };

  httpServer.on('upgrade', (request, socket, head) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    if (pathname !== REALTIME_PATH) {
      refuse(socket, 404, 'Not Found');
      return;
    }
    const origin = request.headers.origin;
    if (origin && !allowed.has(origin) && !isSameOrigin(origin, request.headers.host)) {
      logger.warn({ origin }, 'websocket upgrade refused: origin not allowed');
      refuse(socket, 403, 'Forbidden');
      return;
    }
    if (wss.clients.size >= maxClients) {
      refuse(socket, 503, 'Service Unavailable');
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request));
  });

  wss.on('connection', (ws) => {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    ws.on('error', (error) => logger.debug({ err: error }, 'websocket client error'));
    // The protocol is server-to-client; inbound frames carry no instructions.
    ws.on('message', () => undefined);
    hello()
      .then((fields) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(envelope('HELLO', fields)));
        }
      })
      .catch((error) => logger.warn({ err: error }, 'failed to send websocket hello'));
  });

  const heartbeat = setInterval(() => {
    const payload = JSON.stringify(heartbeatMessage());
    for (const ws of wss.clients) {
      if (!alive.get(ws)) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }, heartbeatIntervalMs);
  heartbeat.unref();

  return {
    broadcast(messages) {
      if (messages.length === 0 || wss.clients.size === 0) {
        return;
      }
      const payloads = messages.map((message) => JSON.stringify(message));
      for (const ws of wss.clients) {
        if (ws.readyState !== WebSocket.OPEN) {
          continue;
        }
        if (ws.bufferedAmount > maxBufferedBytes) {
          ws.send(JSON.stringify(resyncRequiredMessage('client fell behind the live stream')));
          ws.close(CLOSE_TRY_AGAIN_LATER, 'slow consumer');
          continue;
        }
        for (const payload of payloads) {
          ws.send(payload);
        }
      }
    },

    clientCount: () => wss.clients.size,

    async close() {
      clearInterval(heartbeat);
      for (const ws of wss.clients) {
        ws.close(CLOSE_GOING_AWAY, 'server restarting');
      }
      await new Promise((resolve) => wss.close(() => resolve(undefined)));
    },
  };
}
