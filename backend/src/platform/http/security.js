import cors from 'cors';
import helmet from 'helmet';

/**
 * Security headers and the CORS allow-list. In the standard deployment the SPA and API share
 * an origin through the edge proxy, so CORS only matters for explicitly allowed tooling origins.
 *
 * @param {{ allowedOrigins: readonly string[] }} options
 * @returns {import('express').RequestHandler[]}
 */
export function securityMiddleware({ allowedOrigins }) {
  const allowed = new Set(allowedOrigins);
  return [
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: { 'frame-ancestors': ["'none'"] },
      },
      crossOriginResourcePolicy: { policy: 'same-origin' },
      // Matches the edge (`X-Frame-Options: DENY`), so the API answers identically whether it
      // is reached through the proxy or directly.
      frameguard: { action: 'deny' },
    }),
    cors({
      origin: (origin, callback) => callback(null, !origin || allowed.has(origin)),
      methods: ['GET', 'POST', 'PATCH'],
      allowedHeaders: ['Content-Type', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id', 'Retry-After'],
      maxAge: 600,
    }),
  ];
}
