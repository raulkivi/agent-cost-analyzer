# 0005. Hatched gap for missing data

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- **Status:** Accepted (partly implemented: the chart core and the renderer contract exist; the other web charts and the chat views still handle missing data in their own way until tasks 4.3a to 4.4)
- **Date:** 2026-12-09

## Context

Charts showed missing data in three ways: left out, as a band, or hatched, depending on the chart.
A period with no known figure should look the same on every surface.

## Decision

A period or turn with no known figure is drawn as a hatched gap labeled "unknown".
It is never left out, never shown as zero and never interpolated.
The chart core owns this rule, so no renderer implements it on its own.

## Consequences

- An unknown datum in `packages/charts-core/src/value/` has a reason and no value field, so a renderer has no number to print.
- `packages/web/src/charts/TrendColumns.tsx` draws the hatch pattern for unknown periods.
- The renderer contract in `packages/charts-core/src/testing/` checks the rule over the rendered DOM (rules D1 to D7), and `packages/web/src/charts/renderer-contract.toys.test.tsx` shows that each rule can fail.
- Until phase 4 finishes, the other charts keep their own handling.

## Alternatives considered

- Leave the gap out, show it as a band, or choose per chart: not chosen, because these keep the three current behaviors, and the hatched gap is the most visible of them and does not rest on color.
