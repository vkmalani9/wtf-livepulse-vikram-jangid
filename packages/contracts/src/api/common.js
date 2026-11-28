import { z } from 'zod';

/** RFC 4122 UUID, validated before any value reaches SQL. */
export const Uuid = z.string().uuid();

/** ISO-8601 timestamp with an explicit UTC offset. */
export const IsoDateTime = z.string().datetime({ offset: true });

/** Rupee amount with two decimals of precision. */
export const Money = z.number().finite().nonnegative();

export const Percentage = z.number().finite().min(0);

export const ClockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** Path parameters for routes addressed by a resource id. */
export const IdParams = z.object({ id: Uuid }).strict();

/** Uniform error body returned by every failing request. */
export const ErrorEnvelope = z
  .object({
    error: z
      .object({
        code: z.string(),
        message: z.string(),
        requestId: z.string().optional(),
        details: z.array(z.object({ path: z.string(), issue: z.string() }).strict()).optional(),
      })
      .strict(),
  })
  .strict();

/** Stable error codes; HTTP status is derived from the code by the error handler. */
export const ERROR_CODES = Object.freeze({
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  NOT_FOUND: 'NOT_FOUND',
  ANOMALY_NOT_DISMISSIBLE: 'ANOMALY_NOT_DISMISSIBLE',
  ANOMALY_ALREADY_RESOLVED: 'ANOMALY_ALREADY_RESOLVED',
  RATE_LIMITED: 'RATE_LIMITED',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  INTERNAL: 'INTERNAL',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
});
