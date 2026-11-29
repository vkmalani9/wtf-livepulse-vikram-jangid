import { z } from 'zod';
import {
  ANOMALY_LIST_INCLUDES,
  ANOMALY_SEVERITIES,
  ANOMALY_STATUSES,
  ANOMALY_TYPES,
} from '../enums.js';
import { IsoDateTime, Uuid } from './common.js';

/**
 * Comma-separated `include` list, e.g. `resolved_24h,dismissed`. Parsed into a de-duplicated
 * array so handlers never deal with raw strings.
 */
const IncludeList = z
  .string()
  .transform((raw) => [
    ...new Set(
      raw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ])
  .pipe(z.array(z.enum(ANOMALY_LIST_INCLUDES)))
  .describe(`Comma-separated list of: ${ANOMALY_LIST_INCLUDES.join(', ')}`);

/** Query of `GET /api/anomalies`. */
export const AnomaliesQuery = z
  .object({
    gym_id: Uuid.optional(),
    severity: z.enum(ANOMALY_SEVERITIES).optional(),
    include: IncludeList.optional(),
  })
  .strict();

/** Anomaly as returned by the list and dismiss endpoints. */
export const Anomaly = z
  .object({
    id: Uuid,
    gym_id: Uuid,
    gym_name: z.string(),
    type: z.enum(ANOMALY_TYPES),
    severity: z.enum(ANOMALY_SEVERITIES),
    message: z.string(),
    status: z.enum(ANOMALY_STATUSES),
    detected_at: IsoDateTime,
    resolved_at: IsoDateTime.nullable(),
  })
  .strict();

export const AnomalyList = z.array(Anomaly);
