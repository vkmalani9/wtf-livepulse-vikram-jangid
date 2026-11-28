import pg from 'pg';
import { adminConnectionString } from '../../../scripts/lib/database.mjs';

/**
 * Direct database access for scenarios that must originate outside the application, such as an
 * anomaly written straight into PostgreSQL.
 *
 * @param {string} sql
 * @param {unknown[]} [params]
 */
export async function sql(sql, params = []) {
  const client = new pg.Client({ connectionString: adminConnectionString() });
  await client.connect();
  try {
    const { rows } = await client.query(sql, params);
    return rows;
  } finally {
    await client.end();
  }
}

/**
 * Returns the stack to the seeded baseline: simulator paused, simulated rows removed.
 *
 * @param {import('@playwright/test').APIRequestContext} request
 */
export async function restoreBaseline(request) {
  await request.post('/api/simulator/stop');
  await request.post('/api/simulator/reset', { timeout: 30_000 });
}

/**
 * Waits until the page reports a live real-time connection.
 *
 * @param {import('@playwright/test').Page} page
 */
export async function waitUntilLive(page) {
  await page.locator('header [data-status="live"]').first().waitFor({ timeout: 10_000 });
}
