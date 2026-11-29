import pg from 'pg';
import { BUSINESS_TIME_ZONE } from '@livepulse/contracts';
import { retryWithBackoff } from '../platform/retry.js';

const { Pool, types } = pg;

const MIN_WARM_CONNECTIONS = 4;
const IDLE_TIMEOUT_MS = 5 * 60_000;

/*
 * Type parsing. NUMERIC (OID 1700) holds rupee amounts with two decimals and INT8 (OID 20) holds
 * COUNT(*) results; both stay far below Number.MAX_SAFE_INTEGER in this domain, so they are
 * returned as numbers instead of pg's default strings.
 */
types.setTypeParser(1700, (value) => Number.parseFloat(value));
types.setTypeParser(20, (value) => Number.parseInt(value, 10));

/**
 * @typedef {object} Database
 * @property {import('pg').Pool} app Least-privilege pool for the request path and jobs.
 * @property {import('pg').Pool} admin Owner pool for seed, maintenance and materialized views.
 * @property {() => Promise<void>} ping Resolves when the app pool can run a query.
 * @property {() => Promise<void>} waitUntilReachable Retries `ping` with backoff.
 * @property {<T>(pool: import('pg').Pool, work: (client: import('pg').PoolClient) => Promise<T>) => Promise<T>} withTransaction
 * @property {() => Promise<void>} close
 */

/**
 * @param {string} connectionString
 * @param {object} options
 * @param {string} options.applicationName
 * @param {number} options.max
 * @param {number} options.statementTimeoutMs
 * @returns {import('pg').Pool}
 */
function createPool(connectionString, { applicationName, max, statementTimeoutMs }) {
  return new Pool({
    connectionString,
    max,
    // Prepared statements and their plans live on a connection. Keeping a few connections open
    // and closing the rest only after a long idle period means steady traffic reuses warm
    // connections instead of reconnecting and re-preparing.
    min: Math.min(MIN_WARM_CONNECTIONS, max),
    application_name: applicationName,
    statement_timeout: statementTimeoutMs,
    idle_in_transaction_session_timeout: statementTimeoutMs * 5,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: 5_000,
    // The database default is also IST; setting it per session keeps date math correct even
    // against a server whose default timezone was never configured.
    options: `-c TimeZone=${BUSINESS_TIME_ZONE}`,
  });
}

/**
 * Creates the application and administrative connection pools.
 *
 * @param {object} deps
 * @param {import('../config/index.js').AppConfig['database']} deps.config
 * @param {import('pino').Logger} deps.logger
 * @returns {Database}
 */
export function createDatabase({ config, logger }) {
  const app = createPool(config.appUrl, {
    applicationName: 'livepulse-app',
    max: config.poolMax,
    statementTimeoutMs: config.statementTimeoutMs,
  });
  // Seed and maintenance statements legitimately run longer than request-path queries.
  const admin = createPool(config.adminUrl, {
    applicationName: 'livepulse-admin',
    max: 2,
    statementTimeoutMs: 300_000,
  });

  // An idle client that loses its connection emits on the pool; unhandled, it would crash
  // the process. The pool discards the client and the next checkout reconnects.
  for (const [name, pool] of /** @type {const} */ ([
    ['app', app],
    ['admin', admin],
  ])) {
    pool.on('error', (error) =>
      logger.warn({ pool: name, err: error }, 'idle database client error'),
    );
  }

  const ping = async () => {
    await app.query('SELECT 1');
  };

  return {
    app,
    admin,
    ping,
    waitUntilReachable: () =>
      retryWithBackoff(ping, {
        attempts: config.connectAttempts,
        baseDelayMs: 250,
        maxDelayMs: 8_000,
        onRetry: ({ attempt, delayMs, error }) =>
          logger.warn(
            { attempt, delayMs, reason: error instanceof Error ? error.message : String(error) },
            'database not reachable yet, retrying',
          ),
      }),
    withTransaction: async (pool, work) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    close: async () => {
      await Promise.allSettled([app.end(), admin.end()]);
    },
  };
}

/** @type {Database | null} */
let singleton = null;

/**
 * Process-wide database accessor. The first call creates the pools; later calls return them.
 *
 * @param {Parameters<typeof createDatabase>[0]} [deps] Required on first call.
 * @returns {Database}
 */
export function getDatabase(deps) {
  if (!singleton) {
    if (!deps) {
      throw new Error('Database has not been initialised');
    }
    singleton = createDatabase(deps);
  }
  return singleton;
}
