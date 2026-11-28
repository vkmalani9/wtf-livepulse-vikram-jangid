/**
 * @typedef {() => Promise<void>} ReadinessCheck Resolves when healthy, rejects otherwise.
 * @typedef {{ name: string, ok: boolean, detail?: string }} CheckResult
 */

const DEFAULT_CHECK_TIMEOUT_MS = 1_000;

/**
 * Collects readiness checks contributed by platform components and domain modules.
 *
 * Components register their own checks, so the readiness endpoint grows with the system
 * without the HTTP layer knowing about databases, listeners or seed state.
 */
export class ReadinessRegistry {
  /** @param {{ timeoutMs?: number }} [options] */
  constructor({ timeoutMs = DEFAULT_CHECK_TIMEOUT_MS } = {}) {
    /** @type {Map<string, ReadinessCheck>} */
    this.checks = new Map();
    this.timeoutMs = timeoutMs;
    this.draining = false;
  }

  /**
   * @param {string} name Unique, stable check name shown in the readiness response.
   * @param {ReadinessCheck} check
   */
  register(name, check) {
    if (this.checks.has(name)) {
      throw new Error(`Readiness check already registered: ${name}`);
    }
    this.checks.set(name, check);
  }

  /** Marks the process as shutting down so load balancers stop routing to it. */
  markDraining() {
    this.draining = true;
  }

  /**
   * Runs every check concurrently, each bounded by the timeout.
   *
   * @returns {Promise<{ ready: boolean, checks: CheckResult[] }>}
   */
  async evaluate() {
    const results = await Promise.all(
      [...this.checks].map(async ([name, check]) => {
        try {
          await withTimeout(check(), this.timeoutMs);
          return { name, ok: true };
        } catch (error) {
          return {
            name,
            ok: false,
            detail: error instanceof Error ? error.message : 'check failed',
          };
        }
      }),
    );
    if (this.draining) {
      results.push({ name: 'lifecycle', ok: false, detail: 'shutting down' });
    }
    return { ready: results.every((result) => result.ok), checks: results };
  }
}

/**
 * @template T
 * @param {Promise<T>} promise
 * @param {number} timeoutMs
 * @returns {Promise<T>}
 */
function withTimeout(promise, timeoutMs) {
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${timeoutMs} ms`)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
