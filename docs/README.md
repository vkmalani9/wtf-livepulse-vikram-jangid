# LivePulse Engineering Documentation

## Reading order

| # | Document | Answers |
|---|---|---|
| 1 | [architecture/overview.md](architecture/overview.md) | What the system is, its containers and components |
| 2 | [architecture/runtime-flows.md](architecture/runtime-flows.md) | How data moves: cold start, check-in, anomaly lifecycle, simulator, reconnect |
| 3 | [data/data-architecture.md](data/data-architecture.md) | Schema, index catalogue and rationale, triggers, MV, timezone, lifecycle |
| 4 | [data/seed-calibration.md](data/seed-calibration.md) | Why the seeded data meets every validation band |
| 5 | [api/api-contract.md](api/api-contract.md) | REST endpoints, schemas, errors, budgets |
| 6 | [api/realtime-protocol.md](api/realtime-protocol.md) | WebSocket messages, delivery and connection management |
| 7 | [security/threat-model.md](security/threat-model.md) | STRIDE analysis and security controls |
| 8 | [quality/performance-budget.md](quality/performance-budget.md) | Latency targets and how they are proven |
| 9 | [quality/reliability.md](quality/reliability.md) | Startup ordering, idempotency, failure behaviour |
| 10 | [quality/observability.md](quality/observability.md) | Logs, health, metrics |
| 11 | [quality/testing-strategy.md](quality/testing-strategy.md) | Test pyramid and zero-config runners |
| 12 | [architecture/scalability.md](architecture/scalability.md) | Growth path from 10 to 500+ gyms |
| 13 | [decision-log.md](decision-log.md) · [adr/](adr/) | Every decision and its reasoning |
| 14 | [requirements-traceability.md](requirements-traceability.md) | Requirement → design → task → test → rubric |
| 15 | [data/data-dictionary.md](data/data-dictionary.md) | Column-level reference, roles |
| 16 | [runbook.md](runbook.md) | Operating, diagnosing and verifying the stack |
| 17 | [security/security-review.md](security/security-review.md) | Each security control with its evidence |
| 18 | [quality/release-drill.md](quality/release-drill.md) | Clean-clone release drill results |
| — | [gate0-comprehension.md](gate0-comprehension.md) | Original requirements inventory and findings |

## Architecture decision records

| ADR | Title |
|---|---|
| [0001](adr/0001-modular-monolith.md) | Modular monolith with npm workspaces |
| [0002](adr/0002-shared-contracts-package.md) | Shared contracts package |
| [0003](adr/0003-database-originated-events.md) | Database-originated real-time events |
| [0004](adr/0004-anomaly-rule-engine.md) | Anomaly rule engine |
| [0005](adr/0005-shared-traffic-model.md) | Shared traffic model |
| [0006](adr/0006-seed-orchestration.md) | Seed orchestration |
| [0007](adr/0007-timezone.md) | Business timezone |
| [0008](adr/0008-index-strategy.md) | Index strategy |
| [0009](adr/0009-javascript-with-checkjs.md) | JavaScript with checkJs |
| [0010](adr/0010-same-origin-proxy.md) | Same-origin delivery |
| [0011](adr/0011-configuration-and-secrets.md) | Configuration and secrets |
| [0012](adr/0012-frontend-state-zustand.md) | Frontend state with Zustand |
| [0013](adr/0013-openapi-from-contracts.md) | OpenAPI from contracts |
| [0014](adr/0014-anomaly-rule-semantics.md) | Anomaly rule semantics |
| [0015](adr/0015-activity-events-outbox.md) | Activity events outbox |
| [0016](adr/0016-design-system-and-theming.md) | Design system, brand identity and theming |

## Glossary

| Term | Meaning |
|---|---|
| Open session | A `checkins` row with `checked_out IS NULL`: a member currently inside |
| Occupancy | Open sessions for a gym; `capacity_pct` = occupancy ÷ capacity × 100 |
| Occupancy level | `normal` < 60 %, `elevated` 60–85 %, `critical` > 85 % (UI green / yellow / red) |
| Churn tier | Active member without a check-in for 45–60 days (HIGH) or more than 60 days (CRITICAL) |
| Hysteresis band | Gap between fire and resolve thresholds (capacity 90 / 85 %, revenue 70 / 80 %) that prevents alert flapping |
| Outbox | `activity_events`: rows written in the same transaction as domain changes, then published |
| Seed watermark | `seed_meta` entry marking a completed seed; makes startup idempotent |
| Baseline open sessions | Open sessions created by the seed, restored by Reset |
