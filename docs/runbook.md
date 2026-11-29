# Operations Runbook

Commands assume the repository root. Use `docker compose` (Compose v2).

## Start, stop, reset

| Task | Command |
|---|---|
| Start everything | `docker compose up` (add `-d --wait` to return once every service is healthy) |
| Stop, keep data | `docker compose down` |
| Stop and delete data | `docker compose down -v` (next start re-creates the schema and re-seeds) |
| Rebuild after code changes | `docker compose up -d --build --wait` |
| Restore post-seed data without restarting | Dashboard → Simulator → **Reset to baseline**, or `curl -X POST localhost:3001/api/simulator/reset` |
| Follow backend logs | `docker compose logs -f backend` |

## Health and diagnostics

| Endpoint (backend, port 3001) | Meaning |
|---|---|
| `GET /livez` | Process is up |
| `GET /readyz` | `200` when the database answers, the seed watermark exists and the realtime listener is connected. `503` lists the failing check |
| `GET /metrics` | Prometheus metrics (not proxied through port 3000) |
| `GET /api/docs` | API reference generated from the contracts |

Every API response has an `X-Request-Id` header and a `Server-Timing: app;dur=<ms>` header.
The request id appears in the matching log line and in error bodies, so a reported error can be
traced with `docker compose logs backend | grep <request-id>`.

### Key metrics

| Metric | Healthy | Investigate when |
|---|---|---|
| `http_request_duration_seconds` | p95 under 10 ms for reads | Sustained growth: check `db_pool_clients{state="waiting"}` |
| `realtime_event_lag_seconds` | Mostly within 0.1–0.2 s (100 ms coalescing window plus enrichment) | Above 1 s: database slow or backend CPU-bound |
| `ws_connected_clients` | Number of open dashboards | Drops to 0 while browsers are open: proxy or listener problem |
| `job_run_duration_seconds{outcome="failure"}` | 0 | Any increase: read the `background job failed` log line |
| `db_pool_clients{state="waiting"}` | 0 | Non-zero for long: pool exhausted (`DB_POOL_MAX`) or slow queries |
| `anomalies_active` | Matches the dashboard badge | — |

## Symptoms and fixes

| Symptom | Likely cause | Action |
|---|---|---|
| `docker compose up` fails: port 5432 in use | A local PostgreSQL is running | Set `DB_PORT=5433` in `.env` (the backend connects inside the network, unaffected) |
| Port 3000 or 3001 in use | Another dev server | Stop it; `netstat -ano \| findstr :3000` (Windows) or `lsof -i :3000` |
| Frontend never becomes healthy | Backend not ready yet; frontend waits for it | `docker compose logs backend`; a first start seeds for about 20 s |
| `/readyz` reports `seed` failing for minutes | Seed failed and rolled back (the backend exits and restarts) | Read the error in `docker compose logs backend`; then `docker compose down -v` and `up` |
| Dashboard loads but the live dot is red | WebSocket blocked or backend restarting | Check `ws_connected_clients`, `/readyz` `realtime` check; the client reconnects with backoff and resyncs on its own |
| Live dot green but feed static | Simulator paused (expected at start) | Start the simulator, or insert a row by hand to confirm the path |
| Velachery zero check-in alert missing | Outside 08:00–21:00 IST (gym must be open at least 2 h) | Expected. Set `ANOMALY_DEMO_HOURS=always` and restart the backend |
| Database restarted or failed over | Expected to self-heal | The backend stays up: the realtime listener reconnects with backoff and clients resync; background jobs pause and resume once job leadership is re-acquired (retried every 10 s). Check `/readyz` |
| Simulator paused itself with an error | Several consecutive tick failures | The error is shown on the Simulator page and logged; fix the cause and press Start |
| Heatmap seems stale | Materialized view refreshes every 15 min | Expected; Reset also refreshes it |
| Tests fail to connect | Stack not running, or `DB_PORT` changed | `docker compose up -d db`; tests read `DB_PORT` and the passwords from `.env`, so keep it in sync with the running stack |

## Manual verification of the realtime path

The whole pipeline (trigger → outbox → `pg_notify` → gateway → browser) can be exercised
without the simulator:

```bash
docker compose exec db psql -U wtf -d wtf_livepulse -c "
  INSERT INTO anomalies (gym_id, type, severity, message)
  SELECT id, 'capacity_breach', 'critical', 'Manual test'
    FROM gyms WHERE name LIKE '%Powai%'
  ON CONFLICT DO NOTHING;"
```

The anomaly badge increments in every open dashboard within a second. The detector resolves it
on its next cycle if the condition is not actually present.

## Data checks

| Command | Purpose |
|---|---|
| `npm run db:validate` | 22 acceptance checks on seeded data (run right after a start or a Reset) |
| `npm run db:plan-check` | Fails if any hot-path statement sequentially scans `checkins` or `payments` |
| `npm run db:benchmark` | Re-measures Q1–Q6 and rewrites `benchmarks/` |
| `npm run api:latency` | Re-measures API latency and rewrites `benchmarks/API_LATENCY.md` |

## Credentials

Local defaults live in `docker-compose.yml` and `.env.example`. For any shared environment set
`POSTGRES_PASSWORD` and `APP_DB_PASSWORD` in `.env` **before the first start**: the database
volume keeps the passwords it was initialised with, so changing them later also requires
`docker compose down -v`.
