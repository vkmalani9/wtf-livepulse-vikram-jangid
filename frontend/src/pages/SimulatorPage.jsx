import { Gauge, SlidersHorizontal } from 'lucide-react';
import { ModulePlaceholder } from './ModulePlaceholder.jsx';

const PANELS = [
  {
    title: 'Simulation engine',
    eyebrow: 'Start · pause · speed · reset',
    icon: <SlidersHorizontal />,
  },
  { title: 'Engine status', eyebrow: 'Live throughput', icon: <Gauge /> },
];

/** Simulator Controls route. */
export function SimulatorPage() {
  return <ModulePlaceholder panels={PANELS} />;
}
