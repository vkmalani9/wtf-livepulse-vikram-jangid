# ADR-0009 — JavaScript with JSDoc and `tsc --checkJs`

- Status: Accepted
- Requirements: INF-03 (file names `app.js`, `pool.js`, `main.jsx`), SEC-03

## Decision
- Source stays `.js` / `.jsx`, as the required structure names them.
- Types are expressed with JSDoc and zod-inferred typedefs from `packages/contracts`.
- `tsc --noEmit --checkJs` runs in CI with `strict` enabled.

## Consequences
Compile-time safety with no build step for the backend. The frontend keeps Vite's native JSX pipeline.
