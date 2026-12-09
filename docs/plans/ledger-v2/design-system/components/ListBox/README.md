# ListBox

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

An associative filter list: click a value to filter everything, and Ctrl/⌘-click to pick several. It replaces the QlikView grays with roles.

- The header uses `overline` on `color-surface`. Rows sit on `color-surface-sunken`, are `size-row` high and show a tabular count on the right.
- Four states, each with a cue besides color and a title:
  - **Selected:** `color-accent-fill` with `color-on-accent` and a filled square mark.
  - **Possible:** plain. It matches the current selections.
  - **Alternative:** muted on `color-surface` with a hollow square mark. It is in the same list as a selection and you can switch to it.
  - **Excluded:** muted with a strike-through. A selection in another list rules it out.
- Use `role="listbox"` with `aria-multiselectable` and `aria-selected` per option.

Maps to: the Insights dashboard's `.listbox` (`insights/`).
