import { Outlet } from 'react-router-dom';
import { useThemeSync } from '../../design-system/index.js';
import { useUnreadAnomalyCount } from '../../hooks/useAnomalies.js';
import { useWebSocket } from '../../hooks/useWebSocket.js';
import { Sidebar } from './Sidebar.jsx';
import { ToastViewport } from './ToastViewport.jsx';
import { Topbar } from './Topbar.jsx';
import styles from './AppShell.module.css';

/**
 * Application frame: left navigation, sticky top bar, the routed page and notifications. The
 * shell owns the live connection, so it stays open while the operator moves between pages.
 */
export function AppShell() {
  useThemeSync();
  useWebSocket();
  const unread = useUnreadAnomalyCount();
  return (
    <div className={styles.shell}>
      <a className={styles.skipLink} href="#main-content">
        Skip to content
      </a>
      <Sidebar unreadAnomalies={unread} />
      <div className={styles.workspace}>
        <Topbar unreadAnomalies={unread} />
        <main id="main-content" className={styles.content}>
          <Outlet />
        </main>
      </div>
      <ToastViewport />
    </div>
  );
}
