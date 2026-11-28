# ADR-0010 — Same-Origin Delivery via nginx

- Status: Accepted
- Requirements: INF-01, WS-06, T-17

## Decision
- The frontend container's nginx serves the SPA and reverse-proxies `/api/*` and `/ws` (with `Upgrade` / `Connection` headers and a read timeout ≥ 75 s) to `backend:3001`.
- The SPA uses relative URLs only.
- CORS is restricted to the configured origin.
- The WebSocket server validates `Origin` against an allow-list.

## Consequences
- The browser never needs the internal `backend` hostname.
- No cross-origin surface.
- Security headers (CSP, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors 'none'`) are set at one edge.
