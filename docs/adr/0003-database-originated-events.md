# ADR-0003 — Database-Originated Real-time Events

- Status: Accepted
- Requirements: WS-01…WS-06, SIM-06, T-E (anomaly in DB → badge), M-02, M-04

## Context
The E2E suite inserts an anomaly directly into the database and expects the UI badge to change (T-18). If broadcasts originate only in application code paths, writes from any other source are invisible to clients. Polling is not an acceptable substitute.

## Decision
- Domain writes fire triggers that append to `activity_events` (ADR-0015).
- An `AFTER INSERT` trigger on that table calls `pg_notify('livepulse_events', …)`.
- The backend holds one dedicated `LISTEN` connection, enriches notifications in batches, validates them against the contracts, and broadcasts over `ws`.

## Consequences
- Every writer produces live updates: simulator, API, tests, manual SQL.
- Delivery happens on commit only, so clients never see rolled-back data.
- One LISTEN connection per backend instance. Fan-out across instances is a documented evolution step (Redis/NATS).
- NOTIFY payloads stay compact (< 1 KB); enrichment happens in the gateway.
