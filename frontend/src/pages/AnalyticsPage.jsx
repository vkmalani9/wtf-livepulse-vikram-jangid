import { BarChart3, CalendarClock, PieChart, Trophy, UserMinus } from 'lucide-react';
import { ModulePlaceholder } from './ModulePlaceholder.jsx';

const PANELS = [
  {
    title: 'Peak hours · last 7 days',
    eyebrow: 'Selected location',
    icon: <CalendarClock />,
    span: 'full',
  },
  { title: 'Revenue by plan', eyebrow: 'Selected location', icon: <BarChart3 /> },
  { title: 'New vs renewal', eyebrow: 'Last 30 days', icon: <PieChart /> },
  { title: 'Churn risk', eyebrow: 'Active members, 45+ days absent', icon: <UserMinus /> },
  { title: 'Cross-gym revenue', eyebrow: 'Last 30 days, ranked', icon: <Trophy /> },
];

/** Analytics route: peak hours, revenue mix, churn risk and cross-gym ranking. */
export function AnalyticsPage() {
  return <ModulePlaceholder panels={PANELS} />;
}
