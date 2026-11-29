import { SEED_VOLUMES } from '@livepulse/contracts';
import { ensureSeeded, seedReadinessCheck } from '../../src/db/seeds/seed.js';
import { anomalyDetectorJob } from '../../src/jobs/anomalyDetector.js';
import { maintenanceJobs } from '../../src/jobs/maintenance.js';
import { JOB_LEADER_LOCK_KEY, Scheduler } from '../../src/jobs/scheduler.js';
import { simulatorJob } from '../../src/jobs/simulator.js';
import { silentLogger } from '../../src/platform/logger.js';
import { waitFor } from '../support/assertions.js';
import { createTestContext } from '../support/context.js';

/** @type {Awaited<ReturnType<typeof createTestContext>>} */
let context;

beforeAll(async () => {
  context = await createTestContext();
});

afterAll(async () => {
  await context.restoreBaseline();
  await context.close();
});

describe('seed orchestration', () => {
  it('is idempotent and reports readiness once applied', async () => {
    await expect(
      ensureSeeded({ database: context.database, logger: silentLogger }),
    ).resolves.toEqual({
      applied: false,
    });
    await expect(seedReadinessCheck(context.database.app)()).resolves.toBeUndefined();
    const [{ count }] = await context.sql('SELECT COUNT(*) FROM members');
    expect(Number(count)).toBe(5000);
    const [{ backfilled }] = await context.sql(
      "SELECT COUNT(*) AS backfilled FROM activity_events WHERE source = 'seed'",
    );
    expect(Number(backfilled)).toBeLessThanOrEqual(SEED_VOLUMES.activityBackfillEvents);
  });
});

describe('Scheduler', () => {
  /** @param {Partial<import('../../src/jobs/scheduler.js').JobDefinition>} overrides */
  const job = (overrides) => ({
    name: 'probe',
    intervalMs: 50,
    run: async () => undefined,
    ...overrides,
  });

  it('survives losing its database session, pausing jobs until leadership is regained', async () => {
    let runs = 0;
    const scheduler = new Scheduler({
      pool: context.database.app,
      logger: silentLogger,
      leadershipRetryMs: 100,
    }).register(job({ run: async () => void (runs += 1) }));
    await scheduler.start();
    try {
      expect(scheduler.leader).toBe(true);
      // The session holding the advisory lock (key split into classid and objid).
      await context.sql(
        `SELECT pg_terminate_backend(pid) FROM pg_locks
          WHERE locktype = 'advisory' AND granted
            AND ((classid::bigint << 32) | objid::bigint) = $1`,
        [JOB_LEADER_LOCK_KEY],
      );
      await waitFor(() => !scheduler.leader, { description: 'leadership released' });

      await waitFor(() => scheduler.leader, { description: 'leadership regained' });
      const before = runs;
      await waitFor(() => runs > before + 1, { description: 'jobs running again' });
    } finally {
      await scheduler.stop();
    }
  });

  it('runs jobs on start and on their interval while holding leadership', async () => {
    let runs = 0;
    const scheduler = new Scheduler({ pool: context.database.app, logger: silentLogger }).register(
      job({ runOnStart: true, run: async () => void (runs += 1) }),
    );
    await scheduler.start();
    try {
      await waitFor(() => runs >= 3, { description: 'three runs' });
      expect(scheduler.leader).toBe(true);
    } finally {
      await scheduler.stop();
    }
  });

  it('never overlaps a job with itself', async () => {
    let active = 0;
    let maxActive = 0;
    let completed = 0;
    const scheduler = new Scheduler({ pool: context.database.app, logger: silentLogger }).register(
      job({
        intervalMs: 20,
        run: async () => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          await new Promise((resolve) => setTimeout(resolve, 120));
          active -= 1;
          completed += 1;
        },
      }),
    );
    await scheduler.start();
    try {
      await waitFor(() => completed >= 2, { description: 'two completed runs' });
      expect(maxActive).toBe(1);
    } finally {
      await scheduler.stop();
    }
  });

  it('lets only one instance run jobs at a time', async () => {
    let followerRuns = 0;
    const leader = new Scheduler({ pool: context.database.app, logger: silentLogger }).register(
      job({}),
    );
    const follower = new Scheduler({ pool: context.database.app, logger: silentLogger }).register(
      job({ run: async () => void (followerRuns += 1) }),
    );
    await leader.start();
    await follower.start();
    try {
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(leader.leader).toBe(true);
      expect(follower.leader).toBe(false);
      expect(followerRuns).toBe(0);
    } finally {
      await follower.stop();
      await leader.stop();
    }
  });

  it('keeps running after a job throws, and runs jobs on demand', async () => {
    let attempts = 0;
    const scheduler = new Scheduler({ pool: context.database.app, logger: silentLogger }).register(
      job({
        name: 'flaky',
        intervalMs: 10_000,
        run: async () => {
          attempts += 1;
          throw new Error('transient failure');
        },
      }),
    );
    await scheduler.start();
    try {
      await scheduler.runNow('flaky');
      await scheduler.runNow('flaky');
      await scheduler.runNow('unknown');
      expect(attempts).toBe(2);
    } finally {
      await scheduler.stop();
    }
  });
});

describe('job definitions', () => {
  it('wire the detector, simulator and maintenance jobs to their services', async () => {
    const { services, repositories } = context.container;
    const detector = anomalyDetectorJob({ anomalyService: services.anomalyService });
    expect(detector).toMatchObject({
      name: 'anomaly-detector',
      intervalMs: 30_000,
      runOnStart: true,
    });
    await expect(detector.run()).resolves.toMatchObject({ durationMs: expect.any(Number) });

    const simulator = simulatorJob({ simulatorService: services.simulatorService });
    expect(simulator.intervalMs).toBe(2_000);
    await expect(simulator.run()).resolves.toBeNull();

    const maintenance = maintenanceJobs({
      adminPool: context.database.admin,
      analytics: repositories.analytics,
      events: repositories.events,
      anomalyService: services.anomalyService,
      logger: silentLogger,
    });
    expect(maintenance.map((item) => item.name)).toEqual([
      'heatmap-refresh',
      'anomaly-archiver',
      'activity-pruner',
    ]);
    for (const item of maintenance) {
      await expect(item.run()).resolves.toBeUndefined();
    }
  });
});
