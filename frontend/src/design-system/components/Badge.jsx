import styles from './Badge.module.css';

/**
 * @typedef {'neutral' | 'accent' | 'gold' | 'normal' | 'elevated' | 'critical' | 'info'} BadgeTone
 */

/**
 * Compact label for a status or category. Status tones are always paired with text, so state
 * is never conveyed by colour alone.
 *
 * @param {{ tone?: BadgeTone, dot?: boolean, icon?: import('react').ReactNode, children: import('react').ReactNode }} props
 */
export function Badge({ tone = 'neutral', dot = false, icon, children }) {
  return (
    <span className={`${styles.badge} ${styles[tone]}`}>
      {dot ? <span className={styles.dot} aria-hidden="true" /> : null}
      {icon ? (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {children}
    </span>
  );
}

/**
 * Numeric counter, e.g. unread anomalies in the navigation.
 *
 * @param {{ count: number, label: string, tone?: 'accent' | 'neutral', testId?: string }} props
 */
export function CountBadge({ count, label, tone = 'accent', testId }) {
  if (count <= 0) {
    return null;
  }
  return (
    <span
      className={`${styles.count} ${styles[`count_${tone}`]}`}
      aria-label={label}
      data-testid={testId}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
