# ADR-0002 — `packages/contracts` as the Single Source of Truth

- Status: Accepted
- Requirements: WS-01…WS-05, API-01…API-10, M-03, AN-02…AN-04, SEED-12

## Context
Thresholds (60/85/90 %, 30/20 %, 2 h, 45/60 days), prices (₹1,499 / ₹3,999 / ₹11,999), enums and event payloads are used by the seed, the detector, the API, the WebSocket gateway and the UI. Duplicated literals drift.

## Decision
`packages/contracts` exports:
- zod schemas for every REST request/response and WebSocket message;
- enums: anomaly type and severity, plan type, member status, event type;
- business constants: thresholds, hysteresis bands, prices, traffic multipliers, seed targets;
- pure formatters: INR lakh grouping, IST time.

Backend and frontend import it. OpenAPI is generated from the same schemas (ADR-0013).

## Consequences
- A business rule changes in exactly one file.
- Contract tests validate real responses against the shared schemas.
- Docker build context is the repo root. If isolated build contexts are required, a prebuild step vendors the package instead (fallback recorded here).
