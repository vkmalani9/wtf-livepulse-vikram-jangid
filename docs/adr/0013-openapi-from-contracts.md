# ADR-0013 — OpenAPI Generated from Contracts

- Status: Accepted
- Requirements: API-10, SUB-02

## Decision
- The OpenAPI 3.1 document is generated from the zod schemas in `packages/contracts`.
- It is served at `/api/docs` (Swagger UI) and `/api/openapi.json`.
- Integration tests assert that each route's actual response conforms to its documented schema.

## Consequences
API documentation cannot drift from the implementation.
