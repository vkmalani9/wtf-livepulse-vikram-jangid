import { useCallback } from 'react';
import { ApiError, api } from '../lib/api.js';
import { selectUnreadCount, useAnomaliesStore } from '../store/anomalies.js';
import { useGymsStore } from '../store/gyms.js';
import { resync } from '../store/sync.js';
import { useToastStore } from '../store/toasts.js';

/** Unresolved anomalies not yet viewed on the Anomalies page in this browser. */
export function useUnreadAnomalyCount() {
  return useAnomaliesStore(selectUnreadCount);
}

/**
 * Anomaly log state and actions. Dismissal updates the row immediately from the server's
 * response; the ANOMALY_DISMISSED broadcast then keeps every other open client in step.
 */
export function useAnomalies() {
  const items = useAnomaliesStore((state) => state.items);
  const status = useAnomaliesStore((state) => state.status);
  const error = useAnomaliesStore((state) => state.error);
  const markSeen = useAnomaliesStore((state) => state.markSeen);
  const pushToast = useToastStore((state) => state.push);

  const dismiss = useCallback(
    /** @param {string} id */
    async (id) => {
      try {
        const updated = await api.dismissAnomaly(id);
        // The ANOMALY_DISMISSED broadcast may already have applied this change; counts are only
        // adjusted if the row is still active, so they never move twice.
        const current = useAnomaliesStore.getState().items.find((item) => item.id === id);
        if (current?.status === 'active') {
          useAnomaliesStore.getState().update(id, { status: updated.status });
          useGymsStore.getState().adjustAnomalies(current.gym_id, -1);
        }
        pushToast({ tone: 'success', title: 'Warning dismissed', message: updated.message });
      } catch (dismissError) {
        pushToast({
          tone: 'critical',
          title: 'Could not dismiss',
          message:
            dismissError instanceof ApiError
              ? dismissError.message
              : 'The request did not complete.',
        });
        throw dismissError;
      }
    },
    [pushToast],
  );

  return { items, status, error, retry: resync, dismiss, markSeen };
}
