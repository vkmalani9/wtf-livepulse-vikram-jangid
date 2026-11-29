# REST API Contract

Base path `/api`, JSON only (`Content-Type: application/json; charset=utf-8`). Schemas live in `packages/contracts/src/api/*`. The OpenAPI document is generated from them and served at `/api/docs` (ADR-0013).

## Conventions

| Concern | Rule |
|---|---|
| Validation | zod schemas for `params`, `query`, `body`; unknown query keys rejected; UUIDs validated before any SQL |
| Money | Numbers in rupees with 2 decimals (`449842.00`); formatting is a UI concern |
| Time | ISO-8601 with offset (`2026-11-28T09:30:00+05:30`) |
| Request id | `X-Request-Id` accepted or generated; echoed in responses and logs |
| Rate limits | Mutating routes: 30 req/min per IP; reads: 300 req/min per IP; `429` with `Retry-After` |
| Payload limit | Request body ≤ 10 KB |
| Caching | `Cache-Control: no-store` on live endpoints |

### Error envelope

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "dateRange must be one of 7d, 30d, 90d", "requestId": "c0a8…", "details": [{ "path": "dateRange", "issue": "invalid_enum_value" }] } }
```

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Invalid params, query or body |
| 403 | `ANOMALY_NOT_DISMISSIBLE` | Dismissing a critical anomaly |
| 404 | `NOT_FOUND` | Unknown gym, anomaly or route |
| 409 | `ANOMALY_ALREADY_RESOLVED` | Dismissing a resolved anomaly |
| 429 | `RATE_LIMITED` | Rate limit exceeded |
| 500 | `INTERNAL` | Unexpected failure (no stack trace outside development) |
| 503 | `SERVICE_UNAVAILABLE` | Database unreachable or seed in progress |

## Endpoints (spec)

### `GET /api/gyms` — API-01
Response `200`: `GymSummary[]`, ordered by name.
```json
[{ "id": "uuid", "name": "WTF Gyms — Bandra West", "city": "Mumbai", "capacity": 300,
   "current_occupancy": 276, "capacity_pct": 92.0, "today_revenue": 11999.00, "today_payments": 1,
   "active_anomalies": 1, "status": "active", "opens_at": "05:00", "closes_at": "23:00" }]
```
Implementation: one statement joining `gyms` with grouped open-session counts (partial index) and grouped today's revenue (covering index). No N+1. Budget < 5 ms.

### `GET /api/gyms/:id/live` — API-02
Response `200`: `GymLiveSnapshot`
```json
{ "gym": { "id": "…", "name": "…", "city": "…", "capacity": 300, "status": "active", "opens_at": "05:00", "closes_at": "23:00" },
  "occupancy": { "current": 276, "capacity_pct": 92.0, "level": "critical" },
  "revenue": { "today": 11999.00, "payments": 1 },
  "recent_events": [{ "event_id": 1042, "type": "CHECKIN", "member_name": "Priya Mehta", "gym_name": "…", "amount": null, "occurred_at": "…" }],
  "active_anomalies": [{ "id": "…", "type": "capacity_breach", "severity": "critical", "message": "…", "detected_at": "…", "dismissed": false }],
  "as_of": "…" }
```
`level`: `normal` (< 60), `elevated` (60–85), `critical` (> 85). Errors: 400 invalid UUID, 404 unknown gym. Budget **< 5 ms** (Q1 + Q2 + gym-scoped events + active anomalies, issued in parallel on the pool).

### `GET /api/gyms/:id/analytics?dateRange=7d|30d|90d` — API-03
Default `30d`. `dateRange` applies to `revenue_by_plan` and `new_vs_renewal`. The heatmap is fixed at 7 days (MV) and churn is fixed at 45 days (N-07).
```json
{ "gym_id": "…", "date_range": "30d",
  "heatmap": [{ "day_of_week": 1, "hour_of_day": 7, "checkin_count": 58 }],
  "revenue_by_plan": [{ "plan_type": "monthly", "total": 161892.00, "count": 108 }, { "plan_type": "quarterly", … }, { "plan_type": "annual", … }],
  "churn_risk": { "total": 41, "members": [{ "id": "…", "name": "…", "last_checkin_at": "…", "days_since": 52, "risk_level": "HIGH" }] },
  "new_vs_renewal": { "new": 120, "renewal": 38, "new_pct": 75.9, "renewal_pct": 24.1 },
  "as_of": "…" }
```
All three plan types are always present (zero-filled). Churn members are sorted by `days_since` descending, capped at 200 with `total` reported.

### `GET /api/anomalies?gym_id=&severity=&include=` — API-04
- Default: unresolved, non-dismissed, newest first (Q6 path).
- `include` is a comma list of `resolved_24h` (resolved within 24 h, not archived) and `dismissed`.
- Each item: `id, gym_id, gym_name, type, severity, message, status ('active'|'dismissed'|'resolved'), detected_at, resolved_at`.
- Returns `[]` when none.

### `PATCH /api/anomalies/:id/dismiss` — API-05
`200` with the updated record. `403` if critical, `404` if unknown, `409` if already resolved, `400` if the id is invalid. Idempotent for an already-dismissed warning.

### `GET /api/analytics/cross-gym` — API-06
`200`: `[{ "gym_id", "gym_name", "total_revenue", "rank" }]` for the last 30 days, sorted descending, `RANK()` window. Budget **< 2 ms**.

### `POST /api/simulator/start` — API-07
Body `{ "speed": 1 | 5 | 10 }` (anything else → 400). `200` `{ "status": "running", "speed": 5 }`. Calling it while running changes the speed.

### `POST /api/simulator/stop` — API-08
`200` `{ "status": "paused" }`.

### `POST /api/simulator/reset` — API-09
`200` `{ "status": "reset" }`. Semantics per D-2 ([runtime-flows §6](../architecture/runtime-flows.md#6-simulator-controls)).

## Endpoints (extensions)

| Method | Path | Purpose | Response |
|---|---|---|---|
| GET | `/api/events/recent?limit=20&gym_id=` | Feed on initial load and after resync (M-05) | `ActivityEvent[]`, newest first, `limit ≤ 20` |
| GET | `/api/summary` | All-gym summary bar (S-06) | `{ total_checked_in, total_capacity, total_today_revenue, total_today_payments, active_anomalies, anomalies_by_severity: { critical, warning }, busiest_gym: { id, name, capacity_pct } }` |
| GET | `/api/simulator/status` | Control panel state after reload | `{ status: 'running'|'paused', speed, started_at, last_error }` |
| GET | `/livez` | Process liveness | `200 { status: 'ok' }` |
| GET | `/readyz` | Readiness: DB reachable, seed applied, LISTEN active | `200` or `503` with failing checks |
| GET | `/api/docs`, `/api/openapi.json` | API documentation | Static HTML reference / OpenAPI 3.1 JSON |
| GET | `/metrics` | Prometheus metrics; not exposed through nginx | text exposition |
