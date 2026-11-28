import { useState } from 'react';
import { Activity, Gauge, Pause, Play, RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  SIMULATOR_SETTINGS,
  formatCount,
  formatISTTime,
  formatPct,
  capacityPct,
  isOpenAt,
  toBusinessClock,
} from '@livepulse/contracts';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  SegmentedControl,
} from '../../design-system/index.js';
import { useNow } from '../../hooks/useNow.js';
import { ApiError, api } from '../../lib/api.js';
import { useGymsStore } from '../../store/gyms.js';
import { useSimulatorStore } from '../../store/simulator.js';
import { perMinute, useThroughputStore } from '../../store/throughput.js';
import { useToastStore } from '../../store/toasts.js';
import styles from './SimulatorConsole.module.css';

const SPEEDS = [
  { value: /** @type {const} */ ('1'), label: '1×' },
  { value: /** @type {const} */ ('5'), label: '5×' },
  { value: /** @type {const} */ ('10'), label: '10×' },
];

/**
 * Control surface for the simulation engine, which writes check-ins, check-outs and payments
 * straight into the database; everything on the dashboard reacts to those rows.
 */
export function SimulatorConsole() {
  const simulator = useSimulatorStore();
  const gyms = useGymsStore((state) => state.gyms);
  const throughput = useThroughputStore();
  const pushToast = useToastStore((state) => state.push);
  const now = useNow(1_000);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const running = simulator.status === 'running';
  const { minuteOfDay } = toBusinessClock(now);
  const trading = gyms.filter((gym) =>
    isOpenAt({ opensAt: gym.opens_at, closesAt: gym.closes_at }, minuteOfDay),
  );
  const inside = gyms.reduce((sum, gym) => sum + gym.current_occupancy, 0);
  const capacity = gyms.reduce((sum, gym) => sum + gym.capacity, 0);
  const nowMs = now.getTime();

  /** @param {() => Promise<any>} action @param {string} failure */
  const run = async (action, failure) => {
    setBusy(true);
    try {
      return await action();
    } catch (error) {
      pushToast({
        tone: 'critical',
        title: failure,
        message: error instanceof ApiError ? error.message : 'The request did not complete.',
      });
      return null;
    } finally {
      setBusy(false);
    }
  };

  /** @param {1 | 5 | 10} speed */
  const start = (speed) =>
    run(async () => {
      await api.startSimulator(speed);
      // The start response carries only status and speed; the status endpoint adds the start time.
      const state = await api.simulatorStatus();
      useSimulatorStore.getState().set({
        status: state.status,
        speed: state.speed,
        startedAt: state.started_at,
        lastError: state.last_error,
      });
    }, 'Could not start the simulator');

  const stop = () =>
    run(async () => {
      await api.stopSimulator();
      useSimulatorStore.getState().set({ status: 'paused' });
    }, 'Could not pause the simulator');

  const reset = () =>
    run(async () => {
      await api.resetSimulator();
      useSimulatorStore.getState().set({ status: 'paused' });
      pushToast({
        tone: 'success',
        title: 'Reset to baseline',
        message: 'Simulated activity removed; seeded occupancy and history restored.',
      });
    }, 'Could not reset the simulator');

  return (
    <div className={styles.layout}>
      <Card aria-labelledby="engine-title">
        <CardHeader
          id="engine-title"
          icon={<SlidersHorizontal />}
          eyebrow="Start · pause · speed · reset"
          title="Simulation engine"
          actions={
            <Badge tone={running ? 'normal' : 'neutral'} dot>
              {running ? 'Running' : 'Paused'}
            </Badge>
          }
        />
        <div className={styles.controls}>
          <Button
            variant={running ? 'secondary' : 'primary'}
            icon={running ? <Pause /> : <Play />}
            onClick={() => void (running ? stop() : start(simulator.speed))}
            disabled={busy || !simulator.loaded}
            data-testid="simulator-toggle"
          >
            {running ? 'Pause simulation' : 'Start simulation'}
          </Button>
          <div className={styles.speed}>
            <span className={styles.label}>Speed</span>
            <SegmentedControl
              label="Simulation speed"
              options={SPEEDS}
              value={String(simulator.speed)}
              onChange={(value) => {
                const speed = /** @type {1 | 5 | 10} */ (Number(value));
                if (running) void start(speed);
                else useSimulatorStore.getState().set({ speed });
              }}
            />
          </div>
          <Button
            variant="ghost"
            icon={<RotateCcw />}
            onClick={() => setConfirmReset(true)}
            disabled={busy}
          >
            Reset to baseline
          </Button>
        </div>

        <dl className={styles.facts}>
          <div>
            <dt>Started</dt>
            <dd>{running && simulator.startedAt ? formatISTTime(simulator.startedAt) : '—'}</dd>
          </div>
          <div>
            <dt>Tick</dt>
            <dd>Every {SIMULATOR_SETTINGS.tickIntervalMs / 1000} s</dd>
          </div>
          <div>
            <dt>Simulated time</dt>
            <dd>{SIMULATOR_SETTINGS.simulatedMinutesPerTick * simulator.speed} min per tick</dd>
          </div>
        </dl>

        {simulator.lastError ? (
          <p className={styles.error} role="alert">
            Paused after repeated failures: {simulator.lastError}
          </p>
        ) : null}
        <p className={styles.note}>
          Arrivals follow the network traffic model — morning and evening peaks, quiet afternoons,
          weekday pattern, each gym&apos;s own trading hours — in compressed time. Reset removes
          simulated rows only; seeded history is never touched.
        </p>
      </Card>

      <Card aria-labelledby="throughput-title">
        <CardHeader
          id="throughput-title"
          icon={<Activity />}
          eyebrow="Received on the live stream"
          title="Live throughput"
          actions={
            trading.length === 0 && running ? <Badge tone="info">Off-peak simulation</Badge> : null
          }
        />
        <div className={styles.metrics}>
          <Metric label="Check-ins / min" value={perMinute(throughput.checkins, nowMs)} tone="in" />
          <Metric
            label="Check-outs / min"
            value={perMinute(throughput.checkouts, nowMs)}
            tone="out"
          />
          <Metric label="Payments / min" value={perMinute(throughput.payments, nowMs)} tone="pay" />
        </div>
        <dl className={styles.facts}>
          <div>
            <dt>
              <Gauge aria-hidden="true" /> Network occupancy
            </dt>
            <dd>
              {formatCount(inside)} / {formatCount(capacity)} (
              {formatPct(capacityPct(inside, capacity))})
            </dd>
          </div>
          <div>
            <dt>Locations trading now</dt>
            <dd>
              {trading.length} of {gyms.length}
            </dd>
          </div>
        </dl>
      </Card>

      <ConfirmDialog
        open={confirmReset}
        title="Reset to baseline?"
        message="The simulator stops, every simulated check-in, check-out and payment is removed, and seeded occupancy is restored. Historical data is preserved."
        confirmLabel="Reset"
        tone="danger"
        onCancel={() => setConfirmReset(false)}
        onConfirm={async () => {
          await reset();
          setConfirmReset(false);
        }}
      />
    </div>
  );
}

/** @param {{ label: string, value: number, tone: 'in' | 'out' | 'pay' }} props */
function Metric({ label, value, tone }) {
  return (
    <div className={`${styles.metric} ${styles[tone]}`}>
      <span className={styles.metricValue}>{formatCount(value)}</span>
      <span className={styles.metricLabel}>{label}</span>
    </div>
  );
}
