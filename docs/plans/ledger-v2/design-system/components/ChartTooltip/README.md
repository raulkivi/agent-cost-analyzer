# ChartTooltip

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

The detail card for a hovered or focused point, column or marker.

- `color-surface-overlay` with a `color-border-strong` edge and `shadow-overlay`, the only lifted element besides dialogs and drawers.
- A title with the full date (Sep 14, 2026), then rows of swatch · name · tabular value, then a muted footer with unit, basis and coverage.
- It opens on hover **and** keyboard focus, and Escape closes it. Pointer-events none, so it never steals the hover.
- Name text stays `color-text`, never the series color.

Maps to: `.chart-tooltip` and the price-change popover.
