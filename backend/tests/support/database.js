import { readFile, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  adminConnectionString,
  appConnectionString,
  testDatabaseName,
} from '../../../scripts/lib/database.mjs';

const migrationsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../src/db/migrations');

/** Connection strings for the isolated integration-test database. */
export function testConnectionStrings() {
  const database = testDatabaseName();
  return {
    admin: adminConnectionString({ database }),
    app: appConnectionString({ database }),
  };
}

/**
 * Rebuilds the test database schema from the production migrations, so integration tests always
 * run against exactly the SQL that ships. Role and timezone set-up from `000_roles.sh` live
 * outside the schema and persist; the schema-level grants it applies are re-applied here.
 *
 * @returns {Promise<void>}
 * @throws When the database is unreachable, with guidance on starting the stack.
 */
export async function resetTestDatabase() {
  const client = new pg.Client({ connectionString: testConnectionStrings().admin });
  try {
    await client.connect();
  } catch (error) {
    throw new Error(
      `Integration tests need the PostgreSQL container: run "docker compose up -d db" first ` +
        `(${error instanceof Error ? error.message : String(error)})`,
      { cause: error },
    );
  }
  try {
    await client.query(`
      DROP SCHEMA public CASCADE;
      CREATE SCHEMA public;
      GRANT USAGE ON SCHEMA public TO livepulse_app;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE ON TABLES TO livepulse_app;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO livepulse_app;
    `);
    const files = (await readdir(migrationsDir)).filter((file) => file.endsWith('.sql')).sort();
    for (const file of files) {
      await client.query(await readFile(resolve(migrationsDir, file), 'utf8'));
    }
  } finally {
    await client.end();
  }
}
