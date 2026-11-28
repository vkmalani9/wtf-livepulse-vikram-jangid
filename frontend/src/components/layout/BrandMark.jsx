import styles from './BrandMark.module.css';

/**
 * WTF wordmark with the LivePulse product name. The pulse glyph echoes the heartbeat of live
 * operations; brand red marks it as a WTF Gyms product.
 *
 * @param {{ collapsed?: boolean }} props
 */
export function BrandMark({ collapsed = false }) {
  return (
    <div className={styles.brand}>
      <span className={styles.glyph} aria-hidden="true">
        <svg viewBox="0 0 32 32" focusable="false">
          <rect width="32" height="32" rx="8" />
          <path d="M5 17h5l2.5-6 3.5 12 4-15 2.5 9H27" />
        </svg>
      </span>
      {collapsed ? null : (
        <span className={styles.wordmark}>
          <span className={styles.wtf}>WTF</span>
          <span className={styles.product}>LivePulse</span>
        </span>
      )}
    </div>
  );
}
