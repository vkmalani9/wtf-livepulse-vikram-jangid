import styles from './PageHeader.module.css';

/**
 * Title block shown at the top of every page.
 *
 * @param {{ title: string, subtitle: string }} props
 */
export function PageHeader({ title, subtitle }) {
  return (
    <div className={styles.header}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.subtitle}>{subtitle}</p>
    </div>
  );
}
