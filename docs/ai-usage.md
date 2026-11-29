# AI Usage

Summary of how AI tools were used in this project and how their output was controlled. The
README's *AI Tools Used* section is the short version.

## Tools

| Tool | Role |
|---|---|
| Claude Code (Anthropic), desktop app | Coding assistant for implementation, tests, configuration and documentation drafts |
| Claude Code built-in browser | Reading brand styles from wtfgyms.com; visual checks of the running dashboard |

## Where AI was used

| Area | AI contribution | Owner contribution |
|---|---|---|
| Requirements | Cross-checked the two specification documents for conflicts (recorded as T- and N- items in the [decision log](decision-log.md)) | Resolved the open product questions (decisions D-1 to D-8) |
| Architecture | Proposed the design and wrote the ADRs and design documents | Set the quality and security bar; reviewed and approved the architecture before implementation started |
| Implementation | Generated most of the code: SQL migrations and indexes, seed, backend, WebSocket gateway, anomaly engine, simulator, React frontend, Docker and CI configuration | Directed each stage, requested changes (for example the sidebar layout, light/dark themes and WTF branding), and accepted or rejected the results |
| Testing | Wrote unit, integration and end-to-end tests and the validation, plan-check and benchmark scripts | Defined what had to be proven; reviewed results |
| Operations | Ran the stack, tests and security scanners; diagnosed and fixed reported issues | Provided and maintained the environment |

## How output was verified

AI-generated work was accepted only when an automated check or measurement backed it:

- `npm run db:validate`: 22 acceptance checks on the seeded data.
- `npm run db:plan-check` and the query-plans test: no sequential scans on large tables.
- `npm run db:benchmark`: `EXPLAIN ANALYZE` output committed in `benchmarks/raw/`.
- Jest coverage thresholds and the Playwright suite against the running stack.
- gitleaks, `npm audit` and Trivy in CI.
- A clean-clone [release checklist](quality/release-drill.md).

These checks caught real defects in generated code, which were then fixed:
- a module cycle that made the backend container restart in a loop;
- an untyped SQL parameter in the simulator;
- a content security policy violation from inlined fonts;
- a race that decremented the anomaly count twice;
- a configuration default broken by a dependency upgrade.
