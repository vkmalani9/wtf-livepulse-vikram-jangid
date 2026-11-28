import { Card, PanelBoundary, PanelError } from '../design-system/index.js';
import { DashboardView } from '../features/live-dashboard/DashboardView.jsx';
import { useGymData } from '../hooks/useGymData.js';
import { useConnectionStore } from '../store/connection.js';

/** Live Dashboard route: the operations view, driven entirely by live stores. */
export function DashboardPage() {
  const connection = useConnectionStore((state) => state.status);
  const { model, loading, error, retry, selectedGymId, selectGym } = useGymData();

  if (error && !model) {
    return (
      <Card>
        <PanelError
          title="Live operations data is unavailable"
          message={`${error} The dashboard reconnects automatically; you can also retry now.`}
          onRetry={() => void retry()}
        />
      </Card>
    );
  }

  return (
    <PanelBoundary title="Live dashboard">
      <DashboardView
        model={model}
        loading={loading && !model}
        connection={connection}
        selectedGymId={selectedGymId}
        onSelectGym={selectGym}
      />
    </PanelBoundary>
  );
}
