# API Latency

Generated 2026-11-28T18:36:33.166Z by `npm run api:latency`: 50 sequential requests per
endpoint after 5 warm-up requests, against the backend directly on the seeded stack.

Server time comes from the `Server-Timing` header (routing, validation, every database query
and JSON serialisation). Client time adds the HTTP round trip, which on Docker Desktop includes
host-to-VM port forwarding; budgets apply to server time.

| Endpoint | Budget | Server p50 | Server p95 | Server max | Client p50 | Client p95 |
|---|---|---|---|---|---|---|
| `GET /api/gyms/:id/live` | < 5 ms | 2.20 ms | **3.19 ms** | 4.96 ms | 4.08 ms | 5.34 ms |
| `GET /api/analytics/cross-gym` | < 5 ms | 1.54 ms | **2.26 ms** | 2.61 ms | 2.85 ms | 4.07 ms |
| `GET /api/gyms` | < 5 ms | 2.60 ms | **3.47 ms** | 3.89 ms | 4.39 ms | 5.53 ms |
| `GET /api/gyms/:id/analytics` | < 10 ms | 2.21 ms | **3.49 ms** | 6.07 ms | 3.96 ms | 5.30 ms |
