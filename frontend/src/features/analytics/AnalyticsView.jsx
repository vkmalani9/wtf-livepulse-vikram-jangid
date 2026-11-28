import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  Button,
  Card,
  PanelBoundary,
  PanelError,
  SegmentedControl,
} from '../../design-system/index.js';
import { useAnalytics } from '../../hooks/useAnalytics.js';
import { useGymsStore } from '../../store/gyms.js';
import { shortGymName } from '../live-dashboard/model.js';
import { ChurnRiskTable } from './ChurnRiskTable.jsx';
import { CrossGymChart } from './CrossGymChart.jsx';
import { NewVsRenewalDonut } from './NewVsRenewalDonut.jsx';
import { PeakHeatmap } from './PeakHeatmap.jsx';
import { RevenueByPlanChart } from './RevenueByPlanChart.jsx';
import styles from './AnalyticsView.module.css';

const RANGES = [
  { value: /** @type {const} */ ('7d'), label: '7 days' },
  { value: /** @type {const} */ ('30d'), label: '30 days' },
  { value: /** @type {const} */ ('90d'), label: '90 days' },
];

/**
 * Analytics for the location chosen in the top bar. The date range applies to revenue by plan
 * and the new-versus-renewal mix; the heatmap always covers the last 7 days, churn is defined
 * by 45 days of absence, and the cross-gym ranking covers the last 30 days.
 */
export function AnalyticsView() {
  const selectedGymId = useGymsStore((state) => state.selectedGymId);
  const gym = useGymsStore((state) =>
    state.gyms.find((candidate) => candidate.id === state.selectedGymId),
  );
  const [dateRange, setDateRange] = useState(/** @type {'7d' | '30d' | '90d'} */ ('30d'));
  const { status, data, crossGym, error, reload } = useAnalytics(selectedGymId, dateRange);
  const loading = status === 'loading' && !data;
  const rangeLabel = RANGES.find((range) => range.value === dateRange)?.label ?? '';

  return (
    <div className={styles.layout}>
      <div className={styles.toolbar}>
        <div>
          <p className={styles.eyebrow}>Location</p>
          <p className={styles.location}>
            {gym ? `${shortGymName(gym.name)} · ${gym.city}` : 'Loading…'}
          </p>
        </div>
        <div className={styles.controls}>
          <SegmentedControl
            label="Date range"
            options={RANGES}
            value={dateRange}
            onChange={setDateRange}
          />
          <Button variant="secondary" size="sm" icon={<RefreshCw />} onClick={reload}>
            Refresh
          </Button>
        </div>
      </div>

      {status === 'error' && !data ? (
        <Card>
          <PanelError message={error ?? 'Analytics could not be loaded.'} onRetry={reload} />
        </Card>
      ) : (
        <>
          <PanelBoundary title="Peak hours">
            <PeakHeatmap cells={data?.heatmap ?? []} loading={loading} />
          </PanelBoundary>
          <div className={styles.row}>
            <PanelBoundary title="Revenue by plan">
              <RevenueByPlanChart
                rows={data?.revenue_by_plan ?? []}
                rangeLabel={rangeLabel}
                loading={loading}
              />
            </PanelBoundary>
            <PanelBoundary title="New vs renewal">
              <NewVsRenewalDonut
                mix={data?.new_vs_renewal ?? null}
                rangeLabel={rangeLabel}
                loading={loading}
              />
            </PanelBoundary>
          </div>
          <div className={styles.row}>
            <PanelBoundary title="Churn risk">
              <ChurnRiskTable churn={data?.churn_risk ?? null} loading={loading} />
            </PanelBoundary>
            <PanelBoundary title="Cross-gym revenue">
              <CrossGymChart rows={crossGym} selectedGymId={selectedGymId} loading={loading} />
            </PanelBoundary>
          </div>
        </>
      )}
    </div>
  );
}
