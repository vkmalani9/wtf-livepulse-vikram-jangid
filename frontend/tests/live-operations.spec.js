import { expect, test } from '@playwright/test';
import { restoreBaseline, sql, waitUntilLive } from './support/stack.js';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ request }) => {
  await restoreBaseline(request);
});

test.afterAll(async ({ request }) => {
  await restoreBaseline(request);
  await sql("DELETE FROM anomalies WHERE message LIKE 'E2E probe%'");
});

test('dashboard loads every location without errors or placeholder text', async ({ page }) => {
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await waitUntilLive(page);

  const options = page.getByTestId('gym-selector').locator('option');
  await expect(options).toHaveCount(10);
  await expect(page.getByTestId('summary-strip')).toBeVisible();
  await expect(page.getByTestId('activity-feed')).toBeVisible();

  const text = await page.locator('main').innerText();
  expect(text).not.toMatch(/\bundefined\b|\bNaN\b|\[object Object\]/);
  expect(errors).toEqual([]);
});

test('switching location updates the occupancy panel to that gym', async ({ page, request }) => {
  const gyms = await (await request.get('/api/gyms')).json();
  const bandra = gyms.find((gym) => gym.name.includes('Bandra'));
  const powai = gyms.find((gym) => gym.name.includes('Powai'));

  await page.goto('/');
  await waitUntilLive(page);
  const selector = page.getByTestId('gym-selector');

  await selector.selectOption(bandra.id);
  await expect(page.getByTestId('occupancy-count')).toHaveText(String(bandra.current_occupancy));

  await selector.selectOption(powai.id);
  await expect(page.getByTestId('occupancy-count')).toHaveText(String(powai.current_occupancy));
  await expect(page.getByTestId('occupancy-pct')).toHaveText(`${powai.capacity_pct.toFixed(1)}%`);
});

test('a simulated check-in reaches the activity feed within 2 seconds', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await waitUntilLive(page);
  const feed = page.getByTestId('activity-feed').locator('li');
  const before = await feed.first().innerText();

  const started = Date.now();
  await request.post('/api/simulator/start', { data: { speed: 10 } });
  await expect(feed.first()).not.toHaveText(before, { timeout: 2_000 });
  await expect(page.getByTestId('activity-feed')).toContainText('Checked in', { timeout: 2_000 });
  expect(Date.now() - started).toBeLessThan(2_000);

  await request.post('/api/simulator/stop');
});

test('an anomaly written directly to the database increments the navigation badge', async ({
  page,
}) => {
  const [gym] = await sql("SELECT id FROM gyms WHERE name ILIKE '%Koramangala%'");
  await sql(
    "DELETE FROM anomalies WHERE gym_id = $1 AND type = 'zero_checkins' AND resolved = FALSE",
    [gym.id],
  );

  await page.goto('/');
  await waitUntilLive(page);
  const badge = page.getByTestId('nav-anomaly-badge');
  const before = (await badge.count()) ? Number(await badge.innerText()) : 0;

  await sql(
    `INSERT INTO anomalies (gym_id, type, severity, message)
     VALUES ($1, 'zero_checkins', 'warning', 'E2E probe: no check-ins recorded')`,
    [gym.id],
  );

  await expect(badge).toHaveText(String(before + 1), { timeout: 3_000 });
  await expect(page.getByRole('status').filter({ hasText: 'E2E probe' })).toBeVisible();
});

test('the live indicator turns red when the stream drops and green when it recovers', async ({
  page,
}) => {
  /** @type {import('@playwright/test').WebSocketRoute[]} */
  const routes = [];
  await page.routeWebSocket('**/ws', (route) => {
    route.connectToServer();
    routes.push(route);
  });

  await page.goto('/');
  await waitUntilLive(page);

  await routes.at(-1)?.close({ code: 1012, reason: 'service restart' });
  await expect(page.locator('header [data-status]').first()).toHaveAttribute(
    'data-status',
    'offline',
  );

  await waitUntilLive(page);
  await expect(page.locator('header [data-status]').first()).toHaveAttribute('data-status', 'live');
});
