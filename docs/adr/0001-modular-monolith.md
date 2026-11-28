# ADR-0001 — Modular Monolith with npm Workspaces

- Status: Accepted
- Requirements: INF-01, INF-03, SEC-03

## Context
The specification fixes three containers (db, backend, frontend) and one Node.js backend process that also runs the background jobs. At the same time, the codebase must show clear boundaries between domains (gyms, analytics, anomalies, simulator, events) and share contracts between backend and frontend.

## Decision
- A single deployable backend organised as a **modular monolith**. Each domain module owns `routes → controller → service → repository`, and modules depend on each other only through service interfaces.
- The repository is an **npm workspaces** monorepo: `backend`, `frontend`, `packages/contracts`, `packages/config`.
- The required folders (`routes/`, `services/`, `jobs/`, `websocket/`, `db/`) remain the entry points; they compose the modules.

## Amendment (P3)
The backend is layered by responsibility in the folders the specification names, rather than in per-module folders, so reviewers find the MVC structure where they expect it:

| Folder | Responsibility |
|---|---|
| `routes/` | Route definitions with contract validation |
| `controllers/` | HTTP adapters |
| `services/` | Business logic (`statsService`, `anomalyService`, `simulatorService`) |
| `repositories/` | All SQL |
| `domain/` | Pure rules (anomaly engine, simulation planning) with no I/O |
| `jobs/` | Scheduler and job definitions |
| `websocket/` | Realtime server and outbox gateway |
| `container.js` | Composition root that wires them together |

Boundaries are kept by direction of dependency: routes → controllers → services → repositories, with `domain/` imported only by services.

## Consequences
- One process to operate, with seams in place to extract a module into its own service later (see [scalability](../architecture/scalability.md)).
- Docker builds use the repository root as context so workspaces resolve (ADR-0002).
- Lint rules forbid cross-module repository imports.
