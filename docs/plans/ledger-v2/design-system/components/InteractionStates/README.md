# InteractionStates

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Every interactive element in its default, hover, focus, pressed and disabled states, drawn side by side.

- **Hover** raises a control to `color-surface` (primary: `color-accent-fill-hover`). It never moves or resizes anything.
- **Focus** is always the 2px `color-focus` ring, offset 2px outside controls and inset inside rows and cells. It shows on keyboard focus only (`:focus-visible`).
- **Pressed** sinks to `color-surface-sunken` (primary: `color-accent-fill-active`).
- **Disabled** is muted text on a sunken ground with a dashed edge, plus a tooltip saying why when the reason isn't obvious.
- **Selected** rows use `color-accent-tint` with a 2px `color-accent` rule, which is separate from focus: a row can be both.
- A sorted column header turns `color-text` and shows an arrow. Set `aria-sort`.
- The `.is-hover`, `.is-focus` and `.is-active` classes exist so these states can be drawn and tested. Don't use them in the product.

Maps to: every interactive class in `theme.css`; test them in `a11y.test.tsx`.
