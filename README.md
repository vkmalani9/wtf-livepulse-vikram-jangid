# WTF LivePulse

Real-time multi-gym intelligence engine for WTF Gyms operations: live occupancy, revenue, anomaly detection, churn risk and peak-hour analytics across ten locations.

## Quick Start

**Prerequisite:** Docker Desktop (or Docker Engine with Compose v2).

```bash
docker compose up
```

| Service | URL |
|---|---|
| Dashboard | http://localhost:3000 |
| API | http://localhost:3001 (also proxied at http://localhost:3000/api) |
| PostgreSQL | localhost:5432 (`DB_PORT` overrides the host port) |

No other step is required. Defaults for every setting live in `docker-compose.yml`; see [`.env.example`](.env.example) to override them.

### Developing locally

```bash
npm ci          # once, at the repository root
npm run verify  # lint, format check, type check, unit tests, frontend build
```

## Documentation

Architecture, data design, API and real-time contracts, threat model and decision records are in [`docs/`](docs/README.md).
