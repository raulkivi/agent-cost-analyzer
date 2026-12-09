# SegmentedControl

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Picks one of two to six mutually exclusive views or units, such as Learn/Analyze, 7/30/90 days, or AI Credits/USD.

- The checked option takes `color-accent-fill` with `color-on-accent`. Unchecked options are transparent, separated by `color-border` hairlines, inside one `color-border-strong` edge.
- Options use the `label` style (12px/500) and sentence case.
- Avoid placing more than three segmented controls in a row. Too many reads as a toolbar of switches, as on today's Dashboard. Group them with an `overline` label, or move the rarer ones into a menu.
- Implement as radio inputs (`<input type=radio>` inside a label) or as buttons with `aria-pressed`. Either way, arrow keys move the choice.

Maps to: `packages/web/src/components/ui/SegmentedControl.tsx`.
