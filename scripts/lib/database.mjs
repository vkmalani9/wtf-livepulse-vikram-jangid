/**
 * Database connection settings for host-side tooling (validation, plan checks, benchmarks).
 *
 * Settings resolve in order: process environment, then the repository's git-ignored `.env`,
 * then the documented local defaults in `.env.example`. Credentials therefore never appear in
 * source, and the tools work against the running compose stack with no extra configuration.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Same parsing as the application pool: COUNT(*) (INT8) and rupee amounts (NUMERIC) as numbers,
// so checks compare numbers with numbers.
pg.types.setTypeParser(20, (value) => Number.parseInt(value, 10));
pg.types.setTypeParser(1700, (value) => Number.parseFloat(value));

/**
 * @param {string} path
 * @returns {Record<string, string>}
 */
function readEnvFile(path) {
  if (!existsSync(path)) {
    return {};
  }
  /** @type {Record<string, string>} */
  const values = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match && !line.trimStart().startsWith('#')) {
      values[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
    }
  }
  return values;
}

/** @returns {Record<string, string | undefined>} */
export function resolveSettings() {
  return {
    ...readEnvFile(resolve(repositoryRoot, '.env.example')),
    ...readEnvFile(resolve(repositoryRoot, '.env')),
    ...process.env,
  };
}

/**
 * Owner-role connection string for the main database (or another database on the same server).
 *
 * @param {{ database?: string }} [options]
 * @returns {string}
 */
export function adminConnectionString({ database } = {}) {
  const settings = resolveSettings();
  if (!database && settings.ADMIN_DATABASE_URL) {
    return settings.ADMIN_DATABASE_URL;
  }
  const user = encodeURIComponent(settings.POSTGRES_USER ?? '');
  const password = encodeURIComponent(settings.POSTGRES_PASSWORD ?? '');
  const host = settings.DB_HOST ?? 'localhost';
  const port = settings.DB_PORT ?? '5432';
  return `postgres://${user}:${password}@${host}:${port}/${database ?? settings.POSTGRES_DB}`;
}

/**
 * Least-privilege application-role connection string, as the backend uses at runtime.
 *
 * @param {{ database?: string }} [options]
 * @returns {string}
 */
export function appConnectionString({ database } = {}) {
  const settings = resolveSettings();
  const password = encodeURIComponent(settings.APP_DB_PASSWORD ?? '');
  const host = settings.DB_HOST ?? 'localhost';
  const port = settings.DB_PORT ?? '5432';
  return `postgres://livepulse_app:${password}@${host}:${port}/${database ?? settings.POSTGRES_DB}`;
}

/** Name of the isolated integration-test database created alongside the main one. */
export function testDatabaseName() {
  return `${resolveSettings().POSTGRES_DB}_test`;
}

/**
 * Opens a client in the business timezone, so CURRENT_DATE matches the application.
 *
 * @returns {Promise<import('pg').Client>}
 */
export async function connect() {
  const client = new pg.Client({
    connectionString: adminConnectionString(),
    options: '-c TimeZone=Asia/Kolkata',
  });
  await client.connect();
  return client;
}
