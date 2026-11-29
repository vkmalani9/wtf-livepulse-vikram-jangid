# Architecture Overview (C4)

LivePulse is a real-time operations command centre for a multi-site gym chain. The architecture follows three principles:

1. **The database is the source of truth and the source of events.** Every number on screen is a query result, and every live update is a committed row.
2. **Pure domain core, thin I/O shell.** Business rules (anomaly rules, traffic model, occupancy levels) are side-effect-free functions. Repositories, schedulers and sockets wrap them.
3. **One contract, many consumers.** Schemas, enums and thresholds live in `packages/contracts` and are shared by the seed, API, gateway and UI.

---

## Level 1 — System Context

```mermaid
flowchart TB
  ops([Operations Manager<br/>monitors all gyms live])
  admin([Platform Engineer<br/>runs and observes the stack])
  lp[[WTF LivePulse<br/>real-time multi-gym intelligence]]
  src[(Gym event sources<br/>biometric check-in · POS payments<br/>— represented by the built-in simulator)]
  ops -- dashboards, alerts, simulator controls --> lp
  admin -- docker compose, logs, health, metrics --> lp
  src -- check-ins, check-outs, payments --> lp
```

The simulator stands in for the production event sources (biometric devices, POS terminals). It writes the same rows those sources would, so replacing it with real ingestion changes no downstream component.

## Level 2 — Containers

```mermaid
flowchart LR
  subgraph browser [Browser]
    spa[React 18 SPA<br/>Vite build · Zustand · Recharts]
  end
  subgraph fe [frontend container · nginx]
    nginx[Static assets<br/>/api and /ws reverse proxy<br/>security headers · pre-compressed assets]
  end
  subgraph be [backend container · Node 20]
    api[HTTP API<br/>Express 4]
    gw[Realtime gateway<br/>ws server + LISTEN client]
    sched[Scheduler<br/>detector · simulator · MV refresh · archiver · pruner]
  end
  subgraph db [db container · PostgreSQL 15]
    pg[(Domain tables · activity_events outbox<br/>gym_hourly_stats MV · triggers)]
  end
  spa -- HTTP :3000 /api --> nginx
  spa -- WebSocket :3000 /ws --> nginx
  nginx -- proxy --> api
  nginx -- upgrade --> gw
  api -- SQL app pool --> pg
  sched -- SQL app / admin pool --> pg
  pg -- NOTIFY livepulse_events --> gw
  gw -- push events --> spa
```

| Container | Technology | Responsibilities | Ports |
|---|---|---|---|
| frontend | nginx (alpine) serving the Vite build | SPA delivery, same-origin proxy, security headers | 3000 → 80 |
| backend | Node 20, Express 4, `ws`, `pg`, pino, zod | REST API, WebSocket gateway, scheduled jobs, seed orchestration | 3001 |
| db | PostgreSQL 15 (alpine) | Persistence, indexes, MV, triggers, NOTIFY | 5432 |

## Level 3 — Backend Components

```mermaid
flowchart TB
  subgraph platform [platform kernel]
    cfg[config<br/>zod env schema]
    log[logger<br/>pino + request id]
    err[errors<br/>AppError hierarchy]
    http[http<br/>helmet · cors · rate limit · validate · error handler]
    dbk[db<br/>app pool · admin pool · tx helper · retry]
    sch[scheduler<br/>single-flight · leader lock]
    rt[realtime<br/>ws server · heartbeat · broadcaster]
    lis[listener<br/>LISTEN client · batch enrich]
  end
  subgraph modules [domain modules]
    gyms[gyms<br/>routes · controller · service · repository]
    ana[analytics]
    anom[anomalies<br/>+ rules registry]
    sim[simulator<br/>+ traffic model]
    evt[events<br/>feed · summary]
    seed[seed<br/>orchestrator]
  end
  contracts[[packages/contracts<br/>schemas · enums · thresholds · formatters]]
  http --> gyms & ana & anom & sim & evt
  sch --> anom & sim & ana
  lis --> rt
  lis --> evt
  gyms & ana & anom & sim & evt & seed --> dbk
  modules -.-> contracts
  rt -.-> contracts
```

| Module | Public surface | Owns |
|---|---|---|
| gyms | `listWithLiveStats()`, `getLiveSnapshot(id)` | Occupancy, today's revenue, `/api/gyms*` |
| analytics | `getGymAnalytics(id, range)`, `getCrossGymRevenue()`, `refreshHourlyStats()` | Heatmap, revenue by plan, churn, new vs renewal, cross-gym ranking |
| anomalies | `runDetectionCycle(now)`, `list(filters)`, `dismiss(id)`, `archiveResolved(now)` | Rule registry, detection job, anomaly API |
| simulator | `start(speed)`, `stop()`, `reset()`, `status()`, `tick(now)` | Traffic model, live writes, Reset to baseline |
| events | `recent(limit, gymId?)`, `summary()`, `enrich(batch)` | Activity feed, all-gym summary, event enrichment |
| seed | `ensureSeeded()` | Idempotent seed, MV refresh, VACUUM |

The required folders compose these modules: `routes/` mounts module routers, `services/` re-exports module services (`anomalyService`, `simulatorService`, `statsService`), `jobs/` hosts `anomalyDetector.js` and `simulator.js` schedulers, `websocket/` hosts the gateway, and `db/` hosts migrations, seeds and `pool.js`.

## Level 3 — Frontend Components

```mermaid
flowchart TB
  main[main.jsx<br/>router · providers]
  subgraph ds [design-system]
    tok[tokens]
    prim[Card · Stat · AnimatedNumber · LiveDot · Badge<br/>Skeleton · PanelError · Toast · DataTable · ConfirmDialog]
    panel[PanelBoundary<br/>loading · error · empty]
  end
  subgraph data [data layer]
    apic[api client<br/>typed fetch · timeouts]
    wsh[useWebSocket<br/>status · backoff · resync]
    store[Zustand store<br/>gyms · live · feed · anomalies · simulator · connection]
  end
  subgraph features [features]
    dash[Live Dashboard<br/>GymSelector · OccupancyCard · RevenueTicker · ActivityFeed · SummaryBar]
    an[Analytics<br/>PeakHeatmap · RevenueByPlan · ChurnTable · NewVsRenewalDonut · CrossGymRanking]
    al[Anomaly Log<br/>AnomalyTable · DismissAction · NavBadge · Toasts]
    simc[Simulator Controls<br/>Start/Pause · Speed · Reset]
  end
  main --> features
  features --> ds
  features --> store
  wsh --> store
  apic --> store
  data -.-> contracts[[packages/contracts]]
```

## Quality Attribute Mapping

| Attribute | Mechanism |
|---|---|
| Real-time (≤ 1 s) | DB trigger → NOTIFY → gateway (≤ 100 ms coalescing) → WebSocket → store reducer |
| Query performance | Partial / BRIN / covering indexes; MV; plan checks in CI |
| Correctness | Partial unique indexes for invariants; transactional writes; hysteresis |
| Security | Same-origin proxy, validation at every boundary, least-privilege role, hardened containers ([threat model](../security/threat-model.md)) |
| Operability | One command; `/livez`, `/readyz`; structured logs; seed progress |
| Evolvability | Module boundaries, rule registry, outbox → broker path ([scalability](scalability.md)) |
