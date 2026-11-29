/**
 * Measures latency of the hot read endpoints against the backend directly (port 3001).
 *
 * Two figures are recorded per request: server time from the `Server-Timing: app;dur=` header
 * (application and database work) and client time (adds HTTP, serialisation and, on Docker
 * Desktop, the host-to-VM port forwarding). Budgets apply to server time at p95.
 * Writes benchmarks/API_LATENCY.md and fails if a budget is exceeded.
 *
 * Request volume stays inside the per-client read rate limit (300 per minute).
 *
 * Usage: node scripts/api-latency.mjs [baseUrl]
 */
import { writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const baseUrl = process.argv[2] ?? 'http://localhost:3001';
const WARM_UP = 5;
const SAMPLES = 50;

const gyms = await (await fetch(`${baseUrl}/api/gyms`)).json();
const bandra = gyms.find((gym) => gym.name.includes('Bandra')).id;

const endpoints = [
  { path: `/api/gyms/${bandra}/live`, label: 'GET /api/gyms/:id/live', budgetMs: 5 },
  { path: '/api/analytics/cross-gym', label: 'GET /api/analytics/cross-gym', budgetMs: 5 },
  { path: '/api/gyms', label: 'GET /api/gyms', budgetMs: 5 },
  { path: `/api/gyms/${bandra}/analytics`, label: 'GET /api/gyms/:id/analytics', budgetMs: 10 },
];

/** @param {number[]} values @param {number} p */
const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
};

const results = [];
for (const endpoint of endpoints) {
  for (let i = 0; i < WARM_UP; i += 1) {
    await (await fetch(`${baseUrl}${endpoint.path}`)).arrayBuffer();
  }
  const client = [];
  const server = [];
  for (let i = 0; i < SAMPLES; i += 1) {
    const started = performance.now();
    const response = await fetch(`${baseUrl}${endpoint.path}`);
    await response.arrayBuffer();
    if (!response.ok) {
      throw new Error(`${endpoint.label} answered ${response.status}`);
    }
    client.push(performance.now() - started);
    const timing = /app;dur=([\d.]+)/.exec(response.headers.get('server-timing') ?? '');
    if (!timing) {
      throw new Error(`${endpoint.label} did not report Server-Timing`);
    }
    server.push(Number(timing[1]));
  }
  results.push({
    ...endpoint,
    p50: percentile(server, 50),
    p95: percentile(server, 95),
    max: Math.max(...server),
    clientP50: percentile(client, 50),
    clientP95: percentile(client, 95),
  });
}

await writeFile(
  resolve(root, 'benchmarks/API_LATENCY.md'),
  [
    '# API Latency',
    '',
    `Generated ${new Date().toISOString()} by \`npm run api:latency\`: ${SAMPLES} sequential requests per`,
    `endpoint after ${WARM_UP} warm-up requests, against the backend directly on the seeded stack.`,
    '',
    'Server time comes from the `Server-Timing` header (routing, validation, every database query',
    'and JSON serialisation). Client time adds the HTTP round trip, which on Docker Desktop includes',
    'host-to-VM port forwarding; budgets apply to server time.',
    '',
    '| Endpoint | Budget | Server p50 | Server p95 | Server max | Client p50 | Client p95 |',
    '|---|---|---|---|---|---|---|',
    ...results.map(
      (result) =>
        `| \`${result.label}\` | < ${result.budgetMs} ms | ${result.p50.toFixed(2)} ms | **${result.p95.toFixed(2)} ms** | ${result.max.toFixed(2)} ms | ${result.clientP50.toFixed(2)} ms | ${result.clientP95.toFixed(2)} ms |`,
    ),
    '',
  ].join('\n'),
);

for (const result of results) {
  console.log(
    `${result.label.padEnd(32)} server p50 ${result.p50.toFixed(2).padStart(6)}  p95 ${result.p95.toFixed(2).padStart(6)}  max ${result.max.toFixed(2).padStart(6)} ms | client p95 ${result.clientP95.toFixed(2).padStart(6)} ms  (budget < ${result.budgetMs} ms)`,
  );
}
process.exit(results.some((result) => result.p95 >= result.budgetMs) ? 1 : 0);
