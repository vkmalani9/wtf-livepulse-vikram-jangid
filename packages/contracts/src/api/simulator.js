import { z } from 'zod';
import { SIMULATOR_SPEEDS, SIMULATOR_STATES } from '../enums.js';
import { IsoDateTime } from './common.js';

const Speed = z.union([z.literal(1), z.literal(5), z.literal(10)]);

/** Body of `POST /api/simulator/start`. */
export const SimulatorStartBody = z.object({ speed: Speed }).strict();

export const SimulatorRunningResponse = z
  .object({ status: z.literal('running'), speed: Speed })
  .strict();

export const SimulatorPausedResponse = z.object({ status: z.literal('paused') }).strict();

export const SimulatorResetResponse = z.object({ status: z.literal('reset') }).strict();

/** Response of `GET /api/simulator/status`. */
export const SimulatorStatus = z
  .object({
    status: z.enum(SIMULATOR_STATES),
    speed: Speed,
    started_at: IsoDateTime.nullable(),
    last_error: z.string().nullable(),
  })
  .strict();

export { SIMULATOR_SPEEDS };
