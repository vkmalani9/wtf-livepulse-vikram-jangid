# ADR-0013 — OpenAPI Generated from Contracts

- Status: Accepted
- Requirements: API-10, SUB-02

## Decision
- The OpenAPI 3.1 document is generated from the zod schemas in `packages/contracts`.
- Endpoints are listed once, with their schemas, in `API_ENDPOINTS` (`packages/contracts/src/api/endpoints.js`); the backend builds the document from that list with zod's JSON Schema export.
- It is served at `/api/openapi.json` and as a static, script-free reference page at `/api/docs` (Swagger UI would need third-party scripts that the content security policy forbids).
- Integration tests assert that the registered Express routes equal the catalogue and that responses conform to their schemas.

## Consequences
API documentation cannot drift from the implementation.
