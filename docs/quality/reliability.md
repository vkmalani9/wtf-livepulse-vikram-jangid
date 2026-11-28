# Reliability and Failure Modes

## Startup ordering

| Step | Guard |
|---|---|
| db healthy | `pg_isready -h 127.0.0.1 -U $POSTGRES_USER -d $POSTGRES_DB` over TCP, `interval 5s`, `retries 20`, `start_period 30s`. The temporary socket-only init server cannot pass it (T-10). |
| backend starts | `depends_on: db: condition: service_healthy`; connection retry with exponential backoff (250 ms → 8 s, 12 attempts) |
| seed | Advisory lock + watermark; safe to run concurrently or repeatedly (ADR-0006) |
| backend healthy | `/readyz` = DB reachable, seed applied, LISTEN active; healthcheck `start_period 120s` |
| frontend starts | `depends_on: backend: condition: service_healthy` |

## Idempotency and concurrency

| Operation | Mechanism |
|---|---|
| Seed | Watermark + advisory lock |
| Anomaly creation | Partial unique index + `ON CONFLICT DO NOTHING` |
| Anomaly resolution | `UPDATE … WHERE resolved = FALSE`, so it runs once |
| Detector, MV refresh, archiver, pruner | Single-flight per job (a tick is skipped while the previous run is in flight) + leader advisory lock across instances |
| Simulator tick | One transaction per tick; partial unique index blocks double check-in |
| Simulator start / stop | Idempotent state machine |
| Reset | One transaction for data changes; maintenance steps after commit |
| Dismiss | `FOR UPDATE` row lock; repeated dismiss returns 200 |

## Graceful shutdown (SIGTERM / SIGINT)

1. `/readyz` → 503; stop accepting new HTTP connections.
2. Stop the scheduler, then wait for in-flight job runs (≤ 5 s).
3. Close WebSocket clients with code 1001.
4. `UNLISTEN`; end the pools.
5. Exit 0. Hard timeout 10 s, then exit 1.

## Failure → behaviour matrix

| Failure | Backend behaviour | UI behaviour |
|---|---|---|
| DB unreachable at boot | Retries with backoff; `/readyz` 503; logs each attempt | nginx serves the SPA; panels show "Service starting…" with retry |
| DB lost at runtime | Requests → 503 `SERVICE_UNAVAILABLE`; jobs skip cycles with a warning; LISTEN client reconnects, then broadcasts `RESYNC_REQUIRED` | Affected panels show `PanelError` with retry; live dot red if the socket drops |
| LISTEN connection drops | Reconnect with backoff; `RESYNC_REQUIRED` on recovery | Resync from REST |
| WebSocket closed | — | Dot red, "Reconnecting…" banner; backoff reconnect; resync |
| Slow client | Backpressure shed with `RESYNC_REQUIRED` | Reconnects and resyncs |
| Detector cycle throws | Logged with cycle id; next cycle runs normally | Nothing |
| Simulator tick throws | Transaction rolls back; tick logged; loop continues; after 5 consecutive failures the simulator pauses and broadcasts `SIMULATOR_STATE` with an error reason | Control panel shows the paused state and the reason |
| Invalid event payload | Dropped and logged; never sent | Nothing |
| API 4xx / 5xx | Error envelope | Panel-level message; never `undefined` or a blank card |
| Chart render error | — | `PanelBoundary` catches it, shows a retry; the rest of the page keeps working |
