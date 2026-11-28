import styles from './Card.module.css';

/**
 * Surface container for a dashboard panel.
 *
 * @param {import('react').HTMLAttributes<HTMLElement> & { as?: 'section' | 'article' | 'div', padded?: boolean }} props
 */
export function Card({ as: Element = 'section', padded = true, className, children, ...rest }) {
  return (
    <Element
      className={[styles.card, padded ? styles.padded : '', className].filter(Boolean).join(' ')}
      {...rest}
    >
      {children}
    </Element>
  );
}

/**
 * Panel heading with optional eyebrow, supporting text and right-aligned actions.
 *
 * @param {{
 *   title: import('react').ReactNode,
 *   eyebrow?: import('react').ReactNode,
 *   description?: import('react').ReactNode,
 *   icon?: import('react').ReactNode,
 *   actions?: import('react').ReactNode,
 *   id?: string,
 * }} props
 */
export function CardHeader({ title, eyebrow, description, icon, actions, id }) {
  return (
    <header className={styles.header}>
      <div className={styles.heading}>
        {icon ? (
          <span className={styles.headerIcon} aria-hidden="true">
            {icon}
          </span>
        ) : null}
        <div>
          {eyebrow ? <p className={styles.eyebrow}>{eyebrow}</p> : null}
          <h2 className={styles.title} id={id}>
            {title}
          </h2>
          {description ? <p className={styles.description}>{description}</p> : null}
        </div>
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </header>
  );
}
