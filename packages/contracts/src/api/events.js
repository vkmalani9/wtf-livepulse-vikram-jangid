import { z } from 'zod';
import { ACTIVITY_FEED } from '../thresholds.js';
import { Money, Percentage, Uuid } from './common.js';

/** Query of `GET /api/events/recent`. */
export const RecentEventsQuery = z
  .object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(ACTIVITY_FEED.maxItems)
      .default(ACTIVITY_FEED.maxItems),
    gym_id: Uuid.optional(),
  })
  .strict();

/** Response of `GET /api/summary`, backing the all-gym summary bar. */
export const OperationsSummary = z
  .object({
    total_checked_in: z.number().int().nonnegative(),
    total_today_revenue: Money,
    active_anomalies: z.number().int().nonnegative(),
    busiest_gym: z
      .object({ id: Uuid, name: z.string(), capacity_pct: Percentage })
      .strict()
      .nullable(),
  })
  .strict();
