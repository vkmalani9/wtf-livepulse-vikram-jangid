import { PanelBoundary } from '../design-system/index.js';
import { SimulatorConsole } from '../features/simulator/SimulatorConsole.jsx';

/** Simulator Controls route. */
export function SimulatorPage() {
  return (
    <PanelBoundary title="Simulator controls">
      <SimulatorConsole />
    </PanelBoundary>
  );
}
