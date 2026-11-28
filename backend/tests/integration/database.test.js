import { createDatabase, getDatabase } from '../../src/db/pool.js';
import { silentLogger } from '../../src/platform/logger.js';
import { testConnectionStrings } from '../support/database.js';

const urls = testConnectionStrings();
const config = {
  appUrl: urls.app,
  adminUrl: urls.admin,
  poolMax: 2,
  statementTimeoutMs: 2_000,
  connectAttempts: 2,
};

describe('database access layer', () => {
  /** @type {ReturnType<typeof createDatabase>} */
  let database;

  beforeAll(() => {
    database = createDatabase({ config, logger: silentLogger });
  });

  afterAll(async () => {
    await database.close();
  });

  it('connects as the application role in the business timezone', async () => {
    await database.waitUntilReachable();
    const { rows } = await database.app.query('SELECT current_user, current_setting($1) AS tz', [
      'TimeZone',
    ]);
    expect(rows[0]).toEqual({ current_user: 'livepulse_app', tz: 'Asia/Kolkata' });
  });

  it('returns counts and money as numbers', async () => {
    const { rows } = await database.app.query('SELECT COUNT(*) AS n, 1499.50::numeric AS amount');
    expect(rows[0]).toEqual({ n: 1, amount: 1499.5 });
  });

  it('commits successful transactions and rolls back failed ones', async () => {
    const result = await database.withTransaction(database.app, async (client) => {
      const { rows } = await client.query('SELECT 42 AS answer');
      return rows[0].answer;
    });
    expect(result).toBe(42);

    await expect(
      database.withTransaction(database.admin, async (client) => {
        await client.query("UPDATE gyms SET address = 'rolled back' WHERE status = 'active'");
        throw new Error('abort');
      }),
    ).rejects.toThrow('abort');
    const { rows } = await database.admin.query(
      "SELECT COUNT(*) AS n FROM gyms WHERE address = 'rolled back'",
    );
    expect(rows[0].n).toBe(0);
  });

  it('denies schema changes to the application role', async () => {
    await expect(database.app.query('CREATE TABLE intruder (id int)')).rejects.toThrow(
      /permission denied/,
    );
  });

  it('gives up after the configured attempts when the server is unreachable', async () => {
    const unreachable = createDatabase({
      config: {
        ...config,
        appUrl: 'postgres://nobody:nothing@127.0.0.1:1/none',
        adminUrl: 'postgres://nobody:nothing@127.0.0.1:1/none',
        connectAttempts: 2,
      },
      logger: silentLogger,
    });
    await expect(unreachable.waitUntilReachable()).rejects.toThrow();
    await unreachable.close();
  });

  it('exposes a process-wide singleton once initialised', async () => {
    expect(() => getDatabase()).toThrow(/not been initialised/);
    const first = getDatabase({ config, logger: silentLogger });
    expect(getDatabase()).toBe(first);
    await first.close();
  });
});
