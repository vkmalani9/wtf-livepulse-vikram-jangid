import { retryWithBackoff } from '../../src/platform/retry.js';

const noSleep = async () => undefined;

describe('retryWithBackoff', () => {
  it('returns as soon as an attempt succeeds', async () => {
    let calls = 0;
    const result = await retryWithBackoff(
      async () => {
        calls += 1;
        if (calls < 3) {
          throw new Error('not yet');
        }
        return 'ok';
      },
      { attempts: 5, baseDelayMs: 100, maxDelayMs: 1000, sleep: noSleep },
    );
    expect(result).toBe('ok');
    expect(calls).toBe(3);
  });

  it('rethrows the last error after exhausting attempts', async () => {
    let calls = 0;
    await expect(
      retryWithBackoff(
        async () => {
          calls += 1;
          throw new Error(`failure ${calls}`);
        },
        { attempts: 3, baseDelayMs: 10, maxDelayMs: 10, sleep: noSleep },
      ),
    ).rejects.toThrow('failure 3');
    expect(calls).toBe(3);
  });

  it('grows the delay ceiling exponentially and caps it', async () => {
    /** @type {number[]} */
    const delays = [];
    await expect(
      retryWithBackoff(
        async () => {
          throw new Error('down');
        },
        {
          attempts: 6,
          baseDelayMs: 100,
          maxDelayMs: 1000,
          sleep: noSleep,
          random: () => 1,
          onRetry: ({ delayMs }) => delays.push(delayMs),
        },
      ),
    ).rejects.toThrow('down');
    expect(delays).toEqual([100, 200, 400, 800, 1000]);
  });

  it('applies full jitter within the ceiling', async () => {
    /** @type {number[]} */
    const delays = [];
    await retryWithBackoff(
      async (attempt) => {
        if (attempt < 3) {
          throw new Error('retry');
        }
      },
      {
        attempts: 3,
        baseDelayMs: 1000,
        maxDelayMs: 8000,
        sleep: noSleep,
        random: () => 0.5,
        onRetry: ({ delayMs }) => delays.push(delayMs),
      },
    );
    expect(delays).toEqual([500, 1000]);
  });
});
