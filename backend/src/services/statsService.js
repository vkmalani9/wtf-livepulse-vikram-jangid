import {
  CHURN_RISK_RULE,
  DATE_RANGE_DAYS,
  PLAN_TYPES,
  capacityPct,
  churnRiskLevel,
  occupancyLevel,
} from '@livepulse/contracts';
import { NotFoundError } from '../platform/errors.js';

const GYM_SNAPSHOT_EVENTS = 10;

/**
 * Read models for the live dashboard and analytics: gym directory, live snapshot, network
 * summary, activity feed, gym analytics and the cross-gym ranking.
 *
 * @param {object} deps
 * @param {ReturnType<typeof import('../repositories/gymsRepository.js').createGymsRepository>} deps.gyms
 * @param {ReturnType<typeof import('../repositories/eventsRepository.js').createEventsRepository>} deps.events
 * @param {ReturnType<typeof import('../repositories/analyticsRepository.js').createAnalyticsRepository>} deps.analytics
 * @param {ReturnType<typeof import('../repositories/anomaliesRepository.js').createAnomaliesRepository>} deps.anomalies
 */
export function createStatsService({ gyms, events, analytics, anomalies }) {
  /** @param {string} id */
  const requireGym = async (id) => {
    const gym = await gyms.findById(id);
    if (!gym) {
      throw new NotFoundError('Gym not found');
    }
    return gym;
  };

  return {
    /** Every gym with live occupancy, today's revenue and active anomaly count. */
    async listGyms() {
      const rows = await gyms.listWithLiveStats();
      return rows.map((row) => ({
        ...row,
        capacity_pct: capacityPct(row.current_occupancy, row.capacity),
      }));
    },

    /**
     * Everything the selected-gym panels need, in one response: three statements run
     * concurrently on separate pooled connections (gym with live figures, recent events,
     * active anomalies).
     *
     * @param {string} id
     */
    async liveSnapshot(id) {
      const [row, recentEvents, activeAnomalies] = await Promise.all([
        gyms.findWithLiveFigures(id),
        events.recent({ limit: GYM_SNAPSHOT_EVENTS, gymId: id }),
        anomalies.activeForGym(id),
      ]);
      if (!row) {
        throw new NotFoundError('Gym not found');
      }
      const {
        occupancy: current,
        revenue_today: revenueToday,
        payments_today: paymentsToday,
        ...gym
      } = row;
      const pct = capacityPct(current, gym.capacity);
      return {
        gym,
        occupancy: { current, capacity_pct: pct, level: occupancyLevel(pct) },
        revenue: { today: revenueToday, payments: paymentsToday },
        recent_events: recentEvents,
        active_anomalies: activeAnomalies,
        as_of: new Date().toISOString(),
      };
    },

    /** Network-wide totals and the busiest gym. */
    async summary() {
      const [rows, counts] = await Promise.all([
        gyms.listWithLiveStats(),
        anomalies.activeCounts(),
      ]);
      let busiest = null;
      for (const row of rows) {
        const pct = capacityPct(row.current_occupancy, row.capacity);
        if (!busiest || pct > busiest.capacity_pct) {
          busiest = { id: row.id, name: row.name, capacity_pct: pct };
        }
      }
      return {
        total_checked_in: rows.reduce((sum, row) => sum + row.current_occupancy, 0),
        total_capacity: rows.reduce((sum, row) => sum + row.capacity, 0),
        total_today_revenue: rows.reduce((sum, row) => sum + row.today_revenue, 0),
        total_today_payments: rows.reduce((sum, row) => sum + row.today_payments, 0),
        active_anomalies: counts.critical + counts.warning,
        anomalies_by_severity: counts,
        busiest_gym: busiest,
      };
    },

    /** @param {{ limit: number, gymId?: string }} options */
    recentEvents(options) {
      return events.recent(options);
    },

    /**
     * Heatmap, revenue by plan, churn risk and new-versus-renewal mix for one gym.
     *
     * @param {string} id
     * @param {'7d' | '30d' | '90d'} dateRange Applies to revenue by plan and new versus renewal.
     */
    async gymAnalytics(id, dateRange) {
      const days = DATE_RANGE_DAYS[dateRange];
      const [heatmap, salesMix, churn] = await Promise.all([
        analytics.heatmap(id),
        analytics.salesMix(id, days),
        analytics.churnRisk(id, CHURN_RISK_RULE.highFromDays, CHURN_RISK_RULE.panelLimit),
      ]);
      // Any row proves the gym exists; only an all-empty result needs the extra lookup that
      // tells an unknown id (404) apart from a gym with no activity yet.
      if (heatmap.length === 0 && salesMix.length === 0 && churn.length === 0) {
        await requireGym(id);
      }

      const revenueByPlan = PLAN_TYPES.map((planType) => {
        const rows = salesMix.filter((row) => row.plan_type === planType);
        return {
          plan_type: planType,
          total: rows.reduce((sum, row) => sum + row.total, 0),
          count: rows.reduce((sum, row) => sum + row.count, 0),
        };
      });
      const sold = (/** @type {'new' | 'renewal'} */ type) =>
        salesMix
          .filter((row) => row.payment_type === type)
          .reduce((sum, row) => sum + row.count, 0);
      const newSales = sold('new');
      const renewals = sold('renewal');
      const totalSales = newSales + renewals;
      const share = (/** @type {number} */ count) =>
        totalSales === 0 ? 0 : Math.round((count / totalSales) * 1000) / 10;

      return {
        gym_id: id,
        date_range: dateRange,
        heatmap,
        revenue_by_plan: revenueByPlan,
        churn_risk: {
          total: churn[0]?.total ?? 0,
          members: churn.map(({ total: _total, ...member }) => ({
            ...member,
            risk_level: churnRiskLevel(member.days_since) ?? 'HIGH',
          })),
        },
        new_vs_renewal: {
          new: newSales,
          renewal: renewals,
          new_pct: share(newSales),
          renewal_pct: share(renewals),
        },
        as_of: new Date().toISOString(),
      };
    },

    crossGymRevenue() {
      return analytics.crossGymRevenue();
    },
  };
}
