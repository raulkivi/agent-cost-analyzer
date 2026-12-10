# 0004. Charts core package

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- **Status:** Accepted (partly implemented: the web dashboard's columns chart uses it; the other web charts (tasks 4.3a and 4.3b) and the eight chat-view charts (task 4.4) are not ported yet)
- **Date:** 2026-12-09

## Context

The chat views redrew their eight charts, and each chart computed its own scale and missing-data handling.
The chat views ship as one small file and need hatched gaps, which the common chart libraries do not give.

## Decision

A new package, `packages/charts-core`, computes what every chart needs: scales, layout, the missing-data model and table data.
It has no React and no styles, and each surface renders it through a thin renderer.

## Consequences

- Built: the value model, the columns-over-time model, the table type and the scale kit under `packages/charts-core/src/`.
- `packages/web/src/charts/TrendColumns.tsx` renders `layoutColumnsOverTime`; `packages/mcp-apps` does not import the package yet.
- `charts-core` depends on `domain` only, and `packages/charts-core/src/package-exports.test.ts` pins its exports and imports.
- The renderer contract (`charts-core/testing`, rules L1 to L5 and D1 to D7) is run by `packages/web/src/charts/TrendColumns.contract.test.tsx`.

## Alternatives considered

- Adopt a chart library: not chosen, because the chat views need hatched gaps, which the common libraries do not provide.
- Keep two implementations: not chosen, because the duplicated scale and missing-data code is the problem to remove.
