# ADR-0007 — Business Timezone Asia/Kolkata

- Status: Accepted
- Requirements: M-04, A-01, AN-02, AN-04, Q2, T-09

## Decision
- All instants are stored as `TIMESTAMPTZ`.
- `ALTER DATABASE wtf_livepulse SET timezone = 'Asia/Kolkata'`.
- `TZ=Asia/Kolkata` for the backend container.
- "Today", weekday, hour-of-day and operating-hours checks are computed in SQL, never in JavaScript from UTC.
- The UI renders times with the IST formatter from the contracts package.

## Consequences
`CURRENT_DATE`, `EXTRACT(DOW/HOUR)` and the materialized view agree with Indian business days and gym hours.
