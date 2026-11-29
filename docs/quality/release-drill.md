# Release Drill

Run on 2026-11-29 between 11:10 and 11:20 IST, against commit `e2f4850`. The repository was
freshly cloned into an empty folder with no `.env`, images built with `--no-cache --pull`, and
the database volume removed beforehand. Host: Windows 11, Docker Desktop 29.9.

| Step | Action | Expected | Result |
|---|---|---|---|
| P8.1 | `git clone` into an empty folder | Clean checkout, no `.env` | Pass |
| P8.2 | `docker compose build --no-cache --pull`, then `docker compose up -d --wait` | 3 services healthy, seed progress lines, < 120 s | **Pass**: all healthy 39 s after `up`; seed 20 s (gyms, 5,000 members, payments, 90 days of check-ins, reconciliation) |
| P8.3 | `npm run db:validate` | V1–V10 and integrity checks pass | **Pass**: 22 of 22 |
| P8.4 | Query anomalies after the first detector cycle (11:12 IST) | 3 scenario anomalies inside 08:00–21:00 IST | **Pass**: Bandra West capacity breach (critical, 92.0 %), Salt Lake revenue drop (warning), Velachery zero check-ins (warning); no others |
| P8.5 | Dashboard at 1280 × 800 | Bandra 92 % red, Velachery 0, 10 gyms, feed populated, green dot | **Pass**: as expected; 20 feed items; no horizontal overflow; no `undefined`, `NaN` or `[object` text |
| P8.6 | Simulator at 10× | Feed, occupancy and revenue move; Bandra auto-resolves | **Pass**: 465 events in about 12 s; network revenue ₹55,482 → ₹101,968; Bandra capacity breach resolved automatically once occupancy fell below 85 %; every broadcast batch delivered within 150 ms of notification (`realtime_event_lag_seconds`, 15 batches, mean 107 ms). Reset then restored the baseline (22 of 22 checks) |
| P8.7 | `docker compose stop backend` with the dashboard open, then `start` | Red indicator; recovery with resync | **Pass**: indicator switched to *Offline* within 3 s with last known values kept; backend ready 4 s after start; indicator back to *Live* without a page reload |
| P8.8 | `npm ci`, then `cd backend && npm test` in the clone | All pass, coverage ≥ 85 % | **Pass**: 19 suites, 164 tests; 97.26 % lines, 90.63 % branches, 95.9 % functions |
| P8.9 | `cd frontend && npx playwright test` in the clone | All pass headless | **Pass**: 5 of 5 |
| P8.10 | `npm run db:plan-check` and `npm run db:benchmark` | 6 plans within target, no sequential scan of `checkins` or `payments` | **Pass**: Q1 0.165 ms, Q2 0.054 ms, Q3 0.224 ms, Q4 0.107 ms, Q5 0.420 ms, Q6 0.036 ms. Q2 chose `idx_payments_gym_date` in this run, `idx_payments_date` in the committed run; both are covering index-only paths |
| P8.11 | gitleaks over the full history; search the frontend for polling | Clean | **Pass**: 7 commits scanned, no leaks. Frontend timers are limited to the clock, relative-time refresh, request timeout, WebSocket watchdog and reconnect backoff, and toast expiry; data arrives only over the WebSocket and on explicit refetch |
| P8.12 | Push to the private submission repository and add the reviewer | Submitted | Pending: requires the repository name and the owner's approval to push |

The committed benchmark figures in `benchmarks/RESULTS.md` come from the P6 run. The figures
above are from this drill and differ only by run-to-run noise.
