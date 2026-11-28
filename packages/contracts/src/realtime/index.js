import { z } from 'zod';
import { ANOMALY_SEVERITIES, ANOMALY_TYPES, PLAN_TYPES, SIMULATOR_STATES } from '../enums.js';
import { IsoDateTime, Money, Percentage, Uuid } from '../api/common.js';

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

/** Envelope fields added by the gateway; spec payload fields stay at the top level. */
const envelope = {
  v: z.literal(PROTOCOL_VERSION),
  event_id: z.number().int().positive().nullable(),
  emitted_at: IsoDateTime,
};

const Speed = z.union([z.literal(1), z.literal(5), z.literal(10)]);

const occupancyFields = {
  gym_id: Uuid,
  gym_name: z.string(),
  member_name: z.string(),
  timestamp: IsoDateTime,
  current_occupancy: z.number().int().nonnegative(),
  capacity_pct: Percentage,
};

export const CheckinEvent = z
  .object({ ...envelope, type: z.literal('CHECKIN_EVENT'), ...occupancyFields })
  .strict();

export const CheckoutEvent = z
  .object({ ...envelope, type: z.literal('CHECKOUT_EVENT'), ...occupancyFields })
  .strict();

export const PaymentEvent = z
  .object({
    ...envelope,
    type: z.literal('PAYMENT_EVENT'),
    gym_id: Uuid,
    gym_name: z.string(),
    amount: Money,
    plan_type: z.enum(PLAN_TYPES),
    member_name: z.string(),
    today_total: Money,
    timestamp: IsoDateTime,
  })
  .strict();

export const AnomalyDetectedEvent = z
  .object({
    ...envelope,
    type: z.literal('ANOMALY_DETECTED'),
    anomaly_id: Uuid,
    gym_id: Uuid,
    gym_name: z.string(),
    anomaly_type: z.enum(ANOMALY_TYPES),
    severity: z.enum(ANOMALY_SEVERITIES),
    message: z.string(),
    detected_at: IsoDateTime,
  })
  .strict();

export const AnomalyResolvedEvent = z
  .object({
    ...envelope,
    type: z.literal('ANOMALY_RESOLVED'),
    anomaly_id: Uuid,
    gym_id: Uuid,
    resolved_at: IsoDateTime,
  })
  .strict();

export const AnomalyDismissedEvent = z
  .object({ ...envelope, type: z.literal('ANOMALY_DISMISSED'), anomaly_id: Uuid, gym_id: Uuid })
  .strict();

const simulatorState = z.object({ status: z.enum(SIMULATOR_STATES), speed: Speed }).strict();

export const HelloMessage = z
  .object({
    ...envelope,
    type: z.literal('HELLO'),
    server_time: IsoDateTime,
    latest_event_id: z.number().int().nonnegative(),
    simulator: simulatorState,
  })
  .strict();

export const HeartbeatMessage = z
  .object({ ...envelope, type: z.literal('HEARTBEAT'), server_time: IsoDateTime })
  .strict();

export const SimulatorStateMessage = z
  .object({
    ...envelope,
    type: z.literal('SIMULATOR_STATE'),
    status: z.enum(SIMULATOR_STATES),
    speed: Speed,
  })
  .strict();

export const ResyncRequiredMessage = z
  .object({ ...envelope, type: z.literal('RESYNC_REQUIRED'), reason: z.string() })
  .strict();

/** Every message the server may send, discriminated by `type`. */
export const ServerMessage = z.discriminatedUnion('type', [
  CheckinEvent,
  CheckoutEvent,
  PaymentEvent,
  AnomalyDetectedEvent,
  AnomalyResolvedEvent,
  AnomalyDismissedEvent,
  HelloMessage,
  HeartbeatMessage,
  SimulatorStateMessage,
  ResyncRequiredMessage,
]);

export const SERVER_MESSAGE_TYPES = Object.freeze(
  ServerMessage.options.map((option) => option.shape.type.value),
);
