# ADR-0006 — Seed Orchestration

- Status: Accepted
- Requirements: SEED-18…SEED-21, INF-01, T-10, T-11

## Context
- The Data Spec asks for the seed to run on first database start via `/docker-entrypoint-initdb.d`.
- The specification's compose command states that the backend runs a seed check on startup.
- Long-running initdb scripts can trip the database healthcheck, and the official image reports ready on its temporary socket-only server.

## Decision
- **initdb** executes only fast DDL: roles, schema, indexes, MV, triggers, and seed procedure definitions.
- **Backend startup:**
  1. validate config;
  2. connect with exponential backoff;
  3. `pg_advisory_lock(seed)`;
  4. if `seed_meta` has no watermark, call the set-based procedures in FK order with `livepulse.bulk_load = on`, streaming `RAISE NOTICE` progress to stdout (`Seeding gyms... done`);
  5. backfill today's activity events;
  6. `REFRESH MATERIALIZED VIEW`;
  7. `VACUUM (ANALYZE)`;
  8. write the watermark;
  9. release the lock.
- **Healthchecks:**
  - db: `pg_isready -h 127.0.0.1` over TCP, plus `start_period`;
  - backend: `/readyz`, which returns 200 only after the seed is applied and LISTEN is active.

## Consequences
- Idempotent across restarts: a second start logs `Seed already applied`.
- The seed runs inside PostgreSQL (`generate_series`), with a target under 60 s.
- Progress is visible in `docker compose logs backend`.
