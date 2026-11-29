import { NavLink } from 'react-router-dom';
import { prefetchRoute } from '../../app/pages.js';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { CountBadge, LiveIndicator } from '../../design-system/index.js';
import { NAV_SECTIONS, ROUTES } from '../../app/routes.js';
import { useConnectionStore } from '../../store/connection.js';
import { useUiStore } from '../../store/ui.js';
import { BrandMark } from './BrandMark.jsx';
import styles from './Sidebar.module.css';

/**
 * Primary navigation. Collapses to an icon rail; labels move into tooltips and accessible names.
 *
 * @param {{ unreadAnomalies: number }} props
 */
export function Sidebar({ unreadAnomalies }) {
  const collapsed = useUiStore((state) => state.sidebarCollapsed);
  const toggleSidebar = useUiStore((state) => state.toggleSidebar);
  const connection = useConnectionStore((state) => state.status);

  return (
    <aside className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''}`}>
      <div className={styles.brandRow}>
        <BrandMark collapsed={collapsed} />
      </div>

      <nav aria-label="Primary" className={styles.nav}>
        {NAV_SECTIONS.map((section) => (
          <div key={section.id} className={styles.section}>
            {collapsed ? (
              <span className={styles.sectionRule} aria-hidden="true" />
            ) : (
              <p className={styles.sectionLabel}>{section.label}</p>
            )}
            <ul className={styles.list}>
              {ROUTES.filter((route) => route.section === section.id).map((route) => {
                const Icon = route.icon;
                const badge =
                  route.path === '/anomalies' ? (
                    <CountBadge
                      count={unreadAnomalies}
                      label={`${unreadAnomalies} unread anomalies`}
                      testId="nav-anomaly-badge"
                    />
                  ) : null;
                return (
                  <li key={route.path}>
                    <NavLink
                      to={route.path}
                      end={route.end}
                      onPointerEnter={() => prefetchRoute(route.path)}
                      onFocus={() => prefetchRoute(route.path)}
                      title={collapsed ? route.label : undefined}
                      aria-label={collapsed ? route.label : undefined}
                      className={({ isActive }) =>
                        `${styles.link} ${isActive ? styles.active : ''}`
                      }
                    >
                      <Icon className={styles.linkIcon} aria-hidden="true" />
                      {collapsed ? null : <span className={styles.linkLabel}>{route.label}</span>}
                      {badge ? <span className={styles.linkBadge}>{badge}</span> : null}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={styles.footer}>
        {collapsed ? (
          <LiveIndicator status={connection} compact />
        ) : (
          <div className={styles.statusCard}>
            <span className={styles.statusTitle}>Real-time stream</span>
            <LiveIndicator status={connection} />
          </div>
        )}
        <button
          type="button"
          className={styles.collapse}
          onClick={toggleSidebar}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
        >
          {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
          {collapsed ? null : <span>Collapse</span>}
        </button>
      </div>
    </aside>
  );
}
