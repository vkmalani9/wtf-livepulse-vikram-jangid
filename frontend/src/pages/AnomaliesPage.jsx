import { ShieldAlert } from 'lucide-react';
import { ModulePlaceholder } from './ModulePlaceholder.jsx';

const PANELS = [
  {
    title: 'Anomaly log',
    eyebrow: 'All locations · last 24 hours',
    icon: <ShieldAlert />,
    span: 'full',
  },
];

/** Anomaly log route: detection, auto-resolution and dismissal. */
export function AnomaliesPage() {
  return <ModulePlaceholder panels={PANELS} />;
}
