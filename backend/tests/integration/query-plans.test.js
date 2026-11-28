import {
  BENCHMARK_QUERIES,
  HOT_PATH_QUERIES,
  NO_SEQ_SCAN_TABLES,
} from '../../src/db/query-catalog.js';
import { createTestContext, gymId } from '../support/context.js';

/** @type {Awaited<ReturnType<typeof createTestContext>>} */
let context;
let bandra = '';

/** @param {Record<string, any>} node @returns {Record<string, any>[]} */
const flatten = (node) => [node, ...(node.Plans ?? []).flatMap(flatten)];

beforeAll(async () => {
  context = await createTestContext();
  bandra = await gymId(context, 'Bandra');
  // Planner statistics as the seed leaves them in production.
  await context.sql('ANALYZE checkins, payments, members, anomalies, activity_events');
});

afterAll(async () => {
  await context.close();
});

describe('query plans on seeded data', () => {
  it.each(
    [...BENCHMARK_QUERIES, ...HOT_PATH_QUERIES].map((query) => [query.id, query.name, query]),
  )('%s %s never scans checkins or payments sequentially', async (_id, _name, query) => {
    const rows = await context.sql(
      `EXPLAIN (FORMAT JSON) ${query.sql}`,
      query.params({ gymId: bandra }),
    );
    const nodes = flatten(rows[0]['QUERY PLAN'][0].Plan);
    const sequential = nodes.filter(
      (node) =>
        node['Node Type'] === 'Seq Scan' && NO_SEQ_SCAN_TABLES.includes(node['Relation Name']),
    );
    expect(sequential).toEqual([]);
  });

  // The planner may pick either covering payments index for a narrow window (both are
  // index-only); what must hold is that every large-table benchmark is answered from an index.
  // scripts/plan-check reports which index each plan chose.
  it('serves every large-table benchmark from an index', async () => {
    for (const query of BENCHMARK_QUERIES.filter((item) => item.id !== 'Q6')) {
      const rows = await context.sql(
        `EXPLAIN (FORMAT JSON) ${query.sql}`,
        query.params({ gymId: bandra }),
      );
      const indexes = flatten(rows[0]['QUERY PLAN'][0].Plan)
        .map((node) => node['Index Name'])
        .filter(Boolean);
      expect(indexes.length).toBeGreaterThan(0);
    }
  });
});
