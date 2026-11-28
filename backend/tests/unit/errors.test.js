import { z } from 'zod';
import {
  AppError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
  detailsFromZodIssues,
  toErrorEnvelope,
} from '../../src/platform/errors.js';

describe('application errors', () => {
  it('derive HTTP status from the error code', () => {
    expect(new ValidationError([]).status).toBe(400);
    expect(new AppError('ANOMALY_NOT_DISMISSIBLE', 'critical').status).toBe(403);
    expect(new NotFoundError().status).toBe(404);
    expect(new AppError('ANOMALY_ALREADY_RESOLVED', 'resolved').status).toBe(409);
    expect(new AppError('RATE_LIMITED', 'slow down').status).toBe(429);
    expect(new ServiceUnavailableError().status).toBe(503);
  });

  it('build the public envelope with request id and details only when present', () => {
    expect(toErrorEnvelope(new NotFoundError('Gym not found'), 'req-12345678')).toEqual({
      error: { code: 'NOT_FOUND', message: 'Gym not found', requestId: 'req-12345678' },
    });
    const withDetails = toErrorEnvelope(new ValidationError([{ path: 'query.x', issue: 'bad' }]));
    expect(withDetails.error.details).toEqual([{ path: 'query.x', issue: 'bad' }]);
    expect(withDetails.error).not.toHaveProperty('requestId');
  });

  it('flatten zod issues into dotted paths prefixed by the request part', () => {
    const result = z.object({ range: z.enum(['7d', '30d']) }).safeParse({ range: '1y' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(detailsFromZodIssues(result.error.issues, 'query')).toEqual([
        { path: 'query.range', issue: expect.any(String) },
      ]);
    }
  });
});
