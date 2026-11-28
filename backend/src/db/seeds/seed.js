import { SEED_VOLUMES } from '@livepulse/contracts';
import { buildSeedPlan } from './plan.js';

/**
 * Advisory lock key that serialises seeding across processes. Any 64-bit value works; it only
 * has to be stable and distinct from the scheduler's leadership lock.
 */
export const SEED_LOCK_KEY = 7_311_920_401;

/** Seed steps in foreign-key order, with the progress line printed for each. */
const STEPS = [
  { label: 'Seeding gyms', fn: 'livepulse_seed_gyms', unit: 'gyms' },
  { label: 'Seeding 5000 members', fn: 'livepulse_seed_members', unit: 'members' },
  { label: 'Seeding membership payments', fn: 'livepulse_seed_payments', unit: 'payments' },
  { label: 'Seeding 90 days of check-ins', fn: 'livepulse_seed_checkins', unit: 'check-ins' },
];

/** Tables analysed after loading so the planner sees real row counts and visibility maps. */
const ANALYSED_TABLES = 'gyms, members, checkins, payments, anomalies, activity_events';

/**
 * Seeds the database once. Safe to call on every start and from several processes at the same
 * time: an advisory lock serialises callers and the `seed_meta` watermark makes repeat calls a
 * no-op. All data steps run in one transaction, so an interrupted seed leaves nothing behind.
 *
 * @param {object} deps
 * @param {import('../pool.js').Database} deps.database
 * @param {import('pino').Logger} deps.logger
 * @param {number} [deps.randomSeed] Overrides the generator seed (tests and tooling).
 * @returns {Promise<{ applied: boolean, durationMs?: number, counts?: Record<string, number> }>}
 */
export async function ensureSeeded({ database, logger, randomSeed }) {
  const client = await database.admin.connect();
  /** @param {{ message?: string }} notice */
  const relayNotice = (notice) => logger.info(notice.message);
  client.on('notice', relayNotice);

  try {
    await client.query('SELECT pg_advisory_lock($1)', [SEED_LOCK_KEY]);
    const existing = await client.query(
      "SELECT value->>'seeded_at' AS seeded_at FROM seed_meta WHERE key = 'seed'",
    );
    if (existing.rowCount) {
      logger.info({ seededAt: existing.rows[0].seeded_at }, 'Seed already applied');
      return { applied: false };
    }

    const startedAt = performance.now();
    const {
      rows: [{ now }],
    } = await client.query('SELECT now() AS now');
    const plan = JSON.stringify(buildSeedPlan({ now, seed: randomSeed }));

    /** @type {Record<string, number>} */
    let counts = {};
    await client.query('BEGIN');
    try {
      await client.query("SET LOCAL TimeZone = 'Asia/Kolkata'");
      await client.query("SET LOCAL livepulse.bulk_load = 'on'");
      for (const step of STEPS) {
        const stepStartedAt = performance.now();
        const { rows } = await client.query(`SELECT ${step.fn}($1::jsonb) AS inserted`, [plan]);
        logger.info(
          {
            [step.unit]: rows[0].inserted,
            durationMs: Math.round(performance.now() - stepStartedAt),
          },
          `${step.label}... done`,
        );
      }
      const { rows } = await client.query(
        'SELECT livepulse_seed_finalize($1::jsonb, $2) AS summary',
        [plan, SEED_VOLUMES.activityBackfillEvents],
      );
      counts = rows[0].summary;
      logger.info('Reconciling last check-ins, open sessions and heatmap... done');
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    }

    // VACUUM cannot run inside a transaction block. It refreshes planner statistics and the
    // visibility map that index-only scans depend on.
    await client.query(`VACUUM (ANALYZE) ${ANALYSED_TABLES}`);
    await client.query('ANALYZE gym_hourly_stats');

    const durationMs = Math.round(performance.now() - startedAt);
    logger.info({ ...counts, durationMs }, 'Seed complete');
    return { applied: true, durationMs, counts };
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [SEED_LOCK_KEY]).catch(() => undefined);
    client.off('notice', relayNotice);
    client.release();
  }
}

/**
 * Readiness probe: resolves once a seed watermark exists.
 *
 * @param {import('pg').Pool} pool
 * @returns {() => Promise<void>}
 */
export function seedReadinessCheck(pool) {
  return async () => {
    const { rowCount } = await pool.query("SELECT 1 FROM seed_meta WHERE key = 'seed'");
    if (!rowCount) {
      throw new Error('seed not applied yet');
    }
  };
}
