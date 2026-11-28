/**
 * Retries an async operation with exponential backoff and full jitter.
 *
 * Full jitter spreads reconnect attempts from many processes across the whole backoff window,
 * which avoids synchronised retry storms against a recovering dependency.
 *
 * @template T
 * @param {(attempt: number) => Promise<T>} operation Receives the 1-based attempt number.
 * @param {object} options
 * @param {number} options.attempts Maximum number of attempts, including the first.
 * @param {number} options.baseDelayMs Delay ceiling before the second attempt.
 * @param {number} options.maxDelayMs Upper bound on any single delay.
 * @param {(info: { attempt: number, delayMs: number, error: unknown }) => void} [options.onRetry]
 * @param {(ms: number) => Promise<void>} [options.sleep] Injected for deterministic tests.
 * @param {() => number} [options.random] Injected for deterministic tests.
 * @returns {Promise<T>}
 * @throws The last error once all attempts are exhausted.
 */
export async function retryWithBackoff(
  operation,
  { attempts, baseDelayMs, maxDelayMs, onRetry, sleep = defaultSleep, random = Math.random },
) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;
      if (attempt === attempts) {
        break;
      }
      const ceiling = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const delayMs = Math.round(random() * ceiling);
      onRetry?.({ attempt, delayMs, error });
      await sleep(delayMs);
    }
  }
  throw lastError;
}

/** @param {number} ms */
function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
