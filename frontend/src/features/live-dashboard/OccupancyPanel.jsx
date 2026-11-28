import { Gauge } from 'lucide-react';
import { CAPACITY_BREACH_RULE, formatCount, formatPct, occupancyLevel } from '@livepulse/contracts';
import {
  AnimatedNumber,
  Badge,
  CapacityBar,
  Card,
  CardHeader,
  LiveIndicator,
  Skeleton,
} from '../../design-system/index.js';
import styles from './OccupancyPanel.module.css';

const LEVEL_COPY = {
  normal: { tone: 'normal', label: 'Comfortable' },
  elevated: { tone: 'elevated', label: 'Busy' },
  critical: { tone: 'critical', label: 'Near capacity' },
};

/**
 * Live occupancy for the selected gym: absolute count, share of capacity, and the colour band
 * (green < 60 %, yellow 60–85 %, red > 85 %).
 *
 * @param {{
 *   gym: import('./model.js').SelectedGym | null,
 *   loading: boolean,
 *   connection: 'live' | 'connecting' | 'offline',
 * }} props
 */
export function OccupancyPanel({ gym, loading, connection }) {
  const level = gym ? occupancyLevel(gym.pct) : 'normal';
  const copy = LEVEL_COPY[level];
  return (
    <Card className={styles.panel} aria-labelledby="occupancy-title" aria-busy={loading}>
      <CardHeader
        id="occupancy-title"
        icon={<Gauge />}
        eyebrow="Selected location"
        title="Live occupancy"
        actions={<LiveIndicator status={connection} />}
      />
      {loading || !gym ? (
        <div className={styles.body}>
          <Skeleton width="60%" height={56} />
          <Skeleton height={12} />
          <Skeleton width="40%" height={12} />
        </div>
      ) : (
        <div className={styles.body}>
          <div className={styles.figure}>
            <span className={`${styles.count} ${styles[level]}`} data-testid="occupancy-count">
              <AnimatedNumber value={gym.occupancy} format={formatCount} />
            </span>
            <span className={styles.capacity}>/ {formatCount(gym.capacity)} members</span>
          </div>
          <div className={styles.meta}>
            <span className={`${styles.pct} ${styles[level]}`} data-testid="occupancy-pct">
              <AnimatedNumber value={gym.pct} format={formatPct} />
            </span>
            <Badge tone={copy.tone} dot>
              {copy.label}
            </Badge>
          </div>
          <CapacityBar
            pct={gym.pct}
            size="lg"
            showTicks
            label={`${gym.name} occupancy ${formatPct(gym.pct)} of capacity`}
          />
          <div className={styles.scale} aria-hidden="true">
            <span>0%</span>
            <span className={styles.scaleMark} style={{ left: '60%' }}>
              60
            </span>
            <span className={styles.scaleMark} style={{ left: '85%' }}>
              85
            </span>
            <span
              className={`${styles.scaleMark} ${styles.breach}`}
              style={{ left: `${CAPACITY_BREACH_RULE.triggerAbovePct}%` }}
            >
              Breach
            </span>
          </div>
        </div>
      )}
    </Card>
  );
}
