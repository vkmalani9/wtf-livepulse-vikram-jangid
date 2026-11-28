# ADR-0011 — Configuration and Secrets

- Status: Accepted
- Requirements: SEC-01, INF-02, REJ-6, T-16, T-25

## Context
The specification wants every variable preconfigured in compose for a zero-setup cold start, and forbids committed credentials.

## Decision
- **Compose** references `${VAR:-default}` only. Local-development defaults are documented in `.env.example` and marked local-only. `.env` is git-ignored.
- **Application code** contains no credentials. `config/index.js` parses `process.env` with a zod schema at boot and fails fast with a redacted error.
- **Test runners** resolve connection settings in this order: `process.env`, then the repo-root `.env`, then `.env.example`. No literal credentials appear in test source.
- **Two database roles:** owner (migrations, seed, maintenance) and `livepulse_app` (request path). See [data-architecture §7](../data/data-architecture.md#7-roles-and-privileges).
- **Logs** redact connection strings and authorization headers.

## Consequences
The cold start remains a single command. Secret scanning (gitleaks) runs in CI with an allow-list limited to `.env.example`.
