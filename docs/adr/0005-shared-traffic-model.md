# ADR-0005 — Shared Traffic Model for Seed and Simulator

- Status: Accepted
- Requirements: SEED-08, SIM-01, SIM-02, A-01

## Context
The heatmap (historic) and the live simulator should show the same behaviour: morning and evening peaks, quiet afternoons, closed hours, and a weekday pattern.

## Decision
- `packages/contracts/traffic` defines the hourly multipliers (Data Spec §4.1), the weekday multipliers (§4.2) and the per-gym weight (member share), clipped to each gym's `opens_at`–`closes_at`.
- The seed procedures receive the same tables as parameters.
- The simulator samples arrivals per tick from `expectedArrivals(gym, localTime, speed)`, with a minimum activity floor while running (T-22).

## Consequences
- One unit-tested distribution, used in two places.
- The night-time floor is labelled "off-peak simulation" in the simulator panel, so it never misleads.
