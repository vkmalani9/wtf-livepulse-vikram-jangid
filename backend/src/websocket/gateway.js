import pg from 'pg';
import { BUSINESS_TIME_ZONE, capacityPct } from '@livepulse/contracts';
import { REALTIME_TIMINGS, ServerMessage } from '@livepulse/contracts/realtime';
import { retryWithBackoff } from '../platform/retry.js';
import { envelope, resyncRequiredMessage } from './messages.js';

const CHANNEL = 'livepulse_events';

/**
 * @typedef {object} OutboxNotification Compact payload published by `trg_activity_notify`.
 * @property {number} id
 * @property {'CHECKIN' | 'CHECKOUT' | 'PAYMENT' | 'ANOMALY_DETECTED' | 'ANOMALY_RESOLVED' | 'ANOMALY_DISMISSED'} type
 * @property {string} gym_id
 * @property {string | null} member_id
 * @property {string} ref_id
 * @property {number | null} amount
 * @property {string | null} plan_type
 * @property {string} occurred_at
 */

/**
 * Bridges the database outbox to WebSocket clients.
 *
 * A dedicated connection LISTENs on `livepulse_events`. Notifications are coalesced for up to
 * 100 ms (or 200 items) and enriched per batch: member names, occupancy and today's revenue are
 * each fetched with one grouped query for the whole batch, never per event. Occupancy and
 * revenue are absolute values read at emission time, so a client that misses a message is
 * corrected by the next one. Every message is validated against the shared contract before it
 * is sent.
 *
 * @param {object} deps
 * @param {string} deps.connectionString
 * @param {import('pino').Logger} deps.logger
 * @param {import('./server.js').RealtimeServer} deps.realtime
 * @param {ReturnType<typeof import('../repositories/gymsRepository.js').createGymsRepository>} deps.gyms
 * @param {ReturnType<typeof import('../repositories/eventsRepository.js').createEventsRepository>} deps.events
 * @param {ReturnType<typeof import('../repositories/anomaliesRepository.js').createAnomaliesRepository>} deps.anomalies
 * @param {import('../platform/metrics.js').Metrics} [deps.metrics]
 */
export function createEventGateway({
  connectionString,
  logger,
  realtime,
  gyms,
  events,
  anomalies,
  metrics,
}) {
  /** @type {pg.Client | null} */
  let client = null;
  let listening = false;
  let stopped = false;
  let latestEventId = 0;
  /** @type {OutboxNotification[]} */
  let buffer = [];
  /** Receipt time of the oldest notification in the current buffer. */
  let oldestReceivedAt = 0;
  /** @type {NodeJS.Timeout | null} */
  let flushTimer = null;
  /** @type {Map<string, { name: string, capacity: number }>} */
  const gymDirectory = new Map();

  const loadGymDirectory = async () => {
    for (const gym of await gyms.directory()) {
      gymDirectory.set(gym.id, { name: gym.name, capacity: gym.capacity });
    }
  };

  /** @param {OutboxNotification[]} batch */
  const enrich = async (batch) => {
    const feed = batch.filter((item) => ['CHECKIN', 'CHECKOUT', 'PAYMENT'].includes(item.type));
    const occupancyGyms = [
      ...new Set(feed.filter((item) => item.type !== 'PAYMENT').map((item) => item.gym_id)),
    ];
    const revenueGyms = [
      ...new Set(feed.filter((item) => item.type === 'PAYMENT').map((item) => item.gym_id)),
    ];
    const memberIds = [...new Set(feed.map((item) => item.member_id).filter((id) => id !== null))];
    const detectedIds = batch
      .filter((item) => item.type === 'ANOMALY_DETECTED')
      .map((item) => item.ref_id);

    if (batch.some((item) => !gymDirectory.has(item.gym_id))) {
      await loadGymDirectory();
    }
    const [occupancy, revenue, names, detected] = await Promise.all([
      occupancyGyms.length ? gyms.occupancyFor(occupancyGyms) : new Map(),
      revenueGyms.length ? gyms.todayRevenueFor(revenueGyms) : new Map(),
      events.memberNames(/** @type {string[]} */ (memberIds)),
      anomalies.byIds(detectedIds),
    ]);
    const anomalyById = new Map(detected.map((row) => [row.id, row]));

    /** @type {object[]} */
    const messages = [];
    for (const item of batch) {
      const gym = gymDirectory.get(item.gym_id);
      const gymName = gym?.name ?? 'Unknown location';
      const memberName = (item.member_id && names.get(item.member_id)) || 'Member';
      switch (item.type) {
        case 'CHECKIN':
        case 'CHECKOUT': {
          const current = occupancy.get(item.gym_id) ?? 0;
          messages.push(
            envelope(
              item.type === 'CHECKIN' ? 'CHECKIN_EVENT' : 'CHECKOUT_EVENT',
              {
                gym_id: item.gym_id,
                gym_name: gymName,
                member_name: memberName,
                timestamp: item.occurred_at,
                current_occupancy: current,
                capacity_pct: capacityPct(current, gym?.capacity ?? 0),
              },
              item.id,
            ),
          );
          break;
        }
        case 'PAYMENT':
          messages.push(
            envelope(
              'PAYMENT_EVENT',
              {
                gym_id: item.gym_id,
                gym_name: gymName,
                amount: item.amount,
                plan_type: item.plan_type,
                member_name: memberName,
                today_total: revenue.get(item.gym_id) ?? 0,
                timestamp: item.occurred_at,
              },
              item.id,
            ),
          );
          break;
        case 'ANOMALY_DETECTED': {
          const anomaly = anomalyById.get(item.ref_id);
          if (anomaly) {
            messages.push(
              envelope(
                'ANOMALY_DETECTED',
                {
                  anomaly_id: anomaly.id,
                  gym_id: anomaly.gym_id,
                  gym_name: anomaly.gym_name,
                  anomaly_type: anomaly.type,
                  severity: anomaly.severity,
                  message: anomaly.message,
                  detected_at: new Date(anomaly.detected_at).toISOString(),
                },
                item.id,
              ),
            );
          }
          break;
        }
        case 'ANOMALY_RESOLVED':
          messages.push(
            envelope(
              'ANOMALY_RESOLVED',
              { anomaly_id: item.ref_id, gym_id: item.gym_id, resolved_at: item.occurred_at },
              item.id,
            ),
          );
          break;
        case 'ANOMALY_DISMISSED':
          messages.push(
            envelope(
              'ANOMALY_DISMISSED',
              { anomaly_id: item.ref_id, gym_id: item.gym_id },
              item.id,
            ),
          );
          break;
        default:
          break;
      }
    }

    return messages.filter((message) => {
      const result = ServerMessage.safeParse(message);
      if (!result.success) {
        logger.warn({ issues: result.error.issues, message }, 'dropped invalid realtime message');
      }
      return result.success;
    });
  };

  const flush = async () => {
    flushTimer = null;
    const batch = buffer;
    const receivedAt = oldestReceivedAt;
    buffer = [];
    if (batch.length === 0) {
      return;
    }
    try {
      const startedAt = performance.now();
      const messages = await enrich(batch);
      realtime.broadcast(messages);
      metrics?.countBroadcast(messages);
      metrics?.observeRealtimeLag((performance.now() - receivedAt) / 1e3);
      logger.debug(
        {
          batchSize: batch.length,
          sent: messages.length,
          durationMs: Math.round(performance.now() - startedAt),
        },
        'realtime batch broadcast',
      );
    } catch (error) {
      logger.error({ err: error, batchSize: batch.length }, 'realtime batch failed');
      realtime.broadcast([resyncRequiredMessage('live update batch could not be delivered')]);
    }
  };

  /** @param {import('pg').Notification} notification */
  const onNotification = (notification) => {
    if (notification.channel !== CHANNEL || !notification.payload) {
      return;
    }
    try {
      /** @type {OutboxNotification} */
      const item = JSON.parse(notification.payload);
      latestEventId = Math.max(latestEventId, item.id);
      if (buffer.length === 0) {
        oldestReceivedAt = performance.now();
      }
      buffer.push(item);
    } catch (error) {
      logger.warn({ err: error }, 'ignored malformed outbox notification');
      return;
    }
    if (buffer.length >= REALTIME_TIMINGS.coalesceMaxItems) {
      if (flushTimer) clearTimeout(flushTimer);
      void flush();
    } else if (!flushTimer) {
      flushTimer = setTimeout(() => void flush(), REALTIME_TIMINGS.coalesceWindowMs);
    }
  };

  const connect = async () => {
    const next = new pg.Client({ connectionString, options: `-c TimeZone=${BUSINESS_TIME_ZONE}` });
    next.on('notification', onNotification);
    next.on('error', (error) => handleLost(error));
    next.on('end', () => handleLost(new Error('listener connection ended')));
    await next.connect();
    await next.query(`LISTEN ${CHANNEL}`);
    client = next;
    listening = true;
  };

  let reconnecting = false;
  /** @param {Error} error */
  const handleLost = (error) => {
    if (stopped || reconnecting) {
      return;
    }
    reconnecting = true;
    listening = false;
    const lost = client;
    client = null;
    if (lost) {
      // A dropped connection can emit further 'error' events after this one; with no listener
      // attached, Node treats them as unhandled and terminates the process. Keep a sink
      // attached and release the client.
      lost.removeAllListeners();
      lost.on('error', () => undefined);
      lost.end().catch(() => undefined);
    }
    logger.warn({ err: error }, 'realtime listener lost, reconnecting');
    retryWithBackoff(connect, {
      attempts: Number.POSITIVE_INFINITY,
      baseDelayMs: 500,
      maxDelayMs: 15_000,
      onRetry: ({ attempt, delayMs }) =>
        logger.warn({ attempt, delayMs }, 'realtime listener retry'),
    })
      .then(() => {
        logger.info('realtime listener restored');
        // Notifications published while disconnected are lost; clients refetch state.
        realtime.broadcast([resyncRequiredMessage('live stream reconnected')]);
      })
      .catch((retryError) =>
        logger.error({ err: retryError }, 'realtime listener could not reconnect'),
      )
      .finally(() => {
        reconnecting = false;
      });
  };

  return {
    async start() {
      latestEventId = await events.latestId();
      await loadGymDirectory();
      await connect();
      logger.info({ channel: CHANNEL }, 'realtime gateway listening');
    },

    latestEventId: () => latestEventId,

    readinessCheck: async () => {
      if (!listening) {
        throw new Error('realtime listener not connected');
      }
    },

    async stop() {
      stopped = true;
      if (flushTimer) clearTimeout(flushTimer);
      if (client) {
        client.removeAllListeners();
        await client.end().catch(() => undefined);
      }
      listening = false;
    },
  };
}
