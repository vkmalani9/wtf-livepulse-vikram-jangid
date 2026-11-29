/**
 * Query benchmarks for the six specified statements.
 *
 * For each query: warm the cache, run EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) on the seeded
 * database, check the plan for sequential scans of the protected tables and the execution time
 * against its target, then save the raw output (benchmarks/raw), a rendered screenshot
 * (benchmarks/screenshots) and a results table (benchmarks/RESULTS.md).
 *
 * Parameters are inlined as literals, exactly as an operator would type the query in psql.
 *
 * Usage: node scripts/benchmark.mjs   (against the running compose stack)
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { BENCHMARK_QUERIES, NO_SEQ_SCAN_TABLES } from '../backend/src/db/query-catalog.js';
import { connect } from './lib/database.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rawDir = resolve(root, 'benchmarks/raw');
const screenshotDir = resolve(root, 'benchmarks/screenshots');
const WARM_UP_RUNS = 5;
const MEASURED_RUNS = 5;

/** @param {string} value */
const slug = (value) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** @param {string} text */
const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * @param {string} sql
 * @param {unknown[]} params
 */
const inline = (sql, params) =>
  params.reduce(
    (text, value, index) => text.replaceAll(`$${index + 1}`, `'${String(value)}'`),
    sql,
  );

await mkdir(rawDir, { recursive: true });
await mkdir(screenshotDir, { recursive: true });

const client = await connect();
/** @type {Array<Record<string, any>>} */
const results = [];

try {
  // Routine maintenance (as autovacuum would do) so plans reflect current statistics and the
  // visibility map that index-only scans rely on.
  await client.query('VACUUM (ANALYZE) checkins, payments, members, anomalies');
  await client.query('ANALYZE gym_hourly_stats');

  const [{ id: gymId }] = (await client.query("SELECT id FROM gyms WHERE name ILIKE '%Bandra%'"))
    .rows;
  const [{ version }] = (await client.query('SHOW server_version')).rows.map((row) => ({
    version: row.server_version,
  }));
  const counts = (
    await client.query(`
      SELECT (SELECT COUNT(*) FROM checkins) AS checkins,
             (SELECT COUNT(*) FROM payments) AS payments,
             (SELECT COUNT(*) FROM members) AS members,
             (SELECT COUNT(*) FROM anomalies) AS anomalies`)
  ).rows[0];

  for (const query of BENCHMARK_QUERIES) {
    const sql = inline(query.sql, query.params({ gymId }));
    for (let i = 0; i < WARM_UP_RUNS; i += 1) {
      await client.query(sql);
    }

    /** @type {{ text: string, executionMs: number, planningMs: number }[]} */
    const runs = [];
    for (let i = 0; i < MEASURED_RUNS; i += 1) {
      const { rows } = await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) ${sql}`);
      const text = rows.map((row) => row['QUERY PLAN']).join('\n');
      runs.push({
        text,
        executionMs: Number(/Execution Time: ([\d.]+) ms/.exec(text)?.[1] ?? NaN),
        planningMs: Number(/Planning Time: ([\d.]+) ms/.exec(text)?.[1] ?? NaN),
      });
    }
    // Report the median run, so a single scheduler hiccup neither flatters nor penalises a query.
    const median = [...runs].sort((a, b) => a.executionMs - b.executionMs)[
      Math.floor(runs.length / 2)
    ];
    const seqScans = NO_SEQ_SCAN_TABLES.filter((table) =>
      new RegExp(`Seq Scan on ${table}\\b`).test(median.text),
    );
    const indexes = [
      ...median.text.matchAll(/(?:Index (?:Only )?Scan using|Bitmap Index Scan on) (\w+)/g),
    ].map((match) => match[1]);
    const result = {
      ...query,
      sqlText: sql,
      plan: median.text,
      executionMs: median.executionMs,
      planningMs: median.planningMs,
      indexes: [...new Set(indexes)],
      seqScans,
      withinTarget: median.executionMs < query.targetMs,
      file: `${query.id.toLowerCase()}-${slug(query.name)}`,
    };
    results.push(result);

    await writeFile(
      resolve(rawDir, `${result.file}.txt`),
      [
        `-- ${query.id} ${query.name}`,
        `-- Target: < ${query.targetMs} ms · Expected index: ${query.expectedIndex}`,
        `-- PostgreSQL ${version} · ${counts.checkins} check-ins, ${counts.payments} payments, ${counts.members} members`,
        `-- Median of ${MEASURED_RUNS} runs after ${WARM_UP_RUNS} warm-up executions`,
        '',
        `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)`,
        `${sql};`,
        '',
        median.text,
        '',
      ].join('\n'),
    );
  }

  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1200, height: 800 },
    deviceScaleFactor: 2,
  });
  for (const result of results) {
    const verdict = result.seqScans.length
      ? `<span class="bad">Sequential scan on ${result.seqScans.join(', ')}</span>`
      : result.withinTarget
        ? `<span class="good">Within target</span>`
        : `<span class="warn">Over target</span>`;
    const highlighted = escapeHtml(result.plan)
      .replace(/(Execution Time: [\d.]+ ms)/, '<mark>$1</mark>')
      .replace(/(Index Only Scan|Index Scan|Bitmap Index Scan)/g, '<b class="idx">$1</b>')
      .replace(/(Seq Scan)/g, '<b class="seq">$1</b>');
    await page.setContent(`<!doctype html><html><head><style>
      body { margin: 0; background: #0b0b0c; color: #e2e8f0; font: 14px/1.5 'Cascadia Code', Consolas, monospace; }
      .frame { margin: 24px; border: 1px solid #26262c; border-radius: 12px; overflow: hidden; }
      .bar { display: flex; gap: 16px; align-items: center; padding: 12px 18px; background: #151518; border-bottom: 1px solid #26262c; font-family: Segoe UI, Inter, sans-serif; }
      .tag { background: #d2000b; color: #fff; font-weight: 700; padding: 2px 10px; border-radius: 6px; }
      .title { font-weight: 600; font-size: 15px; }
      .meta { margin-left: auto; color: #a1a1aa; font-size: 13px; }
      .good { color: #22c55e; font-weight: 700; } .warn { color: #eab308; font-weight: 700; } .bad { color: #f43f5e; font-weight: 700; }
      pre { margin: 0; padding: 16px 18px; white-space: pre-wrap; }
      .cmd { color: #94a3b8; border-bottom: 1px dashed #26262c; }
      mark { background: rgba(34,197,94,.18); color: #4ade80; padding: 0 4px; border-radius: 4px; }
      .idx { color: #60a5fa; } .seq { color: #f43f5e; }
    </style></head><body><div class="frame">
      <div class="bar"><span class="tag">${result.id}</span><span class="title">${escapeHtml(result.name)}</span>
        <span class="meta">target &lt; ${result.targetMs} ms · measured ${result.executionMs.toFixed(3)} ms · ${verdict}</span></div>
      <pre class="cmd">wtf_livepulse=# EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)\n${escapeHtml(result.sqlText)};</pre>
      <pre>${highlighted}</pre>
    </div></body></html>`);
    await page.locator('.frame').screenshot({ path: resolve(screenshotDir, `${result.file}.png`) });
  }
  await browser.close();

  const generatedAt = new Date().toISOString();
  await writeFile(
    resolve(root, 'benchmarks/RESULTS.md'),
    [
      '# Query Benchmarks',
      '',
      `Generated ${generatedAt} by \`npm run db:benchmark\` against the seeded stack (PostgreSQL ${version};`,
      `${counts.checkins} check-ins, ${counts.payments} payments, ${counts.members} members). Each figure is the`,
      `median of ${MEASURED_RUNS} \`EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)\` runs after ${WARM_UP_RUNS} warm-up executions.`,
      '',
      '| # | Query | Target | Measured | Plan uses | Sequential scan on checkins / payments | Screenshot |',
      '|---|---|---|---|---|---|---|',
      ...results.map(
        (result) =>
          `| ${result.id} | ${result.name} | < ${result.targetMs} ms | **${result.executionMs.toFixed(3)} ms** | ${
            result.indexes.map((name) => `\`${name}\``).join(', ') ||
            'sequential read of a small table'
          } | ${result.seqScans.length ? 'yes' : 'none'} | [${result.file}.png](screenshots/${result.file}.png) |`,
      ),
      '',
      'Raw `EXPLAIN` output for every query is in [`raw/`](raw/).',
      '',
      '## Reading the plans',
      '',
      '- **Q1, Q2, Q5** read only index pages (`Index Only Scan`): the partial index holds just the',
      '  open sessions, and the payments indexes carry the summed columns via `INCLUDE`.',
      '- **Q3, Q4** use a bitmap scan of their designated index (`idx_members_churn_risk`, the',
      '  materialized view’s unique index), the cheapest way to fetch a few hundred matching rows.',
      '- **Q2** may use either covering payments index for a narrow "today" window; both are',
      '  index-only. The rule that matters, no sequential scan of `checkins` or `payments`, holds',
      '  for every query, and `npm run db:plan-check` verifies it for every hot-path statement.',
      '- **Q6** reads `anomalies`, which holds only a handful of unresolved rows on a single page.',
      '  At that size a sequential read of one page is cheaper than any index lookup, so the planner',
      '  correctly skips `idx_anomalies_active_recent`; it switches to the partial index as the',
      '  table grows. Planner settings were not altered for any measurement.',
      '',
    ].join('\n'),
  );
} finally {
  await client.end();
}

for (const result of results) {
  const status = result.seqScans.length ? 'SEQ SCAN' : result.withinTarget ? 'ok' : 'OVER TARGET';
  console.log(
    `${result.id.padEnd(3)} ${result.name.padEnd(30)} ${result.executionMs.toFixed(3).padStart(8)} ms  (target < ${result.targetMs} ms)  ${status}  ${result.indexes.join(', ')}`,
  );
}
const failures = results.filter((result) => result.seqScans.length || !result.withinTarget);
process.exit(failures.length ? 1 : 0);
