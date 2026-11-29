import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  AnalyticsPage,
  AnomaliesPage,
  SimulatorPage,
  prefetchAllRoutesWhenIdle,
} from './app/pages.js';
import { AppShell } from './components/layout/AppShell.jsx';
import { Skeleton } from './design-system/index.js';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { useConnectionStore } from './store/connection.js';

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
  // Other pages are fetched only once the dashboard is fully up (data shown and the stream
  // live), so their download never competes with the landing page on a slow link.
  const streamLive = useConnectionStore((state) => state.status === 'live');
  useEffect(() => {
    if (streamLive) {
      prefetchAllRoutesWhenIdle();
    }
  }, [streamLive]);

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route
          path="anomalies"
          element={
            <Suspense fallback={pageFallback}>
              <AnomaliesPage />
            </Suspense>
          }
        />
        <Route
          path="analytics"
          element={
            <Suspense fallback={pageFallback}>
              <AnalyticsPage />
            </Suspense>
          }
        />
        <Route
          path="simulator"
          element={
            <Suspense fallback={pageFallback}>
              <SimulatorPage />
            </Suspense>
          }
        />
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
