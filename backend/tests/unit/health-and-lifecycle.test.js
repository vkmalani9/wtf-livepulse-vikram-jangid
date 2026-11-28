import { ReadinessRegistry } from '../../src/platform/health.js';
import { ShutdownCoordinator } from '../../src/platform/lifecycle.js';
import { silentLogger } from '../../src/platform/logger.js';

describe('ReadinessRegistry', () => {
  it('is ready when every check passes', async () => {
    const registry = new ReadinessRegistry();
    registry.register('database', async () => undefined);
    registry.register('listener', async () => undefined);
    await expect(registry.evaluate()).resolves.toEqual({
      ready: true,
      checks: [
        { name: 'database', ok: true },
        { name: 'listener', ok: true },
      ],
    });
  });

  it('reports failing checks with a reason', async () => {
    const registry = new ReadinessRegistry();
    registry.register('database', async () => {
      throw new Error('connection refused');
    });
    const result = await registry.evaluate();
    expect(result.ready).toBe(false);
    expect(result.checks).toEqual([{ name: 'database', ok: false, detail: 'connection refused' }]);
  });

  it('fails checks that exceed the timeout', async () => {
    const registry = new ReadinessRegistry({ timeoutMs: 20 });
    registry.register('slow', () => new Promise((resolve) => setTimeout(resolve, 200)));
    const result = await registry.evaluate();
    expect(result.checks[0]).toEqual({ name: 'slow', ok: false, detail: 'timed out after 20 ms' });
  });

  it('turns not-ready while draining', async () => {
    const registry = new ReadinessRegistry();
    registry.register('database', async () => undefined);
    registry.markDraining();
    const result = await registry.evaluate();
    expect(result.ready).toBe(false);
    expect(result.checks.at(-1)).toEqual({ name: 'lifecycle', ok: false, detail: 'shutting down' });
  });

  it('rejects duplicate check names', () => {
    const registry = new ReadinessRegistry();
    registry.register('database', async () => undefined);
    expect(() => registry.register('database', async () => undefined)).toThrow(
      /already registered/,
    );
  });
});

describe('ShutdownCoordinator', () => {
  it('runs hooks in registration order exactly once and exits cleanly', async () => {
    /** @type {string[]} */
    const order = [];
    /** @type {number[]} */
    const exits = [];
    const coordinator = new ShutdownCoordinator({
      logger: silentLogger,
      timeoutMs: 1000,
      exit: (code) => exits.push(code),
    });
    coordinator.register('http', () => {
      order.push('http');
    });
    coordinator.register('database', async () => {
      order.push('database');
    });
    await Promise.all([coordinator.shutdown('SIGTERM'), coordinator.shutdown('SIGINT')]);
    expect(order).toEqual(['http', 'database']);
    expect(exits).toEqual([0]);
  });

  it('continues after a failing hook and exits with a failure code', async () => {
    /** @type {string[]} */
    const order = [];
    /** @type {number[]} */
    const exits = [];
    const coordinator = new ShutdownCoordinator({
      logger: silentLogger,
      timeoutMs: 1000,
      exit: (code) => exits.push(code),
    });
    coordinator.register('jobs', () => {
      throw new Error('stuck');
    });
    coordinator.register('database', () => {
      order.push('database');
    });
    await coordinator.shutdown('SIGTERM');
    expect(order).toEqual(['database']);
    expect(exits).toEqual([1]);
  });
});
