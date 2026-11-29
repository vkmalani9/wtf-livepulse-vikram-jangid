import { Router } from 'express';
import request from 'supertest';
import { AnalyticsQuery, IdParams } from '@livepulse/contracts/api';
import { createApp } from '../../src/app.js';
import { ReadinessRegistry } from '../../src/platform/health.js';
import { validate } from '../../src/platform/http/validate.js';
import { silentLogger } from '../../src/platform/logger.js';

const config = { allowedOrigins: ['http://localhost:3000'], trustProxyHops: 1 };

/** A probe module exercising validation and error mapping through the real middleware stack. */
function probeModule() {
  const router = Router();
  router.get('/:id', validate({ params: IdParams, query: AnalyticsQuery }), (_req, res) =>
    res.json(res.locals.valid),
  );
  router.post('/', validate({ body: AnalyticsQuery }), (_req, res) =>
    res.status(201).json(res.locals.valid.body),
  );
  router.get('/', () => {
    throw new Error('database password is hunter2');
  });
  return { path: '/probe', router };
}

/** @param {(registry: ReadinessRegistry) => void} [configure] */
function buildApp(configure) {
  const readiness = new ReadinessRegistry();
  configure?.(readiness);
  return createApp({ config, logger: silentLogger, readiness, modules: [probeModule()] });
}

const GYM_ID = '0b9f7c34-9a5e-4c1b-8f0e-2f6d2f1c1a11';

describe('HTTP kernel', () => {
  it('serves liveness without dependencies', async () => {
    const response = await request(buildApp()).get('/livez');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('reports readiness from registered checks', async () => {
    const healthy = await request(
      buildApp((r) => r.register('database', async () => undefined)),
    ).get('/readyz');
    expect(healthy.status).toBe(200);
    expect(healthy.body.status).toBe('ready');

    const unhealthy = await request(
      buildApp((r) =>
        r.register('database', async () => {
          throw new Error('connection refused');
        }),
      ),
    ).get('/readyz');
    expect(unhealthy.status).toBe(503);
    expect(unhealthy.body).toEqual({
      status: 'not_ready',
      checks: [{ name: 'database', ok: false, detail: 'connection refused' }],
    });
  });

  it('returns parsed values with contract defaults applied', async () => {
    const response = await request(buildApp()).get(`/api/probe/${GYM_ID}`);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ params: { id: GYM_ID }, query: { dateRange: '30d' } });
  });

  it('rejects invalid params and query with a 400 envelope', async () => {
    const response = await request(buildApp()).get('/api/probe/not-a-uuid?dateRange=1y');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_FAILED');
    expect(response.body.error.details.map((detail) => detail.path)).toEqual(
      expect.arrayContaining(['params.id', 'query.dateRange']),
    );
  });

  it('rejects malformed JSON bodies with a 400 envelope', async () => {
    const response = await request(buildApp())
      .post('/api/probe')
      .set('Content-Type', 'application/json')
      .send('{"dateRange":');
    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({
      code: 'VALIDATION_FAILED',
      message: 'Request body is not valid JSON',
    });
  });

  it('rejects oversized bodies with 413', async () => {
    const response = await request(buildApp())
      .post('/api/probe')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ dateRange: '7d', padding: 'x'.repeat(20_000) }));
    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('returns 404 envelopes for unknown routes', async () => {
    const response = await request(buildApp()).get('/api/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(response.body.error.requestId).toBe(response.headers['x-request-id']);
  });

  it('hides internal error details behind a generic 500', async () => {
    const response = await request(buildApp()).get('/api/probe');
    expect(response.status).toBe(500);
    expect(response.body.error).toMatchObject({
      code: 'INTERNAL',
      message: 'An unexpected error occurred',
    });
    expect(JSON.stringify(response.body)).not.toContain('hunter2');
  });

  it('propagates a well-formed inbound request id and replaces malformed ones', async () => {
    const app = buildApp();
    const kept = await request(app).get('/livez').set('X-Request-Id', 'abc12345-trace');
    expect(kept.headers['x-request-id']).toBe('abc12345-trace');
    const replaced = await request(app).get('/livez').set('X-Request-Id', 'bad id with spaces');
    expect(replaced.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reports server processing time in a Server-Timing header', async () => {
    const response = await request(buildApp()).get('/livez');
    expect(response.headers['server-timing']).toMatch(/^app;dur=\d+\.\d{2}$/);
  });

  it('sets security headers and hides the framework', async () => {
    const response = await request(buildApp()).get('/livez');
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(response.headers['x-frame-options']).toBe('DENY');
  });

  it('allows CORS only for configured origins', async () => {
    const app = buildApp();
    const allowed = await request(app).get('/livez').set('Origin', 'http://localhost:3000');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    const denied = await request(app).get('/livez').set('Origin', 'http://evil.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rate limits state-changing requests', async () => {
    const app = buildApp();
    /** @type {number[]} */
    const statuses = [];
    for (let i = 0; i < 31; i += 1) {
      const response = await request(app).post('/api/probe').send({ dateRange: '7d' });
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 30).every((status) => status === 201)).toBe(true);
    expect(statuses[30]).toBe(429);
  });
});
