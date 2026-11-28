import { Link, useLocation } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { CountBadge, LiveIndicator } from '../../design-system/index.js';
import { routeFor } from '../../app/routes.js';
import { useConnectionStore } from '../../store/connection.js';
import { BusinessClock } from './BusinessClock.jsx';
import { GymSwitcher } from './GymSwitcher.jsx';
import { ThemeSwitcher } from './ThemeSwitcher.jsx';
import styles from './Topbar.module.css';

/**
 * Page heading and global controls: location, clock, stream status, alerts and theme.
 *
 * @param {{ unreadAnomalies: number }} props
 */
export function Topbar({ unreadAnomalies }) {
  const { pathname } = useLocation();
  const route = routeFor(pathname);
  const connection = useConnectionStore((state) => state.status);

  return (
    <header className={styles.topbar}>
      <div className={styles.heading}>
        <h1 className={styles.title}>{route.title}</h1>
        <p className={styles.description}>{route.description}</p>
      </div>
      <div className={styles.controls}>
        <GymSwitcher />
        <BusinessClock />
        <span className={styles.live}>
          <LiveIndicator status={connection} />
        </span>
        <Link
          to="/anomalies"
          className={styles.alerts}
          aria-label={`Anomalies, ${unreadAnomalies} unread`}
          title="Anomalies"
        >
          <Bell aria-hidden="true" />
          <span className={styles.alertsBadge}>
            <CountBadge count={unreadAnomalies} label={`${unreadAnomalies} unread anomalies`} />
          </span>
        </Link>
        <ThemeSwitcher />
      </div>
    </header>
  );
}
