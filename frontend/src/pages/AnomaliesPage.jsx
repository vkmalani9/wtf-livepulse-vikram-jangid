import { PanelBoundary } from '../design-system/index.js';
import { AnomalyLog } from '../features/anomalies/AnomalyLog.jsx';

/** Anomaly log route: detection, auto-resolution and dismissal. */
export function AnomaliesPage() {
  return (
    <PanelBoundary title="Anomaly log">
      <AnomalyLog />
    </PanelBoundary>
  );
}
