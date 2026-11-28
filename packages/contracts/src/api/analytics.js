import { z } from 'zod';
import { ANALYTICS_DATE_RANGES, CHURN_RISK_LEVELS, PLAN_TYPES } from '../enums.js';
import { IsoDateTime, Money, Percentage, Uuid } from './common.js';

/** Query of `GET /api/gyms/:id/analytics`; `dateRange` defaults to 30 days. */
export const AnalyticsQuery = z
  .object({ dateRange: z.enum(ANALYTICS_DATE_RANGES).default('30d') })
  .strict();

export const HeatmapCell = z
  .object({
    day_of_week: z.number().int().min(0).max(6),
    hour_of_day: z.number().int().min(0).max(23),
    checkin_count: z.number().int().nonnegative(),
  })
  .strict();

export const RevenueByPlan = z
  .object({
    plan_type: z.enum(PLAN_TYPES),
    total: Money,
    count: z.number().int().nonnegative(),
  })
  .strict();

export const ChurnRiskMember = z
  .object({
    id: Uuid,
    name: z.string(),
    last_checkin_at: IsoDateTime,
    days_since: z.number().int().nonnegative(),
    risk_level: z.enum(CHURN_RISK_LEVELS),
  })
  .strict();

/** Response of `GET /api/gyms/:id/analytics`. */
export const GymAnalytics = z
  .object({
    gym_id: Uuid,
    date_range: z.enum(ANALYTICS_DATE_RANGES),
    heatmap: z.array(HeatmapCell),
    revenue_by_plan: z.array(RevenueByPlan).length(PLAN_TYPES.length),
    churn_risk: z
      .object({ total: z.number().int().nonnegative(), members: z.array(ChurnRiskMember) })
      .strict(),
    new_vs_renewal: z
      .object({
        new: z.number().int().nonnegative(),
        renewal: z.number().int().nonnegative(),
        new_pct: Percentage,
        renewal_pct: Percentage,
      })
      .strict(),
    as_of: IsoDateTime,
  })
  .strict();

/** Item of `GET /api/analytics/cross-gym`. */
export const CrossGymRevenueItem = z
  .object({
    gym_id: Uuid,
    gym_name: z.string(),
    total_revenue: Money,
    rank: z.number().int().positive(),
  })
  .strict();

export const CrossGymRevenue = z.array(CrossGymRevenueItem);
