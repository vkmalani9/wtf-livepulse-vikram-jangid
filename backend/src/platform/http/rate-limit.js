import { rateLimit } from 'express-rate-limit';
import { ERROR_CODES } from '@livepulse/contracts/api';
import { AppError } from '../errors.js';

const WINDOW_MS = 60_000;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Per-client rate limits: a generous budget for reads and a tight one for state-changing
 * calls such as simulator control and anomaly dismissal.
 *
 * @param {{ readPerMinute?: number, writePerMinute?: number }} [options]
 * @returns {import('express').RequestHandler}
 */
export function apiRateLimits({ readPerMinute = 300, writePerMinute = 30 } = {}) {
  /** @param {number} limit */
  const limiter = (limit) =>
    rateLimit({
      windowMs: WINDOW_MS,
      limit,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (_req, _res, next) =>
        next(new AppError(ERROR_CODES.RATE_LIMITED, 'Too many requests, retry shortly')),
    });
  const read = limiter(readPerMinute);
  const write = limiter(writePerMinute);
  return (req, res, next) => (SAFE_METHODS.has(req.method) ? read : write)(req, res, next);
}
