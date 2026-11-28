import { Flame, IndianRupee, ShieldAlert, Users } from 'lucide-react';
import {
  capacityPct,
  formatCount,
  formatINR,
  formatPct,
  occupancyLevel,
} from '@livepulse/contracts';
import { AnimatedNumber, Badge, KpiCard } from '../../design-system/index.js';
import { shortGymName } from './model.js';
import styles from './SummaryStrip.module.css';

const LEVEL_TONE = { normal: 'normal', elevated: 'elevated', critical: 'critical' };

/**
 * All-gym headline metrics: the chain's pulse at a glance, independent of the selected gym.
 *
 * @param {{ summary: import('./model.js').DashboardSummary | null, loading: boolean }} props
 */
export function SummaryStrip({ summary, loading }) {
  const networkPct = summary ? capacityPct(summary.totalCheckedIn, summary.totalCapacity) : 0;
  const anomalies = summary?.activeAnomalies ?? { critical: 0, warning: 0 };
  const totalAnomalies = anomalies.critical + anomalies.warning;

  return (
    <section className={styles.strip} aria-label="All-gym summary" data-testid="summary-strip">
      <KpiCard
        label="Members inside now"
        icon={<Users />}
        loading={loading}
        accent
        value={<AnimatedNumber value={summary?.totalCheckedIn} format={formatCount} />}
        footer={
          <span>
            {formatPct(networkPct)} of {formatCount(summary?.totalCapacity)} network capacity
          </span>
        }
      />
      <KpiCard
        label="Revenue today · all gyms"
        icon={<IndianRupee />}
        loading={loading}
        value={
          <AnimatedNumber value={summary?.todayRevenue} format={(value) => formatINR(value)} />
        }
        footer={<span>{formatCount(summary?.todayPayments)} memberships sold today</span>}
      />
      <KpiCard
        label="Active anomalies"
        icon={<ShieldAlert />}
        loading={loading}
        value={<AnimatedNumber value={totalAnomalies} format={formatCount} />}
        trailing={
          totalAnomalies === 0 ? (
            <Badge tone="normal" dot>
              All clear
            </Badge>
          ) : null
        }
        footer={
          <span className={styles.split}>
            <Badge tone="critical">{anomalies.critical} critical</Badge>
            <Badge tone="elevated">{anomalies.warning} warning</Badge>
          </span>
        }
      />
      <KpiCard
        label="Busiest right now"
        icon={<Flame />}
        loading={loading}
        value={
          <span className={styles.busiest}>
            {summary?.busiestGym ? shortGymName(summary.busiestGym.name) : '—'}
          </span>
        }
        trailing={
          summary?.busiestGym ? (
            <Badge tone={LEVEL_TONE[occupancyLevel(summary.busiestGym.pct)]}>
              {formatPct(summary.busiestGym.pct)}
            </Badge>
          ) : null
        }
        footer={<span>Highest occupancy across the network</span>}
      />
    </section>
  );
}
