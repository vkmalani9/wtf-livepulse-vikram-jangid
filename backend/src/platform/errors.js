import { ERROR_CODES } from '@livepulse/contracts/api';

/** HTTP status for each stable error code. */
const STATUS_BY_CODE = Object.freeze({
  [ERROR_CODES.VALIDATION_FAILED]: 400,
  [ERROR_CODES.ANOMALY_NOT_DISMISSIBLE]: 403,
  [ERROR_CODES.NOT_FOUND]: 404,
  [ERROR_CODES.ANOMALY_ALREADY_RESOLVED]: 409,
  [ERROR_CODES.PAYLOAD_TOO_LARGE]: 413,
  [ERROR_CODES.RATE_LIMITED]: 429,
  [ERROR_CODES.INTERNAL]: 500,
  [ERROR_CODES.SERVICE_UNAVAILABLE]: 503,
});

/**
 * @typedef {{ path: string, issue: string }} ErrorDetail
 */

/** Base class for every error that is safe to describe to an API client. */
export class AppError extends Error {
  /**
   * @param {keyof typeof ERROR_CODES} code
   * @param {string} message Client-facing message; must not contain internal details.
   * @param {{ details?: ErrorDetail[], cause?: unknown }} [options]
   */
  constructor(code, message, { details, cause } = {}) {
    super(message, { cause });
    this.name = 'AppError';
    this.code = code;
    this.status = STATUS_BY_CODE[code] ?? 500;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  /**
   * @param {ErrorDetail[]} details
   * @param {string} [message]
   */
  constructor(details, message = 'Request validation failed') {
    super(ERROR_CODES.VALIDATION_FAILED, message, { details });
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends AppError {
  /** @param {string} [message] */
  constructor(message = 'Resource not found') {
    super(ERROR_CODES.NOT_FOUND, message);
    this.name = 'NotFoundError';
  }
}

export class ServiceUnavailableError extends AppError {
  /**
   * @param {string} [message]
   * @param {unknown} [cause]
   */
  constructor(message = 'Service temporarily unavailable', cause) {
    super(ERROR_CODES.SERVICE_UNAVAILABLE, message, { cause });
    this.name = 'ServiceUnavailableError';
  }
}

/**
 * Converts zod issues to the public detail format.
 *
 * @param {import('zod').ZodIssue[]} issues
 * @param {string} [prefix] Request part the issues belong to, e.g. `query`.
 * @returns {ErrorDetail[]}
 */
export function detailsFromZodIssues(issues, prefix) {
  return issues.map((issue) => ({
    path: [prefix, ...issue.path]
      .filter((segment) => segment !== undefined && segment !== '')
      .join('.'),
    issue: issue.message,
  }));
}

/**
 * Builds the error envelope for a response.
 *
 * @param {AppError} error
 * @param {string} [requestId]
 * @returns {{ error: { code: string, message: string, requestId?: string, details?: ErrorDetail[] } }}
 */
export function toErrorEnvelope(error, requestId) {
  return {
    error: {
      code: error.code,
      message: error.message,
      ...(requestId ? { requestId } : {}),
      ...(error.details?.length ? { details: error.details } : {}),
    },
  };
}
