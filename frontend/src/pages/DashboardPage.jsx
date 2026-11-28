import { DashboardView } from '../features/live-dashboard/DashboardView.jsx';
import { useConnectionStore } from '../store/connection.js';
import { useGymsStore } from '../store/gyms.js';

/**
 * Live Dashboard route. Panels show skeletons until the live data model is available; the
 * model is assembled from the gym, feed and anomaly stores once the data layer is connected.
 */
export function DashboardPage() {
  const connection = useConnectionStore((state) => state.status);
  const selectedGymId = useGymsStore((state) => state.selectedGymId);
  const selectGym = useGymsStore((state) => state.selectGym);
  return (
    <DashboardView
      model={null}
      loading
      connection={connection}
      selectedGymId={selectedGymId}
      onSelectGym={selectGym}
    />
  );
}
