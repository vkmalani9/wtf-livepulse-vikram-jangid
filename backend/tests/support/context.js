import { loadConfig } from '../../src/config/index.js';
import { createContainer } from '../../src/container.js';
import { createApp } from '../../src/app.js';
import { createDatabase } from '../../src/db/pool.js';
import { ensureSeeded } from '../../src/db/seeds/seed.js';
import { ReadinessRegistry } from '../../src/platform/health.js';
import { silentLogger } from '../../src/platform/logger.js';
import { createMetrics } from '../../src/platform/metrics.js';
import { testConnectionStrings } from './database.js';

/**
 * Builds the real application against the test database: same configuration parsing,
 * composition root, repositories, services and HTTP stack as production. The database is seeded
 * on first use; the advisory lock and watermark make later calls no-ops.
 *
 * @param {{ demoHours?: 'off' | 'always' }} [options]
 */
export async function createTestContext({ demoHours = 'off' } = {}) {
  const urls = testConnectionStrings();
  const config = loadConfig({
    DATABASE_URL: urls.app,
    ADMIN_DATABASE_URL: urls.admin,
    LOG_LEVEL: 'silent',
    ANOMALY_DEMO_HOURS: demoHours,
  });
  const database = createDatabase({ config: config.database, logger: silentLogger });
  await ensureSeeded({ database, logger: silentLogger });

  const metrics = createMetrics();
  const container = createContainer({ config, logger: silentLogger, database, metrics });
  metrics.bindSources({
    pools: { app: database.app, admin: database.admin },
    activeAnomalies: container.repositories.anomalies.activeBreakdown,
  });
  const readiness = new ReadinessRegistry();
  readiness.register('database', database.ping);
  const app = createApp({
    config,
    logger: silentLogger,
    readiness,
    modules: container.routeModules,
    metrics,
  });

  return {
    config,
    database,
    container,
    metrics,
    app,
    /** Runs a statement as the owner role and returns its rows. @param {string} sql @param {unknown[]} [params] */
    async sql(sql, params = []) {
      const { rows } = await database.admin.query(sql, params);
      return rows;
    },
    /** Restores the post-seed state and clears anomalies, leaving the database as seeded. */
    async restoreBaseline() {
      await database.app.query('SELECT livepulse_reset_to_baseline()');
      await database.admin.query('DELETE FROM anomalies');
    },
    close: () => database.close(),
  };
}

/** @param {{ sql: (sql: string) => Promise<any[]> }} context @param {string} pattern */
export async function gymId(context, pattern) {
  const [row] = await context.sql(`SELECT id FROM gyms WHERE name ILIKE '%${pattern}%'`);
  return row.id;
}
