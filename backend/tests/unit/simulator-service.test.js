import { SIMULATOR_SETTINGS } from '@livepulse/contracts';
import { createSimulatorService } from '../../src/services/simulatorService.js';
import { silentLogger } from '../../src/platform/logger.js';

const gymStates = async () => [
  {
    id: 'bandra',
    name: 'WTF Gyms — Bandra West',
    capacity: 300,
    opens_at: '05:00',
    closes_at: '23:00',
    occupancy: 10,
  },
];

/** @param {Partial<ReturnType<typeof import('../../src/repositories/simulatorRepository.js').createSimulatorRepository>>} overrides */
function build(overrides = {}) {
  /** @type {string[]} */
  const events = [];
  const service = createSimulatorService({
    simulator: {
      gymStates,
      applyTick: async () => ({ checkins: 1, checkouts: 0, payments: 0 }),
      resetToBaseline: async () => ({ sessions_restored: 341 }),
      ...overrides,
    },
    logger: silentLogger,
    afterReset: async () => void events.push('afterReset'),
    onStateChange: (state) => events.push(`state:${state.status}:${state.speed}`),
    requestTick: () => events.push('tick-requested'),
  });
  return { service, events };
}

describe('simulator service', () => {
  it('requests an immediate tick when started, but not on a speed change while running', () => {
    const { service, events } = build();
    service.start(5);
    service.start(10);
    expect(events).toEqual(['state:running:5', 'tick-requested', 'state:running:10']);
    expect(service.status().startedAt).not.toBeNull();
  });

  it('ticks only while running', async () => {
    const { service } = build();
    expect(await service.tick()).toBeNull();
    service.start(1);
    expect(await service.tick()).toEqual({ checkins: 1, checkouts: 0, payments: 0 });
  });

  it('pauses with the reason after repeated failures', async () => {
    const { service, events } = build({
      applyTick: async () => {
        throw new Error('database unavailable');
      },
    });
    service.start(1);
    for (let i = 0; i < SIMULATOR_SETTINGS.maxConsecutiveFailures; i += 1) {
      expect(await service.tick()).toBeNull();
    }
    expect(service.status()).toMatchObject({ status: 'paused', lastError: 'database unavailable' });
    expect(events.at(-1)).toBe('state:paused:1');
  });

  it('pauses, restores the baseline and runs post-reset maintenance on reset', async () => {
    const { service, events } = build();
    service.start(5);
    await expect(service.reset()).resolves.toEqual({ sessions_restored: 341 });
    expect(service.status().status).toBe('paused');
    expect(events.slice(-2)).toEqual(['state:paused:5', 'afterReset']);
  });
});
