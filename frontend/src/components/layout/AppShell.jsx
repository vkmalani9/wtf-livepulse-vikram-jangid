import { Outlet } from 'react-router-dom';
import { useThemeSync } from '../../design-system/index.js';
import { Sidebar } from './Sidebar.jsx';
import { Topbar } from './Topbar.jsx';
import styles from './AppShell.module.css';

/** Unread anomaly count; wired to the anomaly store when the anomaly module lands. */
const UNREAD_ANOMALIES = 0;

/** Application frame: left navigation, sticky top bar and the routed page. */
export function AppShell() {
  useThemeSync();
  return (
    <div className={styles.shell}>
      <a className={styles.skipLink} href="#main-content">
        Skip to content
      </a>
      <Sidebar unreadAnomalies={UNREAD_ANOMALIES} />
      <div className={styles.workspace}>
        <Topbar unreadAnomalies={UNREAD_ANOMALIES} />
        <main id="main-content" className={styles.content}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
