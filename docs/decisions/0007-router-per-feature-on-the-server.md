# 0007. One router per feature on the server

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- **Status:** Accepted (implemented)
- **Date:** 2026-12-09

## Context

`packages/server/src/services/api/api-service.ts` held the API for every feature in one file of 689 lines.
Each feature change therefore touched the same file.

## Decision

Each server feature is a transport-neutral class in `packages/server/src/services/api/<feature>/`.
`ApiService` stays the one facade and delegates to these routers.
Domain services stay under `packages/server/src/services/`, because the MCP tools use them too.

## Consequences

- `api-service.ts` is 318 lines and holds the dependency interface, re-exports, the constructor and the delegations.
- A feature's API code lives in one folder, so a feature change lands in one place.
- Enforced by `packages/server/src/services/api/api-structure.test.ts`, which checks the import rule and caps `api-service.ts` at 318 lines.

## Alternatives considered

- Leave `api-service.ts` as it is: not chosen, because every feature would keep changing the same file.
