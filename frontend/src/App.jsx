import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell.jsx';
import { Skeleton } from './design-system/index.js';
import { AnomaliesPage } from './pages/AnomaliesPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { SimulatorPage } from './pages/SimulatorPage.jsx';

/** Analytics carries the charting library, so it loads on first visit rather than up front. */
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage.jsx').then((module) => ({ default: module.AnalyticsPage })),
);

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

const pageFallback = <Skeleton height={480} radius="14px" />;

/** Top-level routes. Every page renders inside the command-centre shell. */
export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="anomalies" element={<AnomaliesPage />} />
        <Route
          path="analytics"
          element={
            <Suspense fallback={pageFallback}>
              <AnalyticsPage />
            </Suspense>
          }
        />
        <Route path="simulator" element={<SimulatorPage />} />
        {DesignGallery ? (
          <Route
            path="__design"
            element={
              <Suspense fallback={pageFallback}>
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
