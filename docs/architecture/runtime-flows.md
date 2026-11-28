# Runtime Flows

## 1. Cold start and seed

```mermaid
sequenceDiagram
  autonumber
  participant DC as docker compose
  participant DB as PostgreSQL
  participant BE as Backend
  participant FE as nginx
  DC->>DB: start (empty volume)
  DB->>DB: initdb: 000_roles.sh, 001–006 *.sql (DDL only)
  DB-->>DC: healthy (pg_isready over TCP)
  DC->>BE: start (depends_on db healthy)
  BE->>BE: validate config (fail fast)
  BE->>DB: connect with exponential backoff
  BE->>BE: HTTP listening, /readyz = 503 (seeding)
  BE->>DB: pg_advisory_lock(seed)
  alt no watermark in seed_meta
    BE->>DB: CALL seed_gyms / seed_members / seed_checkins / seed_payments / seed_scenarios
    DB-->>BE: NOTICE progress → stdout
    BE->>DB: backfill activity_events (today, latest 50)
    BE->>DB: REFRESH MATERIALIZED VIEW gym_hourly_stats
    BE->>DB: VACUUM (ANALYZE)
    BE->>DB: write watermark
  else watermark present
    BE->>BE: log "Seed already applied"
  end
  BE->>DB: pg_advisory_unlock(seed)
  BE->>DB: LISTEN livepulse_events
  BE->>BE: scheduler acquires leader lock, runs detector cycle immediately
  BE-->>DC: healthy (/readyz 200)
  DC->>FE: start (depends_on backend healthy)
```

## 2. Check-in (simulator tick or any writer)

```mermaid
sequenceDiagram
  autonumber
  participant SIM as Simulator tick
  participant DB as PostgreSQL
  participant GW as Realtime gateway
  participant UI as Browser store
  SIM->>DB: BEGIN · INSERT checkins (batch) · UPDATE checkins SET checked_out (due sessions) · INSERT payments (occasional) · COMMIT
  DB->>DB: trg_member_last_checkin, trg_checkins_event → activity_events
  DB-->>GW: NOTIFY × n (on commit)
  GW->>GW: coalesce 100 ms window
  GW->>DB: one grouped query: occupancy + today revenue for affected gyms
  GW->>GW: enrich names from cache, validate against contracts
  GW-->>UI: CHECKIN_EVENT / CHECKOUT_EVENT / PAYMENT_EVENT
  UI->>UI: reducers update live[gym], feed (cap 20), summary · AnimatedNumber tweens 400 ms
```

Latency budget: commit → client ≤ 300 ms (coalescing 100 ms + enrichment < 10 ms + network), well within M-02 (1 s) and M-04 (2 s).

## 3. Simulator tick internals

```mermaid
flowchart TD
  T[tick every 2 s while running] --> N[now in IST, speed s]
  N --> R[expected arrivals per gym = traffic model × s, floor while running]
  R --> E[pick eligible members: active, healthy tier, not inside, home gym]
  E --> C{occupancy + arrivals ≤ capacity?}
  C -- no --> CAP[trim arrivals to remaining capacity]
  C -- yes --> W
  CAP --> W[write check-ins]
  W --> O[close sessions whose sampled duration 45–90 min ÷ s has elapsed]
  O --> P[with probability p×s write a renewal payment at plan price]
  P --> X[commit, single transaction]
```

## 4. Anomaly lifecycle

```mermaid
sequenceDiagram
  autonumber
  participant J as Detector job (30 s)
  participant DB as PostgreSQL
  participant GW as Gateway
  participant UI as Browser
  J->>DB: snapshot query (all gyms, one statement)
  J->>J: evaluate rules (pure) → toCreate, toResolve
  J->>DB: BEGIN · INSERT … ON CONFLICT DO NOTHING · UPDATE resolved=true, resolved_at=now() · COMMIT
  DB-->>GW: NOTIFY ANOMALY_DETECTED / ANOMALY_RESOLVED
  GW-->>UI: event (with gym_name)
  UI->>UI: toast, badge ±1, anomaly table row
  Note over J,DB: Archiver (hourly): resolved_at < now()-24h → archived_at = now()
```

## 5. Dismiss a warning

```mermaid
sequenceDiagram
  participant UI as Anomaly Log
  participant API as PATCH /api/anomalies/:id/dismiss
  participant DB as PostgreSQL
  UI->>UI: ConfirmDialog "Dismiss this warning?"
  UI->>API: PATCH
  API->>DB: SELECT severity, resolved FOR UPDATE
  alt severity = critical
    API-->>UI: 403 ANOMALY_NOT_DISMISSIBLE
  else resolved
    API-->>UI: 409 ANOMALY_ALREADY_RESOLVED
  else warning
    API->>DB: UPDATE dismissed = true
    DB-->>UI: (via gateway) ANOMALY_DISMISSED to all clients
    API-->>UI: 200 updated record
  end
```

## 6. Simulator controls

| Command | Effect | Broadcast |
|---|---|---|
| `start {speed}` | Validates speed ∈ {1, 5, 10}; starts or re-speeds the tick loop; idempotent | `SIMULATOR_STATE` |
| `stop` | Stops the loop after the in-flight tick commits | `SIMULATOR_STATE` |
| `reset` | Stop, then one transaction: delete `source='simulator'` checkins/payments/activity_events; re-open seed-baseline sessions with `checked_in = now() - seeded_offset`; reconcile `last_checkin_at` for affected members; then `VACUUM (ANALYZE)` + MV refresh + immediate detector cycle | `SIMULATOR_STATE` + resulting anomaly events; clients resync |

## 7. WebSocket connection lifecycle

```mermaid
stateDiagram-v2
  [*] --> Connecting
  Connecting --> Open: onopen → HELLO received
  Open --> Resyncing: after (re)connect
  Resyncing --> Live: REST snapshot applied (gyms, summary, anomalies, feed)
  Live --> Stale: no message or HEARTBEAT for 60 s
  Live --> Closed: onclose / onerror
  Stale --> Closed: client closes socket
  Closed --> Connecting: backoff 0.5 s × 2ⁿ (max 15 s) with full jitter
  Live --> Resyncing: RESYNC_REQUIRED from server
```

The live indicator is green only in **Live**. It turns red in every other state (UI-03).
