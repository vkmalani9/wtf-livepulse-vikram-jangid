# Scalability Evolution Path

The delivered system targets 10 gyms on one host. The design keeps every seam needed to grow to the real estate (50+ gyms, 26,000+ members) and beyond, without rewriting the core. Nothing in this document is built in the current scope.

| Stage | Scale | Change | Seam already in place |
|---|---|---|---|
| **S0 (delivered)** | 10 gyms · ~3k check-ins/day · 1 backend | Modular monolith, single LISTEN connection | — |
| **S1** | 50+ gyms · ~25k check-ins/day · 2–4 backends | Run N backend replicas behind a load balancer with sticky WebSockets. Each replica LISTENs; the scheduler stays single-leader through `pg_try_advisory_lock` | Leader lock, stateless HTTP, per-instance gateway |
| **S2** | 200+ gyms · many dashboards | Replace NOTIFY fan-out with Redis Streams or NATS. A relay reads `activity_events` by id and publishes; gateways subscribe. Clients replay from `event_id` on reconnect | `activity_events` outbox with monotonic ids |
| **S3** | 500+ gyms · years of history | Partition `checkins` and `payments` by month (declarative partitioning; BRIN per partition); read replica for analytics; pg_cron for MV refresh; per-gym or per-city rollup tables | Repository layer isolates SQL; MV refresh is a job |
| **S4** | Multi-tenant SaaS | `tenant_id` on every table + row-level security; OIDC SSO; RBAC (ops manager, city lead, viewer); per-tenant rate limits | Auth middleware seam; contracts carry ids, not names |

## Capacity notes

| Resource | S0 estimate | Ceiling before next stage |
|---|---|---|
| `checkins` growth | ~90k rows / month | Partitioning worthwhile beyond ~50M rows |
| NOTIFY throughput | < 50 events/s at 10× speed | Postgres NOTIFY comfortably handles thousands/s; fan-out cost is per connection |
| WebSocket clients | Tens | ~10k per Node instance with `ws`; scale horizontally |
| Detector cost | 1 snapshot query per 30 s | Linear in gyms; still one statement at 500 gyms |

## Service extraction candidates (when justified)

1. **Ingestion service.** Replaces the simulator; validates device and POS events and writes check-ins and payments.
2. **Realtime gateway.** Stateless WebSocket edge subscribed to the broker.
3. **Analytics service.** Read-replica-backed, owns MVs and rollups.

Each corresponds to an existing module boundary.
