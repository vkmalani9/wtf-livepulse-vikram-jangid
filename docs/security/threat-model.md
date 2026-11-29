# Threat Model (STRIDE)

Scope: the three-container local deployment, plus the controls that carry over to a hosted deployment. Authentication is out of the specification's scope. An auth middleware seam and an RBAC design are provided for later stages ([scalability S4](../architecture/scalability.md)).

## Trust boundaries

```mermaid
flowchart LR
  U[Browser<br/>untrusted input] -- TB1: HTTP / WS --> N[nginx edge]
  N -- TB2: internal network --> B[Backend]
  B -- TB3: SQL, least privilege --> D[(PostgreSQL)]
  R[Repository / CI] -- TB4: supply chain --> B & N
```

| Boundary | Crossing data | Primary controls |
|---|---|---|
| TB1 | Query params, JSON bodies, WebSocket upgrades | Validation, rate limits, payload limits, Origin allow-list, security headers |
| TB2 | Proxied requests | Same-origin proxy; backend port exposed only for local development |
| TB3 | Parameterised SQL | `livepulse_app` role, statement timeout, no dynamic SQL |
| TB4 | Dependencies, images, secrets | Lockfiles, `npm audit`, image scan, gitleaks, pinned base images |

## STRIDE analysis

| # | Threat | Category | Target | Control |
|---|---|---|---|---|
| S1 | Forged Origin opens a WebSocket from a hostile page | Spoofing | Gateway | `Origin` allow-list at upgrade; same-origin delivery |
| S2 | Unauthenticated use of simulator and dismiss endpoints | Spoofing | API | Out of scope per spec. Mitigated by a rate limit and the auth middleware seam; listed in Known Limitations |
| T1 | SQL injection via `gym_id`, `severity` or `dateRange` | Tampering | DB | zod validation (UUID, enums) + parameterised queries only; lint rule bans string-built SQL |
| T2 | Mass-assignment on PATCH | Tampering | Anomalies | Endpoint accepts no body fields; only `dismissed` is set |
| T3 | Dismissing critical anomalies | Tampering | Anomalies | Server-side severity check inside a `FOR UPDATE` transaction → 403 |
| R1 | Untraceable state changes | Repudiation | Simulator, anomalies | Structured logs with request id, route, actor IP and outcome for every mutation |
| I1 | Stack traces or SQL in error responses | Information disclosure | API | Central error handler; generic 500 message outside development |
| I2 | Credentials in repo, image layers or logs | Information disclosure | Repo, images | No literals (ADR-0011); `.dockerignore`; log redaction; gitleaks in CI |
| I3 | Member PII (email, phone) over-exposed | Information disclosure | API | Responses carry only fields the UI needs (name, last check-in); email and phone are never returned |
| I4 | XSS through member names in the feed | Information disclosure | UI | React escaping; no `dangerouslySetInnerHTML`; strict CSP (`default-src 'self'`) |
| D1 | Request floods | Denial of service | API | Rate limits; body ≤ 10 KB; statement timeout 2 s; pool limits |
| D2 | WebSocket connection or slow-consumer exhaustion | Denial of service | Gateway | Connection cap, `maxPayload`, heartbeat eviction, backpressure shedding |
| D3 | Overlapping job runs | Denial of service | DB | Single-flight scheduler; advisory leader lock |
| E1 | App compromise leads to schema damage | Elevation of privilege | DB | `livepulse_app` has no DDL; destructive Reset only through a `SECURITY DEFINER` function |
| E2 | Container breakout impact | Elevation of privilege | Host | Non-root users, read-only root filesystem where possible, no privileged mode, minimal images |
| E3 | Vulnerable dependency | Elevation of privilege | Supply chain | `npm audit --audit-level=high` gate; Trivy image scan; minimal dependency set |
## Security controls checklist

All items are verified; evidence per control is in the [security review](security-review.md).

- [x] `helmet` defaults + CSP at nginx (`default-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'`)
- [x] CORS restricted to `ALLOWED_ORIGINS`
- [x] `express.json({ limit: '10kb' })`; `x-powered-by` disabled
- [x] zod validation for every route; unknown keys rejected
- [x] Parameterised SQL only; `statement_timeout` and `idle_in_transaction_session_timeout` set on pools
- [x] Rate limits (mutating 30/min, read 300/min)
- [x] WebSocket Origin check, `maxPayload`, connection cap, heartbeat, backpressure
- [x] Config schema fails fast; secrets only from env; redacted logging
- [x] Two DB roles; app role without DDL
- [x] Non-root containers, pinned images, `.dockerignore`, `npm ci --omit=dev`
- [x] gitleaks, `npm audit`, Trivy in CI
- [x] No PII beyond member name in API responses
