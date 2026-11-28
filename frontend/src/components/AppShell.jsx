import { NavLink, Outlet } from 'react-router-dom';
import styles from './AppShell.module.css';

const NAV_ITEMS = [
  { to: '/', label: 'Live Dashboard', end: true },
  { to: '/analytics', label: 'Analytics', end: false },
  { to: '/anomalies', label: 'Anomalies', end: false },
];

/** Application frame: brand, primary navigation and the routed page. */
export function AppShell() {
  return (
    <div className={styles.shell}>
      <header className={styles.nav}>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true" />
          <span className={styles.brandName}>
            WTF <strong>LivePulse</strong>
          </span>
        </div>
        <nav aria-label="Primary" className={styles.links}>
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                isActive ? `${styles.link} ${styles.active}` : styles.link
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className={styles.content}>
        <Outlet />
      </main>
    </div>
  );
}
