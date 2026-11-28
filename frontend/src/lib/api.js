const DEFAULT_TIMEOUT_MS = 8_000;

/** Error raised for any failed API call, carrying a message fit to show in a panel. */
export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {{ status: number, code: string, requestId?: string }} details
   */
  constructor(message, { status, code, requestId }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

/**
 * Same-origin JSON request with a timeout. Every failure becomes an `ApiError`: server errors
 * keep the envelope's code and message; network failures and timeouts get a plain-language
 * explanation. Aborts requested by the caller are rethrown untouched so callers can ignore them.
 *
 * @param {string} path Path below `/api`.
 * @param {{ method?: string, body?: unknown, signal?: AbortSignal, timeoutMs?: number }} [options]
 */
async function request(
  path,
  { method = 'GET', body, signal, timeoutMs = DEFAULT_TIMEOUT_MS } = {},
) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener('abort', forwardAbort);

  try {
    const response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) {
      throw new ApiError(data?.error?.message ?? `Request failed with status ${response.status}`, {
        status: response.status,
        code: data?.error?.code ?? 'HTTP_ERROR',
        requestId: data?.error?.requestId,
      });
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (signal?.aborted) {
      throw error;
    }
    throw new ApiError(
      timedOut
        ? 'The LivePulse API took too long to respond.'
        : 'The LivePulse API is unreachable.',
      { status: 0, code: timedOut ? 'TIMEOUT' : 'NETWORK' },
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

/** Typed endpoints of the LivePulse API. */
export const api = {
  gyms: () => request('/gyms'),

  /** @param {string} id @param {'7d' | '30d' | '90d'} dateRange @param {AbortSignal} [signal] */
  gymAnalytics: (id, dateRange, signal) =>
    request(`/gyms/${encodeURIComponent(id)}/analytics?dateRange=${dateRange}`, { signal }),

  /** @param {AbortSignal} [signal] */
  crossGymRevenue: (signal) => request('/analytics/cross-gym', { signal }),

  anomalies: () => request('/anomalies?include=resolved_24h,dismissed'),

  /** @param {string} id */
  dismissAnomaly: (id) =>
    request(`/anomalies/${encodeURIComponent(id)}/dismiss`, { method: 'PATCH' }),

  recentEvents: () => request('/events/recent?limit=20'),

  simulatorStatus: () => request('/simulator/status'),

  /** @param {1 | 5 | 10} speed */
  startSimulator: (speed) => request('/simulator/start', { method: 'POST', body: { speed } }),

  stopSimulator: () => request('/simulator/stop', { method: 'POST' }),

  resetSimulator: () => request('/simulator/reset', { method: 'POST', timeoutMs: 30_000 }),
};
