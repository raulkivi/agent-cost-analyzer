# 0002. State in feature hooks and the route

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- **Status:** Accepted (implemented)
- **Date:** 2026-12-09

## Context

The root component of the web app held 23 pieces of state in a 1,044-line `App.tsx`.
The only state that features share is the route.

## Decision

Each feature folder under `packages/web/src/features/` keeps its state in React hooks.
The shared state is the route, which a feature reads with `useRouteControl()`, and the shell composes the features.
No state library is used.

## Consequences

- `packages/web/src/App.tsx` is 175 lines, and `packages/web/src/App.size.test.ts` fails above 199 lines.
- Feature tests run with an in-memory route and an in-memory transport (`packages/web/src/test-support/feature-harness.tsx`).
- No workspace `package.json` declares a state library.
- Enforced by `packages/web/src/features/import-rule.test.ts`, which forbids a feature from importing another feature or the shell.

## Alternatives considered

- A global store library: not chosen, because the route already holds the shared state, and a store would add a dependency for no gain.
