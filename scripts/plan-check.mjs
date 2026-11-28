/**
 * Query-plan guard. Runs EXPLAIN for every catalogued hot-path statement against the seeded
 * database and fails if any plan sequentially scans `checkins` or `payments`. Benchmark
 * queries are also checked for their expected index.
 *
 * Usage: node scripts/plan-check.mjs
 */
import {
  BENCHMARK_QUERIES,
  HOT_PATH_QUERIES,
  NO_SEQ_SCAN_TABLES,
} from '../backend/src/db/query-catalog.js';
import { connect } from './lib/database.mjs';

/**
 * Flattens a JSON plan into its nodes.
 *
 * @param {Record<string, any>} node
 * @returns {Record<string, any>[]}
 */
function nodes(node) {
  return [node, ...(node.Plans ?? []).flatMap(nodes)];
}

const client = await connect();
let failures = 0;

try {
  const gymId = (await client.query("SELECT id FROM gyms WHERE name ILIKE '%Bandra%'")).rows[0]?.id;
  if (!gymId) {
    console.error('Seeded gyms not found. Start the stack and wait for the seed to finish.');
    process.exit(1);
  }

  for (const query of [...BENCHMARK_QUERIES, ...HOT_PATH_QUERIES]) {
    const { rows } = await client.query(
      `EXPLAIN (FORMAT JSON) ${query.sql}`,
      query.params({ gymId }),
    );
    const planNodes = nodes(rows[0]['QUERY PLAN'][0].Plan);
    const seqScans = planNodes.filter(
      (node) =>
        node['Node Type'] === 'Seq Scan' && NO_SEQ_SCAN_TABLES.includes(node['Relation Name']),
    );
    const indexes = [...new Set(planNodes.map((node) => node['Index Name']).filter(Boolean))];
    const missingIndex = query.expectedIndex && !indexes.includes(query.expectedIndex);

    const failed = seqScans.length > 0;
    failures += failed ? 1 : 0;
    const marker = failed ? '✘' : missingIndex ? '!' : '✔';
    const note = failed
      ? `SEQ SCAN on ${seqScans.map((node) => node['Relation Name']).join(', ')}`
      : `${indexes.join(', ') || 'no index (small table)'}${missingIndex ? ` — expected ${query.expectedIndex}` : ''}`;
    console.log(`${marker} ${query.id.padEnd(3)} ${query.name.padEnd(52)} ${note}`);
  }
} finally {
  await client.end();
}

console.log(
  failures
    ? `\n${failures} statement(s) scan a protected table.`
    : '\nNo sequential scans on protected tables.',
);
process.exit(failures ? 1 : 0);
