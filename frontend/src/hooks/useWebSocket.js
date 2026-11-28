import { useEffect } from 'react';
import { createRealtimeConnection } from '../realtime/connection.js';
import { useConnectionStore } from '../store/connection.js';
import { applyServerMessage, resync } from '../store/sync.js';

/**
 * Owns the application's single live connection for as long as the shell is mounted. Data is
 * loaded over REST immediately, so panels fill even before (or without) the live stream; the
 * server's HELLO then triggers a resync that closes any gap.
 */
export function useWebSocket() {
  const setStatus = useConnectionStore((state) => state.setStatus);

  useEffect(() => {
    void resync();
    const connection = createRealtimeConnection({
      onMessage: applyServerMessage,
      onStatus: setStatus,
    });
    connection.start();
    return () => connection.stop();
  }, [setStatus]);

  return useConnectionStore((state) => state.status);
}
