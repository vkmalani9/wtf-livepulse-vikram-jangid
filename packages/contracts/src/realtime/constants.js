/*
 * Realtime protocol constants, kept free of schema code so lightweight clients can read them
 * without loading the validation library.
 */

/** Protocol version carried by every message. */
export const PROTOCOL_VERSION = 1;

/** WebSocket path served by the gateway and proxied by the edge. */
export const REALTIME_PATH = '/ws';

export const REALTIME_TIMINGS = Object.freeze({
  heartbeatIntervalMs: 25_000,
  clientStaleAfterMs: 60_000,
  reconnectBaseDelayMs: 500,
  reconnectMaxDelayMs: 15_000,
  coalesceWindowMs: 100,
  coalesceMaxItems: 200,
});
