import { useMemo } from 'react';
import { isOpenAt, toBusinessClock } from '@livepulse/contracts';
import { useAnomaliesStore } from '../store/anomalies.js';
import { useFeedStore } from '../store/feed.js';
import { useGymsStore } from '../store/gyms.js';
import { resync } from '../store/sync.js';
import { useNow } from './useNow.js';

const OPEN_STATE_REFRESH_MS = 30_000;

/**
 * Builds the live dashboard view model from the gym, feed and anomaly stores.
 *
 * Network totals and the busiest gym are derived from the same per-gym figures the fleet table
 * shows, so the summary can never disagree with the rows beneath it. Switching gyms is a pure
 * selection change over data already in memory, so every panel updates in the same render.
 */
export function useGymData() {
  const gyms = useGymsStore((state) => state.gyms);
  const gymsStatus = useGymsStore((state) => state.status);
  const gymsError = useGymsStore((state) => state.error);
  const selectedGymId = useGymsStore((state) => state.selectedGymId);
  const selectGym = useGymsStore((state) => state.selectGym);
  const feed = useFeedStore((state) => state.items);
  const anomalies = useAnomaliesStore((state) => state.items);
  const now = useNow(OPEN_STATE_REFRESH_MS);

  const model = useMemo(() => {
    if (gyms.length === 0) {
      return null;
    }
    const selected = gyms.find((gym) => gym.id === selectedGymId) ?? gyms[0];
    const { minuteOfDay } = toBusinessClock(now);
    const active = anomalies.filter((item) => item.status === 'active');
    const busiest = gyms.reduce((top, gym) => (gym.capacity_pct > top.capacity_pct ? gym : top));

    /** @type {import('../features/live-dashboard/model.js').DashboardModel} */
    const dashboard = {
      summary: {
        totalCheckedIn: gyms.reduce((sum, gym) => sum + gym.current_occupancy, 0),
        totalCapacity: gyms.reduce((sum, gym) => sum + gym.capacity, 0),
        todayRevenue: gyms.reduce((sum, gym) => sum + gym.today_revenue, 0),
        todayPayments: gyms.reduce((sum, gym) => sum + gym.today_payments, 0),
        activeAnomalies: {
          critical: active.filter((item) => item.severity === 'critical').length,
          warning: active.filter((item) => item.severity === 'warning').length,
        },
        busiestGym: { id: busiest.id, name: busiest.name, pct: busiest.capacity_pct },
      },
      gym: {
        id: selected.id,
        name: selected.name,
        city: selected.city,
        capacity: selected.capacity,
        opensAt: selected.opens_at,
        closesAt: selected.closes_at,
        openNow: isOpenAt(
          { opensAt: selected.opens_at, closesAt: selected.closes_at },
          minuteOfDay,
        ),
        occupancy: selected.current_occupancy,
        pct: selected.capacity_pct,
        revenueToday: selected.today_revenue,
        paymentsToday: selected.today_payments,
      },
      fleet: gyms.map((gym) => ({
        id: gym.id,
        name: gym.name,
        city: gym.city,
        occupancy: gym.current_occupancy,
        capacity: gym.capacity,
        pct: gym.capacity_pct,
        revenueToday: gym.today_revenue,
        activeAnomalies: gym.active_anomalies,
      })),
      feed,
      gymAlerts: active
        .filter((item) => item.gym_id === selected.id)
        .map((item) => ({
          id: item.id,
          type: item.type,
          severity: item.severity,
          message: item.message,
          detectedAt: item.detected_at,
        })),
    };
    return dashboard;
  }, [gyms, selectedGymId, feed, anomalies, now]);

  return {
    model,
    loading: gymsStatus === 'idle' || gymsStatus === 'loading',
    error: gymsStatus === 'error' ? gymsError : null,
    retry: resync,
    selectedGymId: model?.gym.id ?? null,
    selectGym,
  };
}
