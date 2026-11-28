import styles from './Skeleton.module.css';

/**
 * Loading placeholder shaped like the content it stands in for.
 *
 * @param {{ width?: string | number, height?: string | number, radius?: string, className?: string }} props
 */
export function Skeleton({ width = '100%', height = 14, radius, className }) {
  return (
    <span
      className={[styles.skeleton, className].filter(Boolean).join(' ')}
      style={{ width, height, borderRadius: radius }}
      aria-hidden="true"
    />
  );
}

/**
 * Stack of text-line placeholders.
 *
 * @param {{ lines?: number }} props
 */
export function SkeletonLines({ lines = 3 }) {
  return (
    <span className={styles.lines} role="progressbar" aria-label="Loading">
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} width={index === lines - 1 ? '60%' : '100%'} />
      ))}
    </span>
  );
}
