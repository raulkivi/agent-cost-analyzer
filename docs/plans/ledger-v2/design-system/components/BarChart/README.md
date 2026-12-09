# BarChart

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Horizontal bars for ranked lists (tools, models, projects), optionally stacked by status or series.

- Bars are `size-bar` (12px) thick, with a 2px `color-bg` gap between segments and a `radius-md` data end on the last segment only.
- Labels sit left (identifiers in `.mono`). The value sits right of the bar in `color-text`, tabular, and spells out the parts that matter ("15 · 4 failed"), since color is never alone.
- Status segments use `color-status-*`, identity segments `color-series-N` in slot order, and single-series charts `color-accent`.
- Clicking a row filters everything, and the selected row gets `color-accent-tint`.
- Always include a legend when there is more than one color, plus "View as table".

Maps to: `.hbars` in tool audit and insights.
