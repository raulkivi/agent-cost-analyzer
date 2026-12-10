# 0003. Shared UI kit package

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- **Status:** Accepted (partly implemented: design tokens and `theme.css` move in phase 5, and the `Waterfall` chart moves to `charts-core` in phase 4)
- **Date:** 2026-12-09

## Context

`mcp-apps` imported ten modules and `theme.css` from the web app through package subpaths.
The chat views therefore depended on the whole web app.

## Decision

A new package, `packages/ui-kit`, holds the formatters, the `Tag`, `StatTile` and `SegmentedControl` primitives, the view helpers and the contrast math.
`web` and `mcp-apps` import them from there, and `web` re-exports them from their old paths.

## Consequences

- `ui-kit` depends on `domain` and `react` only, and has no API client, host bridge or `fetch`.
- Still open: `packages/mcp-apps/src/views/cost-change/CostChangeWaterfall.tsx` imports `@agent-cost-analyzer/web/charts/Waterfall`.
- Still open: `packages/web/src/theme.css` holds the tokens and styles, and `packages/ui-kit` has no stylesheet.
- Both open imports are listed as known failures in `scripts/package-boundaries.test.mjs`, so any other `mcp-apps` import of `web` fails the test.
- Enforced by `scripts/package-boundaries.test.mjs` (allowed package edges) and `packages/ui-kit/src/package-exports.test.ts` (the `exports` map and no reach outside `ui-kit`, `domain` and `react`).

## Alternatives considered

- Keep importing from `web`: not chosen, because it keeps the chat views' dependency on the whole web app.
- Copy the files into `mcp-apps`: not chosen, because it duplicates the code.
