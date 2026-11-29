# API Latency

Generated 2026-11-29T06:48:57.419Z by `npm run api:latency`: 50 sequential requests per
endpoint after 5 warm-up requests, against the backend directly on the seeded stack.

Server time comes from the `Server-Timing` header (routing, validation, every database query
and JSON serialisation). Client time adds the HTTP round trip, which on Docker Desktop includes
host-to-VM port forwarding; budgets apply to server time.

| Endpoint | Budget | Server p50 | Server p95 | Server max | Client p50 | Client p95 |
|---|---|---|---|---|---|---|
| `GET /api/gyms/:id/live` | < 5 ms | 1.41 ms | **2.16 ms** | 3.20 ms | 2.75 ms | 4.17 ms |
| `GET /api/analytics/cross-gym` | < 5 ms | 1.09 ms | **1.71 ms** | 2.51 ms | 2.23 ms | 3.05 ms |
| `GET /api/gyms` | < 5 ms | 1.10 ms | **1.72 ms** | 1.83 ms | 2.14 ms | 3.10 ms |
| `GET /api/gyms/:id/analytics` | < 10 ms | 1.59 ms | **2.53 ms** | 4.94 ms | 2.82 ms | 4.32 ms |
