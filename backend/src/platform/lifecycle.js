/**
 * @typedef {() => Promise<void> | void} ShutdownHook
 */

/**
 * Coordinates graceful shutdown. Hooks run sequentially in registration order, so components
 * are registered from the outside in: stop accepting traffic, stop jobs, close sockets, and
 * release database connections last.
 */
export class ShutdownCoordinator {
  /**
   * @param {{ logger: import('pino').Logger, timeoutMs: number, exit?: (code: number) => void }} options
   */
  constructor({ logger, timeoutMs, exit = (code) => process.exit(code) }) {
    this.logger = logger;
    this.timeoutMs = timeoutMs;
    this.exit = exit;
    /** @type {{ name: string, hook: ShutdownHook }[]} */
    this.hooks = [];
    /** @type {Promise<void> | null} */
    this.inFlight = null;
  }

  /**
   * @param {string} name
   * @param {ShutdownHook} hook
   */
  register(name, hook) {
    this.hooks.push({ name, hook });
  }

  /**
   * Runs every hook once. Concurrent calls share the same shutdown.
   *
   * @param {string} reason
   * @returns {Promise<void>}
   */
  shutdown(reason) {
    if (!this.inFlight) {
      this.inFlight = this.#run(reason);
    }
    return this.inFlight;
  }

  /** Installs SIGTERM / SIGINT handlers that trigger shutdown and exit. */
  installSignalHandlers() {
    for (const signal of /** @type {const} */ (['SIGTERM', 'SIGINT'])) {
      process.once(signal, () => {
        void this.shutdown(signal);
      });
    }
  }

  /** @param {string} reason */
  async #run(reason) {
    this.logger.info({ reason }, 'shutdown started');
    const deadline = setTimeout(() => {
      this.logger.error({ timeoutMs: this.timeoutMs }, 'shutdown timed out');
      this.exit(1);
    }, this.timeoutMs);
    deadline.unref();

    let failed = false;
    for (const { name, hook } of this.hooks) {
      try {
        await hook();
        this.logger.debug({ hook: name }, 'shutdown hook completed');
      } catch (error) {
        failed = true;
        this.logger.error({ hook: name, err: error }, 'shutdown hook failed');
      }
    }
    clearTimeout(deadline);
    this.logger.info({ reason }, 'shutdown complete');
    this.exit(failed ? 1 : 0);
  }
}
