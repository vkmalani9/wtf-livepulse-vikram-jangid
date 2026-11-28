import styles from './LiveIndicator.module.css';

const LABELS = {
  live: 'Live',
  connecting: 'Reconnecting',
  offline: 'Offline',
};

/**
 * Real-time link indicator. Green and pulsing only while the stream is live; amber while
 * reconnecting; red when offline. It never implies freshness the client does not have.
 *
 * @param {{ status: 'live' | 'connecting' | 'offline', compact?: boolean }} props
 */
export function LiveIndicator({ status, compact = false }) {
  return (
    <span
      className={`${styles.indicator} ${styles[status]}`}
      role="status"
      aria-label={`Real-time connection: ${LABELS[status]}`}
      data-status={status}
    >
      <span className={styles.dot} aria-hidden="true" />
      {compact ? null : <span className={styles.label}>{LABELS[status]}</span>}
    </span>
  );
}
