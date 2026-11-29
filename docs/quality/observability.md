# Observability

## Structured logs (pino, JSON to stdout)

| Field | Example | Present on |
|---|---|---|
| `time`, `level`, `msg` | `"msg":"request completed"` | All |
| `service` | `livepulse-backend` | All |
| `request_id` | `c0a8…` | HTTP |
| `method`, `route`, `status`, `duration_ms` | `GET /api/gyms/:id/live 200 3.1` | HTTP |
| `job`, `cycle_id`, `duration_ms`, `outcome` | `anomaly-detector`, `created:1 resolved:0` | Jobs |
| `ws_clients`, `batch_size`, `lag_ms` | gateway flush | Realtime |
| `err.code`, `err.message` | — | Errors (stack in development only) |

Rules:
- No `console.log` in application code.
- Connection strings, passwords and authorization headers are redacted by logger configuration.
- Seed progress uses human-readable lines (`Seeding 5000 members... done`) at `info` level. The log format switches to pretty output when `LOG_FORMAT=pretty` (the compose default for local development).

## Health endpoints

| Endpoint | Checks | Used by |
|---|---|---|
| `/livez` | Event loop responsive | Liveness |
| `/readyz` | `SELECT 1`, seed watermark present, LISTEN client connected | Compose healthcheck, frontend `depends_on` |

## Metrics (`/metrics`, Prometheus format, internal only)

Implemented in `backend/src/platform/metrics.js` with `prom-client`, plus the default Node.js process metrics. Served on the backend port; the edge proxy does not route `/metrics`. `realtime_event_lag_seconds` is measured from notification receipt in the gateway to broadcast (coalescing window plus enrichment); database commit-to-notify time is not included.

| Metric | Type | Labels |
|---|---|---|
| `http_request_duration_seconds` | histogram | `method, route, status` |
| `ws_connected_clients` | gauge | — |
| `ws_messages_sent_total` | counter | `type` |
| `realtime_event_lag_seconds` | histogram | — (commit → emit) |
| `job_run_duration_seconds` | histogram | `job, outcome` |
| `anomalies_active` | gauge | `type, severity` |
| `simulator_events_total` | counter | `kind` |
| `db_pool_clients` | gauge | `pool, state` |

## Operator runbook (summary; full version in [runbook.md](../runbook.md))

| Symptom | Check |
|---|---|
| Dashboard empty | `docker compose logs backend` for seed progress; `/readyz` failing checks |
| No live updates | WebSocket dot; `ws_connected_clients`; LISTEN status in `/readyz` |
| Anomaly missing | Detector cycle logs; operating-hours window (ADR-0014); `ANOMALY_DEMO_HOURS` |
| Port 5432 in use | Set `DB_PORT` in `.env` |
