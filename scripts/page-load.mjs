/**
 * Measures dashboard load performance in headless Chromium against the running stack.
 *
 * Each cold run uses a fresh browser context (empty cache); each warm run opens the page again
 * in the same context, as a returning operator would. Two network profiles are applied through the
 * DevTools protocol: unthrottled loopback, and a constrained mobile-class link (1.6 Mbps down,
 * 750 kbps up, 150 ms round trip; the Lighthouse "slow 4G" profile).
 *
 * Recorded per run:
 *   * First Contentful Paint (PerformanceObserver `paint`);
 *   * data ready: the live occupancy figure shows a number from the API;
 *   * live: the stream indicator reports a live WebSocket connection;
 *   * bytes transferred and request count for the document and its sub-resources.
 *
 * Writes benchmarks/PAGE_LOAD.md (medians of RUNS runs). Usage: node scripts/page-load.mjs [url]
 */
import { writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const baseUrl = process.argv[2] ?? 'http://localhost:3000';
const RUNS = 5;

const PROFILES = [
  { name: 'Loopback (unthrottled)', conditions: null },
  {
    name: 'Slow 4G (1.6 Mbps, 150 ms RTT)',
    conditions: {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    },
  },
];

/** @param {number[]} values */
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/**
 * @param {import('@playwright/test').Page} page
 * @param {object | null} conditions
 */
async function measure(page, conditions) {
  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  if (conditions) {
    await session.send('Network.emulateNetworkConditions', conditions);
  }
  let bytes = 0;
  let requests = 0;
  session.on('Network.loadingFinished', (event) => {
    bytes += event.encodedDataLength;
    requests += 1;
  });

  await page.addInitScript(() => {
    /** @type {any} */ (globalThis).__fcp = null;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === 'first-contentful-paint') {
          /** @type {any} */ (globalThis).__fcp = entry.startTime;
        }
      }
    }).observe({ type: 'paint', buffered: true });
  });

  const started = Date.now();
  await page.goto(baseUrl, { waitUntil: 'commit' });
  await page
    .getByTestId('occupancy-count')
    .filter({ hasText: /\d/ })
    .first()
    .waitFor({ timeout: 60_000 });
  const dataReady = Date.now() - started;
  await page.locator('header [data-status="live"]').first().waitFor({ timeout: 60_000 });
  const live = Date.now() - started;
  await page.waitForLoadState('networkidle');
  const fcp = await page.evaluate(() => /** @type {any} */ (globalThis).__fcp);
  await session.detach();
  // WebSocket frames are not counted: only document, script, style, font and API responses.
  return { fcp, dataReady, live, kB: bytes / 1024, requests };
}

const browser = await chromium.launch();
const results = [];
try {
  for (const profile of PROFILES) {
    /** @type {Record<'cold' | 'warm', Awaited<ReturnType<typeof measure>>[]>} */
    const samples = { cold: [], warm: [] };
    for (let run = 0; run < RUNS; run += 1) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      for (const visit of /** @type {const} */ (['cold', 'warm'])) {
        // Each visit gets its own page, closed afterwards, so background work started by one
        // visit cannot slow the next; the shared context keeps the HTTP cache between them.
        const page = await context.newPage();
        samples[visit].push(await measure(page, profile.conditions));
        await page.close();
      }
      await context.close();
    }
    for (const visit of /** @type {const} */ (['cold', 'warm'])) {
      const pick = (/** @type {keyof Awaited<ReturnType<typeof measure>>} */ key) =>
        median(samples[visit].map((sample) => sample[key]));
      results.push({
        profile: profile.name,
        visit,
        fcp: pick('fcp'),
        dataReady: pick('dataReady'),
        live: pick('live'),
        kB: pick('kB'),
        requests: pick('requests'),
      });
    }
  }
} finally {
  await browser.close();
}

await writeFile(
  resolve(root, 'benchmarks/PAGE_LOAD.md'),
  [
    '# Dashboard Page Load',
    '',
    `Generated ${new Date().toISOString()} by \`npm run web:load\`: headless Chromium at 1440 × 900`,
    `against ${baseUrl}, median of ${RUNS} runs. *Cold* is a first visit with an empty cache;`,
    '*warm* is a return visit in the same browser profile. *Data ready* is when the live occupancy',
    'figure shows API data; *live* is when the stream indicator reports a live WebSocket.',
    'Transferred bytes cover the document and every sub-resource, compressed as sent.',
    '',
    '| Network | Visit | First contentful paint | Data ready | Live | Transferred | Requests |',
    '|---|---|---|---|---|---|---|',
    ...results.map(
      (row) =>
        `| ${row.profile} | ${row.visit} | ${Math.round(row.fcp)} ms | ${row.dataReady} ms | ${row.live} ms | ${row.kB.toFixed(1)} kB | ${row.requests} |`,
    ),
    '',
  ].join('\n'),
);

for (const row of results) {
  console.log(
    `${row.profile.padEnd(32)} ${row.visit.padEnd(5)} FCP ${String(Math.round(row.fcp)).padStart(5)} ms  data ${String(row.dataReady).padStart(5)} ms  live ${String(row.live).padStart(5)} ms  ${row.kB.toFixed(1).padStart(7)} kB  ${row.requests} requests`,
  );
}
