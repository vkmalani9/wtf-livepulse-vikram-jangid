import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell.jsx';
import { AnalyticsPage } from './pages/AnalyticsPage.jsx';
import { AnomaliesPage } from './pages/AnomaliesPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';

/** Top-level routes. Every page renders inside the shared command-centre shell. */
export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="anomalies" element={<AnomaliesPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
