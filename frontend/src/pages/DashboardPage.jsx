import { PageHeader } from '../components/PageHeader.jsx';

/** Live operations view: occupancy, revenue, activity feed and the all-gym summary. */
export function DashboardPage() {
  return (
    <PageHeader
      title="Live Dashboard"
      subtitle="Real-time occupancy, revenue and activity across every WTF Gyms location."
    />
  );
}
