import { lazy } from 'react';

/*
 * Code-split pages. The live dashboard is the landing page and ships in the entry bundle; the
 * others load on demand. Each loader is memoised, so a prefetch and the later render share one
 * request, and a failed prefetch is retried on the next attempt.
 */

/** @param {() => Promise<any>} load */
function memoise(load) {
  /** @type {Promise<any> | null} */
  let pending = null;
  return () => {
    pending ??= load().catch((error) => {
      pending = null;
      throw error;
    });
    return pending;
  };
}

const loaders = {
  '/anomalies': memoise(() => import('../pages/AnomaliesPage.jsx')),
  '/analytics': memoise(() => import('../pages/AnalyticsPage.jsx')),
  '/simulator': memoise(() => import('../pages/SimulatorPage.jsx')),
};

export const AnomaliesPage = lazy(() =>
  loaders['/anomalies']().then((module) => ({ default: module.AnomaliesPage })),
);
export const AnalyticsPage = lazy(() =>
  loaders['/analytics']().then((module) => ({ default: module.AnalyticsPage })),
);
export const SimulatorPage = lazy(() =>
  loaders['/simulator']().then((module) => ({ default: module.SimulatorPage })),
);

/**
 * Starts loading a page's code ahead of navigation. Unknown paths are ignored.
 *
 * @param {string} path
 */
export function prefetchRoute(path) {
  const load = loaders[/** @type {keyof typeof loaders} */ (path)];
  load?.().catch(() => undefined);
}

let prefetchScheduled = false;

/** Loads every code-split page once the browser is idle. Runs at most once per page load. */
export function prefetchAllRoutesWhenIdle() {
  if (prefetchScheduled) {
    return;
  }
  prefetchScheduled = true;
  const run = () => Object.keys(loaders).forEach(prefetchRoute);
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 4_000 });
  } else {
    window.setTimeout(run, 1_500);
  }
}
