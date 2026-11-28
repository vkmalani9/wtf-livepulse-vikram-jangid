/**
 * Post-seed acceptance checks: the ten specified validation queries (V1–V10) plus integrity
 * checks that catch subtler data defects. Exits non-zero if any check fails.
 *
 * Usage: node scripts/validate-seed.mjs   (against the running compose stack)
 *
 * Counts that the live simulator changes (open sessions, payments) describe the seeded
 * baseline; run this after a fresh start or after "Reset to baseline".
 */
import {
  GYM_DIRECTORY,
  PLAN_PRICES_INR,
  SEED_VOLUMES,
  THIRTY_DAY_REVENUE_BANDS,
  VALIDATION_BANDS,
} from '@livepulse/contracts';
import { connect } from './lib/database.mjs';

/** @typedef {{ id: string, name: string, status: 'PASS' | 'FAIL' | 'SKIP', detail: string }} Result */

const client = await connect();
/** @type {Result[]} */
const results = [];

/**
 * @param {string} sql
 * @param {unknown[]} [params]
 */
const scalar = async (sql, params = []) => {
  const { rows } = await client.query(sql, params);
  return Object.values(rows[0])[0];
};

/**
 * @param {string} id
 * @param {string} name
 * @param {number} value
 * @param {{ min: number, max: number }} band
 */
const inBand = (id, name, value, band) => {
  const pass = value >= band.min && value <= band.max;
  const range =
    band.max === Number.POSITIVE_INFINITY ? `>= ${band.min}` : `${band.min}–${band.max}`;
  results.push({
    id,
    name,
    status: pass ? 'PASS' : 'FAIL',
    detail: `${value} (expected ${range})`,
  });
};

/**
 * @param {string} id
 * @param {string} name
 * @param {boolean} pass
 * @param {string} detail
 */
const check = (id, name, pass, detail) =>
  results.push({ id, name, status: pass ? 'PASS' : 'FAIL', detail });

try {
  const seededAt = await scalar(
    "SELECT (value->>'seeded_at')::timestamptz FROM seed_meta WHERE key = 'seed'",
  );
  if (!seededAt) {
    console.error('No seed watermark found. Start the stack and wait for the seed to finish.');
    process.exit(1);
  }

  // Specified validation queries (Data Specification §8) --------------------------------------
  inBand('V1', 'Gyms', await scalar('SELECT COUNT(*) FROM gyms'), VALIDATION_BANDS.gyms);
  inBand('V2', 'Members', await scalar('SELECT COUNT(*) FROM members'), VALIDATION_BANDS.members);
  inBand(
    'V3',
    'Active members',
    await scalar("SELECT COUNT(*) FROM members WHERE status = 'active'"),
    VALIDATION_BANDS.activeMembers,
  );
  inBand(
    'V4',
    'Check-ins',
    await scalar('SELECT COUNT(*) FROM checkins'),
    VALIDATION_BANDS.checkins,
  );
  inBand(
    'V5',
    'Open check-ins',
    await scalar('SELECT COUNT(*) FROM checkins WHERE checked_out IS NULL'),
    VALIDATION_BANDS.openCheckins,
  );
  inBand(
    'V6',
    'Payments',
    await scalar('SELECT COUNT(*) FROM payments'),
    VALIDATION_BANDS.payments,
  );
  inBand(
    'V7',
    'Churn-risk members',
    await scalar(
      "SELECT COUNT(*) FROM members WHERE last_checkin_at < NOW() - INTERVAL '45 days' AND status = 'active'",
    ),
    VALIDATION_BANDS.churnRiskMembers,
  );
  inBand(
    'V8',
    'Bandra open check-ins',
    await scalar(
      "SELECT COUNT(*) FROM checkins WHERE gym_id = (SELECT id FROM gyms WHERE name ILIKE '%Bandra%') AND checked_out IS NULL",
    ),
    VALIDATION_BANDS.bandraOpenCheckins,
  );
  inBand(
    'V9',
    'Velachery open check-ins',
    await scalar(
      "SELECT COUNT(*) FROM checkins WHERE gym_id = (SELECT id FROM gyms WHERE name ILIKE '%Velachery%') AND checked_out IS NULL",
    ),
    VALIDATION_BANDS.velacheryOpenCheckins,
  );
  inBand(
    'V10',
    'Bandra 30-day revenue',
    await scalar(
      "SELECT COALESCE(SUM(amount), 0) FROM payments WHERE gym_id = (SELECT id FROM gyms WHERE name ILIKE '%Bandra%') AND paid_at >= NOW() - INTERVAL '30 days'",
    ),
    VALIDATION_BANDS.bandraThirtyDayRevenue,
  );

  // Integrity ---------------------------------------------------------------------------------
  const directoryNames = new Set(GYM_DIRECTORY.map((gym) => gym.name));
  const { rows: gyms } = await client.query(
    'SELECT name, city, capacity, opens_at::text AS opens_at, closes_at::text AS closes_at, status FROM gyms',
  );
  const gymMismatches = gyms.filter((gym) => {
    const expected = GYM_DIRECTORY.find((candidate) => candidate.name === gym.name);
    return (
      !expected ||
      expected.city !== gym.city ||
      expected.capacity !== gym.capacity ||
      `${expected.opensAt}:00` !== gym.opens_at ||
      `${expected.closesAt}:00` !== gym.closes_at ||
      gym.status !== 'active'
    );
  });
  check(
    'I1',
    'Gym directory matches specification',
    gymMismatches.length === 0 && gyms.every((gym) => directoryNames.has(gym.name)),
    gymMismatches.length === 0
      ? 'names, cities, capacities, hours, status'
      : JSON.stringify(gymMismatches),
  );

  const lastCheckinMismatches = await scalar(`
    SELECT COUNT(*) FROM members m
     WHERE m.last_checkin_at IS DISTINCT FROM
           (SELECT MAX(c.checked_in) FROM checkins c WHERE c.member_id = m.id)`);
  check(
    'I2',
    'last_checkin_at equals latest check-in',
    lastCheckinMismatches === 0,
    `${lastCheckinMismatches} mismatches`,
  );

  const future = await scalar(`
    SELECT (SELECT COUNT(*) FROM checkins WHERE checked_in > NOW() OR checked_out > NOW())
         + (SELECT COUNT(*) FROM payments WHERE paid_at > NOW())`);
  check('I3', 'No future timestamps', future === 0, `${future} future rows`);

  const { rows: revenue } = await client.query(`
    SELECT g.name, COALESCE(SUM(p.amount), 0) AS total
      FROM gyms g
      LEFT JOIN payments p ON p.gym_id = g.id AND p.paid_at >= NOW() - INTERVAL '30 days'
     GROUP BY g.name
     ORDER BY total DESC`);
  const slugByName = Object.fromEntries(GYM_DIRECTORY.map((gym) => [gym.name, gym.slug]));
  const outOfBand = revenue.filter((row) => {
    const band = THIRTY_DAY_REVENUE_BANDS[slugByName[row.name]];
    return !band || row.total < band.min || row.total > band.max;
  });
  const rankingMatches =
    revenue.map((row) => slugByName[row.name]).join() ===
    Object.keys(THIRTY_DAY_REVENUE_BANDS).join();
  check(
    'I4',
    'Every gym inside its 30-day revenue band, in expected rank',
    outOfBand.length === 0 && rankingMatches,
    outOfBand.length
      ? `out of band: ${outOfBand.map((row) => `${row.name} ${row.total}`).join(', ')}`
      : rankingMatches
        ? 'all 10 within band'
        : 'ranking differs from specification order',
  );

  const { rows: tiers } = await client.query(`
    SELECT COUNT(*) FILTER (WHERE last_checkin_at <= NOW() - INTERVAL '45 days'
                              AND last_checkin_at >= NOW() - INTERVAL '60 days') AS high,
           COUNT(*) FILTER (WHERE last_checkin_at < NOW() - INTERVAL '60 days') AS critical
      FROM members WHERE status = 'active'`);
  check(
    'I5',
    'Churn tiers (HIGH >= 150, CRITICAL >= 80)',
    tiers[0].high >= 150 && tiers[0].critical >= 80,
    `HIGH ${tiers[0].high}, CRITICAL ${tiers[0].critical}`,
  );

  const { rows: prices } = await client.query(
    'SELECT plan_type, ARRAY_AGG(DISTINCT amount) AS amounts FROM payments WHERE source = $1 GROUP BY plan_type',
    ['seed'],
  );
  const priceDefects = prices.filter(
    (row) => row.amounts.length !== 1 || row.amounts[0] !== PLAN_PRICES_INR[row.plan_type],
  );
  check(
    'I6',
    'Seeded payments use exact plan prices',
    priceDefects.length === 0,
    priceDefects.length ? JSON.stringify(priceDefects) : '₹1,499 / ₹3,999 / ₹11,999',
  );

  const renewals = await scalar("SELECT COUNT(*) FROM members WHERE member_type = 'renewal'");
  check('I7', 'Renewal members', renewals === SEED_VOLUMES.renewalMembers, `${renewals}`);

  const { rows: heat } = await client.query(`
    SELECT COALESCE(SUM(checkin_count) FILTER (WHERE hour_of_day BETWEEN 7 AND 9), 0) / 3.0 AS rush_per_hour,
           COALESCE(SUM(checkin_count) FILTER (WHERE hour_of_day BETWEEN 14 AND 16), 0) / 3.0 AS afternoon_per_hour
      FROM gym_hourly_stats`);
  const ratio =
    heat[0].afternoon_per_hour > 0 ? heat[0].rush_per_hour / heat[0].afternoon_per_hour : 0;
  check(
    'I8',
    'Heatmap shows peaks (morning rush ≥ 3× afternoon)',
    ratio >= 3,
    `ratio ${ratio.toFixed(2)}`,
  );

  const seededAnomalies = await scalar('SELECT COUNT(*) FROM anomalies WHERE detected_at < $1', [
    seededAt,
  ]);
  check(
    'I9',
    'Seed inserted no anomaly rows',
    seededAnomalies === 0,
    `${seededAnomalies} rows before seed time`,
  );

  const sameDay = await scalar(
    "SELECT ($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date = CURRENT_DATE",
    [seededAt],
  );
  if (sameDay) {
    const { rows: drop } = await client.query(`
      SELECT g.name,
             COALESCE(SUM(p.amount) FILTER (WHERE p.paid_at >= CURRENT_DATE), 0) AS today,
             COALESCE(SUM(p.amount) FILTER (WHERE p.paid_at >= CURRENT_DATE - 7 AND p.paid_at < CURRENT_DATE - 6), 0) AS last_week
        FROM gyms g LEFT JOIN payments p ON p.gym_id = g.id AND p.source = 'seed'
       GROUP BY g.name`);
    const dropping = drop
      .filter((row) => row.last_week > 0 && row.today <= 0.7 * row.last_week)
      .map((row) => row.name);
    check(
      'I10',
      'Only Salt Lake meets the revenue-drop condition',
      dropping.length === 1 && /Salt Lake/.test(dropping[0]),
      dropping.join(', ') || 'none',
    );
  } else {
    results.push({
      id: 'I10',
      name: 'Only Salt Lake meets the revenue-drop condition',
      status: 'SKIP',
      detail: 'seed was applied on an earlier day',
    });
  }

  const silence = await scalar(
    `
    SELECT EXTRACT(EPOCH FROM ($1::timestamptz - MAX(c.checked_in))) / 60
      FROM checkins c JOIN gyms g ON g.id = c.gym_id
     WHERE g.name ILIKE '%Velachery%' AND c.checked_in <= $1::timestamptz`,
    [seededAt],
  );
  check(
    'I11',
    'Velachery silent ≥ 2 h 10 min at seed time',
    silence >= 130,
    `${Math.round(silence)} minutes`,
  );

  const meta = await scalar("SELECT value FROM seed_meta WHERE key = 'seed'");
  check(
    'I12',
    'Seed watermark recorded',
    Boolean(meta?.counts),
    JSON.stringify(meta?.counts ?? {}),
  );
} finally {
  await client.end();
}

const width = Math.max(...results.map((result) => result.name.length));
for (const result of results) {
  const marker = result.status === 'PASS' ? '✔' : result.status === 'SKIP' ? '–' : '✘';
  console.log(
    `${marker} ${result.id.padEnd(4)} ${result.name.padEnd(width)}  ${result.status}  ${result.detail}`,
  );
}
const failed = results.filter((result) => result.status === 'FAIL').length;
console.log(
  `\n${results.length - failed} of ${results.length} checks passed${failed ? `, ${failed} failed` : ''}.`,
);
process.exit(failed ? 1 : 0);
