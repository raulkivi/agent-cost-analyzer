# DataTable

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

The ledger itself: dense, sortable rows of figures, one line per row.

- Headers in `overline`, muted, on `color-surface`, sticky, with a `color-border-strong` underline. Headers never wrap. Shorten them ("Input tok.") and put the full name in a tooltip.
- Numbers use `.num`: tabular figures, right-aligned, header right-aligned too. Identifiers (model, tool, path) use `.mono`.
- Rows are `size-row` (28px) with `color-border` hairlines. Hover shows `color-surface`. Selected rows show `color-accent-tint` plus a 2px `color-accent` inset rule, and arrow keys move the selection.
- A missing cost reads "unknown" (`.unknown`), never 0 or a dash.
- Turn numbers are 1-indexed.

Maps to: `TurnsTable.tsx`, `SubagentRunsTable.tsx`, the findings and ledger tables.
