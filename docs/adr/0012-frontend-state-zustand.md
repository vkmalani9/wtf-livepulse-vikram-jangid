# ADR-0012 — Frontend State with Zustand

- Status: Accepted
- Requirements: FE-02, M-01, M-05, AN-08

## Decision
- One Zustand store with slices:
  - `gyms` (normalised by id);
  - `live` (per-gym occupancy and revenue);
  - `feed` (ring buffer of 20);
  - `anomalies` (by id, plus seen-ids persisted to localStorage for the unread badge, D-3);
  - `simulator`;
  - `connection`.
- WebSocket messages dispatch to pure reducers.
- Components subscribe through narrow selectors.
- Gym snapshots are cached per gym, so switching renders instantly from cache while a background refresh runs.

## Consequences
- Gym switch under 500 ms without a spinner.
- Minimal re-renders.
- No Redux boilerplate.
