# ADR-0004 — Anomaly Rule Engine

- Status: Accepted
- Requirements: AN-01…AN-05, AN-12, T-U

## Context
Three anomaly types today, each with a trigger and an auto-resolve condition. The logic must be unit-testable without a database, and new types must not require edits to a central conditional.

## Decision
- Each rule is a module with `{ type, severity, detect(gymSnapshot, now), shouldResolve(gymSnapshot, anomaly, now) }`, registered in `anomalyRules/index.js`.
- `anomalyService.evaluate(snapshots, openAnomalies, now)` is pure and returns `{ toCreate, toResolve }`.
- The detector job:
  1. loads one snapshot for all gyms with a single query;
  2. evaluates;
  3. applies changes in one transaction: `INSERT … ON CONFLICT DO NOTHING` against the partial unique index, then `UPDATE … SET resolved = TRUE, resolved_at = now()`.

## Consequences
- Adding a fourth type means one rule file and its tests.
- The clock is injected, so tests are deterministic.
- A dismissed-but-unresolved anomaly suppresses re-creation for the same gym and type (T-19).
- Exact semantics: [ADR-0014](0014-anomaly-rule-semantics.md).
