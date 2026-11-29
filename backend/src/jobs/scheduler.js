/**
 * Advisory lock that elects the single process allowed to run background jobs. Any stable
 * 64-bit value distinct from the seed lock works.
 */
export const JOB_LEADER_LOCK_KEY = 7_311_920_402;

const LEADERSHIP_RETRY_MS = 10_000;
const STOP_WAIT_MS = 5_000;

/**
 * @typedef {object} JobDefinition
 * @property {string} name
 * @property {number} intervalMs
 * @property {() => Promise<unknown>} run
 * @property {boolean} [runOnStart] Run once as soon as leadership is acquired.
 */

/**
 * Interval scheduler with two guarantees:
 *   * single-flight: a job never overlaps itself; a tick that finds the previous run still in
 *     progress is skipped rather than queued;
 *   * single leader: jobs run only in the process holding a session-level advisory lock, so
 *     running several backend replicas never doubles simulator ticks or detection cycles.
 */
export class Scheduler {
  /**
   * @param {{ pool: import('pg').Pool, logger: import('pino').Logger, metrics?: import('../platform/metrics.js').Metrics, leadershipRetryMs?: number }} deps
   */
  constructor({ pool, logger, metrics, leadershipRetryMs = LEADERSHIP_RETRY_MS }) {
    this.pool = pool;
    this.leadershipRetryMs = leadershipRetryMs;
    this.logger = logger;
    this.metrics = metrics;
    /** @type {Array<JobDefinition & { running: boolean, timer?: NodeJS.Timeout }>} */
    this.jobs = [];
    this.leader = false;
    /** @type {import('pg').PoolClient | null} */
    this.leaderClient = null;
    /** @type {NodeJS.Timeout | null} */
    this.leadershipTimer = null;
    this.stopped = false;
  }

  /** @param {JobDefinition} job */
  register(job) {
    this.jobs.push({ ...job, running: false });
    return this;
  }

  async start() {
    this.stopped = false;
    await this.#tryAcquireLeadership();
    if (!this.leader) {
      this.#retryLeadership();
    }
    for (const job of this.jobs) {
      job.timer = setInterval(() => void this.#run(job), job.intervalMs);
    }
  }

  /** Runs a registered job immediately, outside its schedule (still single-flight). @param {string} name */
  async runNow(name) {
    const job = this.jobs.find((candidate) => candidate.name === name);
    if (job) {
      await this.#run(job);
    }
  }

  async stop() {
    this.stopped = true;
    if (this.leadershipTimer) clearInterval(this.leadershipTimer);
    for (const job of this.jobs) {
      if (job.timer) clearInterval(job.timer);
    }
    const deadline = Date.now() + STOP_WAIT_MS;
    while (this.jobs.some((job) => job.running) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (this.leaderClient) {
      await this.leaderClient
        .query('SELECT pg_advisory_unlock($1)', [JOB_LEADER_LOCK_KEY])
        .catch(() => undefined);
      this.leaderClient.release();
      this.leaderClient = null;
    }
    this.leader = false;
  }

  async #tryAcquireLeadership() {
    if (this.leader) {
      return;
    }
    /** @type {import('pg').PoolClient} */
    let client;
    try {
      client = await this.pool.connect();
    } catch (error) {
      // Database unavailable; the retry timer tries again.
      this.logger.warn({ err: error }, 'could not connect to acquire job leadership');
      return;
    }
    try {
      const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS acquired', [
        JOB_LEADER_LOCK_KEY,
      ]);
      if (!rows[0].acquired) {
        client.release();
        this.logger.info('another instance runs background jobs; standing by');
        return;
      }
      // The lock lives as long as this session, so the connection is held for the process life.
      // A checked-out client has no pool error handler: if the database drops it, the error
      // must be handled here or Node would treat it as unhandled and stop the process.
      client.on('error', (error) => this.#loseLeadership(client, error));
      this.leaderClient = client;
      this.leader = true;
      if (this.leadershipTimer) clearInterval(this.leadershipTimer);
      this.leadershipTimer = null;
      this.logger.info({ jobs: this.jobs.map((job) => job.name) }, 'background jobs started');
      for (const job of this.jobs.filter((candidate) => candidate.runOnStart)) {
        void this.#run(job);
      }
    } catch (error) {
      client.release();
      this.logger.warn({ err: error }, 'could not acquire job leadership');
    }
  }

  #retryLeadership() {
    if (this.leadershipTimer || this.stopped) {
      return;
    }
    this.leadershipTimer = setInterval(
      () => void this.#tryAcquireLeadership(),
      this.leadershipRetryMs,
    );
    this.leadershipTimer.unref();
  }

  /**
   * The session holding the advisory lock is gone, and the lock with it. Jobs pause (each run
   * checks leadership) until the lock is acquired again on a new connection.
   *
   * @param {import('pg').PoolClient} client
   * @param {Error} error
   */
  #loseLeadership(client, error) {
    if (this.leaderClient !== client) {
      return;
    }
    this.logger.warn({ err: error }, 'job leadership lost with the database connection; retrying');
    this.leader = false;
    this.leaderClient = null;
    client.release(error);
    this.#retryLeadership();
  }

  /** @param {JobDefinition & { running: boolean }} job */
  async #run(job) {
    if (!this.leader || job.running) {
      return;
    }
    job.running = true;
    const startedAt = performance.now();
    /** @type {'success' | 'failure'} */
    let outcome = 'success';
    try {
      await job.run();
    } catch (error) {
      outcome = 'failure';
      this.logger.error({ job: job.name, err: error }, 'background job failed');
    } finally {
      job.running = false;
      const elapsedMs = performance.now() - startedAt;
      this.metrics?.observeJob({ job: job.name, outcome, seconds: elapsedMs / 1e3 });
      const durationMs = Math.round(elapsedMs);
      if (durationMs > job.intervalMs) {
        this.logger.warn({ job: job.name, durationMs }, 'background job exceeded its interval');
      }
    }
  }
}
