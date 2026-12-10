# 0001. Hash routes for navigation

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- **Status:** Accepted (partly implemented: the VS Code webview keeps its route in memory, not in `location.hash`)
- **Date:** 2026-12-09

## Context

The web app held the current view in component state, so a reload reset it and there was no back button or deep link.
A VS Code webview has no address bar paths, so path-based URLs do not work there.

## Decision

Navigation uses hash routes, such as `#/analyze/session/<id>/turn/3`, built from a pure route model in `packages/web/src/routes/route.ts`.
The route is the source of truth for what the shell shows, and the stored view state only restores the last route on start.

## Consequences

- The route model has no browser access, so its tests run without a DOM.
- The standalone app reads and writes the route through `location.hash` (`packages/web/src/routes/browser-route-source.ts`).
- The VS Code webview uses an in-memory route source (`packages/web/src/routes/host-routing.ts`, `MemoryRouteSource`), so the same grammar is not in the webview's URL.
- The grammar is in `docs/plans/ledger-v2/route-grammar.md`.
- Enforced by `packages/web/src/routes/route.test.ts`, `route.property.test.ts` and `route.acceptance.test.ts`.

## Alternatives considered

- History API paths: not chosen, because paths are not available in a VS Code webview.
- Local storage only: not chosen, because it can restore the last view but cannot give deep links or a back button.
