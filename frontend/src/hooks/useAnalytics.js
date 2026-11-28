import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../lib/api.js';

/**
 * @typedef {object} AnalyticsResult
 * @property {string} key Request the result belongs to (gym, range and reload counter).
 * @property {any} data
 * @property {any[]} crossGym
 * @property {string | null} error
 */

/**
 * Loads analytics for the selected gym and date range, plus the cross-gym ranking.
 *
 * Loading is derived rather than stored: a result belongs to the request key it was fetched
 * for, so whenever the gym, range or reload counter changes the hook reports loading until the
 * matching response arrives. The previous result stays on screen meanwhile, and an in-flight
 * request is aborted when superseded, so a slow response can never overwrite a newer one.
 *
 * @param {string | null} gymId
 * @param {'7d' | '30d' | '90d'} dateRange
 */
export function useAnalytics(gymId, dateRange) {
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState(
    /** @type {AnalyticsResult} */ ({ key: '', data: null, crossGym: [], error: null }),
  );
  const key = `${gymId}|${dateRange}|${reloadKey}`;

  useEffect(() => {
    if (!gymId) {
      return undefined;
    }
    const controller = new AbortController();
    Promise.all([
      api.gymAnalytics(gymId, dateRange, controller.signal),
      api.crossGymRevenue(controller.signal),
    ])
      .then(([data, crossGym]) => setResult({ key, data, crossGym, error: null }))
      .catch((error) => {
        if (controller.signal.aborted) return;
        setResult((previous) => ({
          ...previous,
          key,
          error: error instanceof ApiError ? error.message : 'Analytics could not be loaded.',
        }));
      });
    return () => controller.abort();
  }, [gymId, dateRange, key]);

  const reload = useCallback(() => setReloadKey((value) => value + 1), []);
  const settled = result.key === key;
  return {
    status: !settled ? 'loading' : result.error ? 'error' : 'ready',
    data: result.data,
    crossGym: result.crossGym,
    error: settled ? result.error : null,
    reload,
  };
}
