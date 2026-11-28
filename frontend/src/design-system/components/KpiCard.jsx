import { Card } from './Card.jsx';
import { Skeleton } from './Skeleton.jsx';
import styles from './KpiCard.module.css';

/**
 * Headline metric tile: label, large value, and a supporting line. `accent` draws the brand
 * edge on the tile that matters most in a row.
 *
 * @param {{
 *   label: string,
 *   value: import('react').ReactNode,
 *   icon?: import('react').ReactNode,
 *   footer?: import('react').ReactNode,
 *   trailing?: import('react').ReactNode,
 *   loading?: boolean,
 *   accent?: boolean,
 * }} props
 */
export function KpiCard({ label, value, icon, footer, trailing, loading = false, accent = false }) {
  return (
    <Card
      as="article"
      className={`${styles.kpi} ${accent ? styles.accent : ''}`}
      aria-busy={loading}
    >
      <div className={styles.top}>
        <span className={styles.label}>{label}</span>
        {icon ? (
          <span className={styles.icon} aria-hidden="true">
            {icon}
          </span>
        ) : null}
      </div>
      {loading ? (
        <>
          <Skeleton width="55%" height={36} />
          <Skeleton width="75%" height={12} />
        </>
      ) : (
        <>
          <div className={styles.valueRow}>
            <div className={styles.value}>{value}</div>
            {trailing ? <div className={styles.trailing}>{trailing}</div> : null}
          </div>
          {footer ? <div className={styles.footer}>{footer}</div> : null}
        </>
      )}
    </Card>
  );
}
