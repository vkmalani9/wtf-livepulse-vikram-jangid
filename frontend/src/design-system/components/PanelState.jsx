import { AlertTriangle, Inbox, RotateCw } from 'lucide-react';
import { Button } from './Button.jsx';
import styles from './PanelState.module.css';

/**
 * In-panel error with an optional retry. Failures stay inside the panel that owns them so the
 * rest of the dashboard keeps working.
 *
 * @param {{ title?: string, message: string, onRetry?: () => void }} props
 */
export function PanelError({ title = 'Unable to load this panel', message, onRetry }) {
  return (
    <div className={`${styles.state} ${styles.error}`} role="alert">
      <AlertTriangle className={styles.icon} aria-hidden="true" />
      <p className={styles.title}>{title}</p>
      <p className={styles.message}>{message}</p>
      {onRetry ? (
        <Button size="sm" variant="secondary" icon={<RotateCw />} onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Explicit empty state, so an empty panel is never mistaken for a broken one.
 *
 * @param {{ title: string, message?: string, icon?: import('react').ReactNode }} props
 */
export function EmptyState({ title, message, icon }) {
  return (
    <div className={styles.state}>
      <span className={styles.icon} aria-hidden="true">
        {icon ?? <Inbox />}
      </span>
      <p className={styles.title}>{title}</p>
      {message ? <p className={styles.message}>{message}</p> : null}
    </div>
  );
}
