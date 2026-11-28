import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell.jsx';
import { AnalyticsPage } from './pages/AnalyticsPage.jsx';
import { AnomaliesPage } from './pages/AnomaliesPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { SimulatorPage } from './pages/SimulatorPage.jsx';

/*
 * The design gallery renders every component with representative props for visual review. It
 * is registered only in development builds; Vite removes the branch and the module from
 * production bundles.
 */
const DesignGallery = import.meta.env.DEV
  ? lazy(() =>
      import('./dev/DesignGallery.jsx').then((module) => ({ default: module.DesignGallery })),
    )
  : null;

/** Top-level routes. Every page renders inside the command-centre shell. */
export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="anomalies" element={<AnomaliesPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="simulator" element={<SimulatorPage />} />
        {DesignGallery ? (
          <Route
            path="__design"
            element={
              <Suspense fallback={null}>
                <DesignGallery />
              </Suspense>
            }
          />
        ) : null}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
