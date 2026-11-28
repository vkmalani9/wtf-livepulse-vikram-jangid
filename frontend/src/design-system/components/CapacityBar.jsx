import {
  OCCUPANCY_LEVEL_THRESHOLDS,
  CAPACITY_BREACH_RULE,
  occupancyLevel,
} from '@livepulse/contracts';
import styles from './CapacityBar.module.css';

/**
 * Horizontal capacity gauge coloured by occupancy level, with tick marks at the 60 % and 85 %
 * colour thresholds and the 90 % breach line.
 *
 * @param {{ pct: number, size?: 'sm' | 'lg', showTicks?: boolean, label: string }} props
 */
export function CapacityBar({ pct, size = 'sm', showTicks = false, label }) {
  const safePct = Number.isFinite(pct) ? Math.max(0, pct) : 0;
  const level = occupancyLevel(safePct);
  return (
    <div
      className={`${styles.track} ${styles[size]}`}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(safePct)}
    >
      <div
        className={`${styles.fill} ${styles[level]}`}
        style={{ width: `${Math.min(100, safePct)}%` }}
      />
      {showTicks ? (
        <>
          <span
            className={styles.tick}
            style={{ left: `${OCCUPANCY_LEVEL_THRESHOLDS.elevatedFromPct}%` }}
          />
          <span
            className={styles.tick}
            style={{ left: `${OCCUPANCY_LEVEL_THRESHOLDS.criticalAbovePct}%` }}
          />
          <span
            className={`${styles.tick} ${styles.breach}`}
            style={{ left: `${CAPACITY_BREACH_RULE.triggerAbovePct}%` }}
          />
        </>
      ) : null}
    </div>
  );
}
