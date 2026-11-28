import styles from './Button.module.css';

/**
 * @typedef {'primary' | 'secondary' | 'ghost' | 'danger'} ButtonVariant
 */

/**
 * Action button. `primary` carries the brand red and is reserved for the main action in a view.
 *
 * @param {import('react').ButtonHTMLAttributes<HTMLButtonElement> & {
 *   variant?: ButtonVariant,
 *   size?: 'sm' | 'md',
 *   icon?: import('react').ReactNode,
 * }} props
 */
export function Button({ variant = 'secondary', size = 'md', icon, children, className, ...rest }) {
  const classes = [styles.button, styles[variant], styles[size], className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" className={classes} {...rest}>
      {icon ? (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {children}
    </button>
  );
}

/**
 * Square icon-only button; `label` is required because it is the accessible name.
 *
 * @param {import('react').ButtonHTMLAttributes<HTMLButtonElement> & {
 *   label: string,
 *   icon: import('react').ReactNode,
 * }} props
 */
export function IconButton({ label, icon, className, ...rest }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={[styles.iconButton, className].filter(Boolean).join(' ')}
      {...rest}
    >
      {icon}
    </button>
  );
}
