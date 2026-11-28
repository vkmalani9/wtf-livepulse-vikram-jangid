import { useEffect, useState } from 'react';

/**
 * Current time, refreshed on an interval. Used for time-derived display state such as whether a
 * gym is trading now; it never triggers data fetching.
 *
 * @param {number} intervalMs
 */
export function useNow(intervalMs) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}
