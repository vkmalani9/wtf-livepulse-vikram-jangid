import { ANOMALY_TYPE_LABELS, shortGymName } from '../features/live-dashboard/model.js';
import { api } from '../lib/api.js';
import { useAnomaliesStore } from './anomalies.js';
import { useFeedStore } from './feed.js';
import { useGymsStore } from './gyms.js';
import { useSimulatorStore } from './simulator.js';
import { useThroughputStore } from './throughput.js';
import { useToastStore } from './toasts.js';

/**
 * @param {Record<string, any>} event REST activity event.
 * @returns {import('../features/live-dashboard/model.js').FeedItem}
 */
const feedItemFromRest = (event) => ({
  id: event.event_id,
  type: event.type,
  memberName: event.member_name ?? 'Member',
  gymName: event.gym_name,
  amount: event.amount,
  planType: event.plan_type,
  occurredAt: event.occurred_at,
});

/** @param {unknown} error */
const messageOf = (error) => (error instanceof Error ? error.message : 'Something went wrong.');

let resyncInFlight = null;

/**
 * Reloads every live dataset from the API. Called on start-up, after each (re)connection and
 * whenever the server asks clients to resync. Each dataset loads independently, so one failing
 * endpoint leaves the others current. Concurrent calls share one in-flight resync.
 *
 * @returns {Promise<void>}
 */
export function resync() {
  if (!resyncInFlight) {
    resyncInFlight = runResync().finally(() => {
      resyncInFlight = null;
    });
  }
  return resyncInFlight;
}

async function runResync() {
  useGymsStore.getState().setLoading();
  useAnomaliesStore.getState().setLoading();
  const [gyms, anomalies, events, simulator] = await Promise.allSettled([
    api.gyms(),
    api.anomalies(),
    api.recentEvents(),
    api.simulatorStatus(),
  ]);

  if (gyms.status === 'fulfilled') useGymsStore.getState().setGyms(gyms.value);
  else useGymsStore.getState().setError(messageOf(gyms.reason));

  if (anomalies.status === 'fulfilled') useAnomaliesStore.getState().replace(anomalies.value);
  else useAnomaliesStore.getState().setError(messageOf(anomalies.reason));

  if (events.status === 'fulfilled')
    useFeedStore.getState().replace(events.value.map(feedItemFromRest));
  else useFeedStore.getState().setError();

  if (simulator.status === 'fulfilled') {
    const state = simulator.value;
    useSimulatorStore.getState().set({
      status: state.status,
      speed: state.speed,
      startedAt: state.started_at,
      lastError: state.last_error,
    });
  }
}

/**
 * Applies one live message to the stores. Occupancy and revenue carry absolute values, so
 * applying a message is idempotent and a missed message is corrected by the next one.
 *
 * @param {import('../realtime/connection.js').ServerMessageType} message
 */
export function applyServerMessage(message) {
  switch (message.type) {
    case 'HELLO':
    case 'RESYNC_REQUIRED':
      void resync();
      return;

    case 'CHECKIN_EVENT':
    case 'CHECKOUT_EVENT': {
      useGymsStore.getState().setOccupancy(message.gym_id, message.current_occupancy);
      if (message.event_id !== null) {
        useFeedStore.getState().add({
          id: message.event_id,
          type: message.type === 'CHECKIN_EVENT' ? 'CHECKIN' : 'CHECKOUT',
          memberName: message.member_name,
          gymName: message.gym_name,
          amount: null,
          planType: null,
          occurredAt: message.timestamp,
        });
      }
      useThroughputStore
        .getState()
        .record(message.type === 'CHECKIN_EVENT' ? 'checkins' : 'checkouts');
      return;
    }

    case 'PAYMENT_EVENT': {
      useGymsStore.getState().recordPayment(message.gym_id, message.today_total);
      if (message.event_id !== null) {
        useFeedStore.getState().add({
          id: message.event_id,
          type: 'PAYMENT',
          memberName: message.member_name,
          gymName: message.gym_name,
          amount: message.amount,
          planType: message.plan_type,
          occurredAt: message.timestamp,
        });
      }
      useThroughputStore.getState().record('payments');
      return;
    }

    case 'ANOMALY_DETECTED': {
      const known = useAnomaliesStore
        .getState()
        .items.find((item) => item.id === message.anomaly_id);
      useAnomaliesStore.getState().upsert({
        id: message.anomaly_id,
        gym_id: message.gym_id,
        gym_name: message.gym_name,
        type: message.anomaly_type,
        severity: message.severity,
        message: message.message,
        status: 'active',
        detected_at: message.detected_at,
        resolved_at: null,
      });
      if (!known) {
        useGymsStore.getState().adjustAnomalies(message.gym_id, 1);
        useToastStore.getState().push({
          tone: message.severity === 'critical' ? 'critical' : 'warning',
          title: `${ANOMALY_TYPE_LABELS[message.anomaly_type]} · ${shortGymName(message.gym_name)}`,
          message: message.message,
        });
      }
      return;
    }

    case 'ANOMALY_RESOLVED':
    case 'ANOMALY_DISMISSED': {
      const known = useAnomaliesStore
        .getState()
        .items.find((item) => item.id === message.anomaly_id);
      if (known?.status === 'active') {
        useGymsStore.getState().adjustAnomalies(message.gym_id, -1);
      }
      if (known) {
        useAnomaliesStore
          .getState()
          .update(
            message.anomaly_id,
            message.type === 'ANOMALY_RESOLVED'
              ? { status: 'resolved', resolved_at: message.resolved_at }
              : { status: 'dismissed' },
          );
      }
      return;
    }

    case 'SIMULATOR_STATE':
      useSimulatorStore.getState().set({ status: message.status, speed: message.speed });
      return;

    default:
      return;
  }
}
