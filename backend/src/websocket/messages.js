import { PROTOCOL_VERSION } from '@livepulse/contracts/realtime';

/**
 * Wraps protocol fields in the envelope every server message carries. Specification payload
 * fields stay at the top level; the envelope only adds version, event id and emission time.
 *
 * @param {string} type
 * @param {Record<string, unknown>} fields
 * @param {number | null} [eventId] Outbox id for domain events; null for control messages.
 */
export function envelope(type, fields, eventId = null) {
  return {
    v: PROTOCOL_VERSION,
    event_id: eventId,
    emitted_at: new Date().toISOString(),
    type,
    ...fields,
  };
}

/** @param {{ status: string, speed: number }} state */
export const simulatorStateMessage = (state) =>
  envelope('SIMULATOR_STATE', { status: state.status, speed: state.speed });

/** @param {string} reason */
export const resyncRequiredMessage = (reason) => envelope('RESYNC_REQUIRED', { reason });

export const heartbeatMessage = () =>
  envelope('HEARTBEAT', { server_time: new Date().toISOString() });
