/**
 * Asserts that a value satisfies a contract schema, reporting the failing paths when it does not.
 *
 * @param {import('zod').ZodTypeAny} schema
 * @param {unknown} value
 */
export function expectContract(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new Error(
      `Contract violation:\n${result.error.issues
        .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
        .join('\n')}`,
    );
  }
}

/**
 * Polls a condition until it holds or the timeout elapses.
 *
 * @template T
 * @param {() => T | undefined | null | false | Promise<T | undefined | null | false>} probe
 * @param {{ timeoutMs?: number, intervalMs?: number, description?: string }} [options]
 * @returns {Promise<T>}
 */
export async function waitFor(
  probe,
  { timeoutMs = 5_000, intervalMs = 25, description = 'condition' } = {},
) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value) {
      return value;
    }
    if (Date.now() > deadline) {
      throw new Error(`Timed out after ${timeoutMs} ms waiting for ${description}`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
