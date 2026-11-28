import { ActivityFeed } from './ActivityFeed.jsx';
import { FleetPanel } from './FleetPanel.jsx';
import { GymAlertsPanel } from './GymAlertsPanel.jsx';
import { OccupancyPanel } from './OccupancyPanel.jsx';
import { RevenuePanel } from './RevenuePanel.jsx';
import { SummaryStrip } from './SummaryStrip.jsx';
import styles from './DashboardView.module.css';

/**
 * Live operations layout. Reading order follows the operator's questions: how is the whole
 * network doing, how is my selected gym doing, which gym needs attention, what just happened.
 *
 * @param {{
 *   model: import('./model.js').DashboardModel | null,
 *   loading: boolean,
 *   connection: 'live' | 'connecting' | 'offline',
 *   selectedGymId: string | null,
 *   onSelectGym: (id: string) => void,
 * }} props
 */
export function DashboardView({ model, loading, connection, selectedGymId, onSelectGym }) {
  const busy = loading || !model;
  return (
    <div className={styles.layout}>
      <SummaryStrip summary={model?.summary ?? null} loading={busy} />
      <div className={styles.gymRow}>
        <OccupancyPanel gym={model?.gym ?? null} loading={busy} connection={connection} />
        <RevenuePanel gym={model?.gym ?? null} loading={busy} />
        <GymAlertsPanel alerts={model?.gymAlerts ?? []} loading={busy} />
      </div>
      <div className={styles.networkRow}>
        <FleetPanel
          rows={model?.fleet ?? []}
          selectedGymId={selectedGymId}
          onSelect={onSelectGym}
          loading={busy}
        />
        <ActivityFeed items={model?.feed ?? []} loading={busy} />
      </div>
    </div>
  );
}
