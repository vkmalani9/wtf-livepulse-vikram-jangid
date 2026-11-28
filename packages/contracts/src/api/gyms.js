import { z } from 'zod';
import {
  ACTIVITY_EVENT_TYPES,
  ANOMALY_SEVERITIES,
  ANOMALY_TYPES,
  GYM_STATUSES,
  OCCUPANCY_LEVELS,
  PLAN_TYPES,
} from '../enums.js';
import { ClockTime, IsoDateTime, Money, Percentage, Uuid } from './common.js';

const GymIdentity = z
  .object({
    id: Uuid,
    name: z.string().min(1),
    city: z.string().min(1),
    capacity: z.number().int().positive(),
    status: z.enum(GYM_STATUSES),
    opens_at: ClockTime,
    closes_at: ClockTime,
  })
  .strict();

/** Item of `GET /api/gyms`. */
export const GymSummary = GymIdentity.extend({
  current_occupancy: z.number().int().nonnegative(),
  capacity_pct: Percentage,
  today_revenue: Money,
  today_payments: z.number().int().nonnegative(),
  active_anomalies: z.number().int().nonnegative(),
}).strict();

export const GymSummaryList = z.array(GymSummary);

/** Event shown in the activity feed. */
export const ActivityEvent = z
  .object({
    event_id: z.number().int().positive(),
    type: z.enum(ACTIVITY_EVENT_TYPES),
    gym_id: Uuid,
    gym_name: z.string(),
    member_name: z.string().nullable(),
    amount: Money.nullable(),
    plan_type: z.enum(PLAN_TYPES).nullable(),
    occurred_at: IsoDateTime,
  })
  .strict();

/** Anomaly as embedded in a gym snapshot. */
export const ActiveAnomalyBrief = z
  .object({
    id: Uuid,
    type: z.enum(ANOMALY_TYPES),
    severity: z.enum(ANOMALY_SEVERITIES),
    message: z.string(),
    detected_at: IsoDateTime,
    dismissed: z.boolean(),
  })
  .strict();

/** Response of `GET /api/gyms/:id/live`. */
export const GymLiveSnapshot = z
  .object({
    gym: GymIdentity,
    occupancy: z
      .object({
        current: z.number().int().nonnegative(),
        capacity_pct: Percentage,
        level: z.enum(OCCUPANCY_LEVELS),
      })
      .strict(),
    revenue: z.object({ today: Money, payments: z.number().int().nonnegative() }).strict(),
    recent_events: z.array(ActivityEvent),
    active_anomalies: z.array(ActiveAnomalyBrief),
    as_of: IsoDateTime,
  })
  .strict();
