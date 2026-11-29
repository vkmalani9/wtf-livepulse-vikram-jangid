import { REALTIME_PATH, REALTIME_TIMINGS } from '@livepulse/contracts/realtime/constants';

/**
 * @typedef {'live' | 'connecting' | 'offline'} ConnectionStatus
 * @typedef {typeof import('@livepulse/contracts/realtime').ServerMessage} ServerMessageSchema
 * @typedef {import('zod').infer<ServerMessageSchema>} ServerMessageType
 */

/*
 * The message schema (and the validation library behind it) is a separate chunk. Its download
 * starts as soon as this module is evaluated, in parallel with the first render and the initial
 * REST requests, instead of adding to the entry bundle; sockets open once it is available.
 */
/** @type {Promise<ServerMessageSchema> | null} */
let schemaPromise = null;
const loadServerMessageSchema = () => {
  schemaPromise ??= import('@livepulse/contracts/realtime')
    .then((module) => module.ServerMessage)
    .catch((error) => {
      schemaPromise = null;
      throw error;
    });
  return schemaPromise;
};
loadServerMessageSchema().catch(() => undefined);

/**
 * Self-healing WebSocket connection to the live stream.
 *
 * Status is `live` only after the server's HELLO arrives, so the interface never claims a live
 * link before data can flow. Reconnects use exponential backoff with full jitter (0.5 s doubling
 * to 15 s). Browsers cannot observe protocol pings, so a watchdog closes the socket when neither
 * a message nor the 25-second application heartbeat has arrived for 60 seconds. Every message
 * is validated against the shared contract; anything else is ignored. The socket opens only
 * once the contract schema has loaded, so no message is ever accepted unvalidated.
 *
 * @param {object} handlers
 * @param {(message: ServerMessageType) => void} handlers.onMessage
 * @param {(status: ConnectionStatus) => void} handlers.onStatus
 * @param {(url: string) => WebSocket} [handlers.createSocket] Injected in tests.
 */
export function createRealtimeConnection({
  onMessage,
  onStatus,
  createSocket = (url) => new WebSocket(url),
}) {
  /** @type {WebSocket | null} */
  let socket = null;
  let attempt = 0;
  let stopped = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let reconnectTimer;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let watchdog;
  /** @type {ServerMessageSchema | null} */
  let serverMessage = null;

  const url = () => {
    const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${scheme}://${window.location.host}${REALTIME_PATH}`;
  };

  const armWatchdog = () => {
    clearTimeout(watchdog);
    watchdog = setTimeout(
      () => socket?.close(4000, 'stale connection'),
      REALTIME_TIMINGS.clientStaleAfterMs,
    );
  };

  const scheduleReconnect = () => {
    const ceiling = Math.min(
      REALTIME_TIMINGS.reconnectMaxDelayMs,
      REALTIME_TIMINGS.reconnectBaseDelayMs * 2 ** attempt,
    );
    attempt += 1;
    reconnectTimer = setTimeout(connect, Math.round(Math.random() * ceiling));
  };

  function connect() {
    if (stopped) {
      return;
    }
    if (!serverMessage) {
      loadServerMessageSchema().then(
        (schema) => {
          serverMessage = schema;
          connect();
        },
        () => {
          onStatus('offline');
          scheduleReconnect();
        },
      );
      return;
    }
    const schema = serverMessage;
    const current = createSocket(url());
    socket = current;

    current.onopen = () => {
      attempt = 0;
      armWatchdog();
    };

    current.onmessage = (event) => {
      armWatchdog();
      let parsed;
      try {
        parsed = schema.safeParse(JSON.parse(String(event.data)));
      } catch {
        return;
      }
      if (!parsed.success) {
        return;
      }
      if (parsed.data.type === 'HELLO') {
        onStatus('live');
      }
      onMessage(parsed.data);
    };

    current.onclose = () => {
      clearTimeout(watchdog);
      if (socket === current) {
        socket = null;
      }
      if (!stopped) {
        onStatus('offline');
        scheduleReconnect();
      }
    };

    // Errors are always followed by close, which drives reconnection.
    current.onerror = () => undefined;
  }

  return {
    start() {
      stopped = false;
      onStatus('connecting');
      connect();
    },
    stop() {
      stopped = true;
      clearTimeout(reconnectTimer);
      clearTimeout(watchdog);
      socket?.close(1000, 'client closed');
      socket = null;
    },
  };
}
