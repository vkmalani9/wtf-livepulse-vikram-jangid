# Security Review

Reviewed against the [threat model](threat-model.md) on the seeded stack (`docker compose up`).
Each control lists where it is implemented and how it was verified.

## Edge and HTTP

| Control | Implementation | Evidence |
|---|---|---|
| Strict CSP, no inline scripts | `frontend/nginx.conf` (`default-src 'self'`, `frame-ancestors 'none'`, `connect-src 'self'`); theme bootstrap is an external file (`public/theme-init.js`); fonts are never inlined as `data:` | `curl -I http://localhost:3000/` returns the header; E2E suite runs with zero CSP violations in the console |
| Hardening headers | `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy` at nginx, which is the single source for proxied responses (upstream copies are hidden); `helmet` on the API uses the same `DENY` policy | Response headers on both ports |
| Same-origin API | nginx proxies `/api` and `/ws`; the browser never needs CORS in production | `connect-src 'self'` holds with live updates working |
| CORS allow-list | `ALLOWED_ORIGINS` (config schema) | Allowed origin receives `Access-Control-Allow-Origin`; `Origin: http://evil.example` receives no CORS headers |
| Body limit, fingerprinting | `express.json({ limit: '10kb' })` and a 16 KB edge limit that answers with the same JSON error envelope; `x-powered-by` disabled | `http-kernel.test.js` (413 on oversized body) |
| Rate limits | `platform/http/rate-limit.js`: 300 reads / 30 writes per minute per client | `http-kernel.test.js` (31st write in a minute returns 429) |
| Input validation | zod schemas from `@livepulse/contracts`, `.strict()` objects reject unknown keys | `http-kernel.test.js`, `anomalies.test.js` (400 with error envelope) |
| Error hygiene | Single error envelope `{ error: { code, message, requestId } }`; stack traces never leave the process | `http-kernel.test.js` |

## Realtime

| Control | Implementation | Evidence |
|---|---|---|
| Origin check on upgrade | `backend/src/websocket/server.js` accepts origins on the allow-list or the page's own host (same-origin), so the stream works under any public hostname while cross-site pages are refused | `realtime-server.test.js` (same-host origin accepted, foreign origin refused); `realtime.test.js` |
| Inbound payload cap | `maxPayload` (4 KB) on the server; inbound frames are ignored | `realtime.test.js` (oversized frame closes with 1009) |
| Connection cap | `MAX_CLIENTS = 500`, further upgrades refused with 503 | `realtime-server.test.js` (upgrade beyond the cap refused with 503) |
| Liveness | Heartbeat message plus protocol ping; sockets that miss a pong are terminated | `realtime-server.test.js` (silent peer terminated, responsive peer kept); E2E "live indicator" test |
| Backpressure | Clients above the 1 MB buffered-bytes ceiling receive `RESYNC_REQUIRED` and are closed with 1013 instead of growing memory | `realtime-server.test.js` (slow consumer told to resync and closed with 1013) |
| Client-side validation | Every inbound message is parsed against the contract schema before it reaches a store | `frontend/src/realtime/connection.js` |

## Data

| Control | Implementation | Evidence |
|---|---|---|
| Parameterised SQL only | Every repository statement uses `$n` placeholders; no string-built SQL | Code review of `backend/src/repositories/*`; `query-catalog.js` |
| Least-privilege role | App connects as `livepulse_app` (DML on application tables, no DDL); owner `wtf` is used only for seeding and maintenance | `database.test.js` asserts `CREATE TABLE` fails with `permission denied` |
| Runaway query protection | `statement_timeout` and `idle_in_transaction_session_timeout` on every pool (`db/pool.js`) | Code review of `db/pool.js` |
| Privileged reset contained | `livepulse_reset_to_baseline()` is `SECURITY DEFINER` with a fixed `search_path`; `EXECUTE` revoked from `PUBLIC` and granted only to `livepulse_app` | Migration `005_events_and_triggers.sql`; `simulator.test.js` exercises the reset |
| No PII beyond member name | API responses never include email or phone; contracts define the full response shape | Contract schemas in `packages/contracts/src/api` |

## Secrets and configuration

| Control | Implementation | Evidence |
|---|---|---|
| No credentials in source | Compose reads `${VAR:-local-default}`; `.env` is git-ignored; `.env.example` documents every variable | gitleaks over the full history: no leaks |
| Fail-fast configuration | zod environment schema; messages name the variable, never its value | `config.test.js` |
| Redacted logging | pino `redact` covers passwords, connection strings, authorisation headers and cookies | `logger.test.js` |

## Supply chain and containers

| Control | Implementation | Evidence |
|---|---|---|
| Dependency audit | `npm audit --omit=dev --audit-level=high` in CI | 0 vulnerabilities in production and development dependencies |
| Image scanning | Trivy (HIGH/CRITICAL, fixable) on both application images in CI | 0 findings on `wtf-livepulse-backend` and `wtf-livepulse-frontend` |
| Patched base images | `apk upgrade --no-cache` in both runtime stages; nginx 1.31 (mainline) carries the fixes for the 1.30 advisories; npm removed from the backend runtime | Trivy before: 7 HIGH (backend), 75 HIGH/CRITICAL (frontend); after: 0 and 0 |
| Non-root | Backend runs as `node` (uid 1000), frontend as nginx uid 101 | `docker compose exec <svc> id` |
| Read-only root filesystem, no capabilities | `read_only: true`, `tmpfs: /tmp`, `cap_drop: [ALL]`, `no-new-privileges` | `CapEff: 0000000000000000` in `/proc/1/status`; writes outside `/tmp` fail |
| Minimal build context | `.dockerignore` excludes `.env`, `node_modules`, tests and reports; `npm ci --omit=dev` for the backend | Image contents |

## Residual risks

| Risk | Rationale |
|---|---|
| No authentication | Out of scope for this release (single-operator dashboard on a trusted network). The scalability notes describe adding an identity provider at the edge. |
| `style-src 'unsafe-inline'` | Required by chart libraries that set inline styles; scripts remain `'self'` only. |
| Rate limits are per process | Sufficient for one backend instance; a shared store is the path for horizontal scaling. |
| Local-default database passwords | Development defaults only; any shared deployment overrides them through `.env`. |
