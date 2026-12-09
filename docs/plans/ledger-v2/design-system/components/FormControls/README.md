# FormControls

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Text input, search, select and checkbox: the controls for filtering sessions and editing settings.

- Fields are `size-control` high on `color-surface-sunken` with a `color-border-strong` edge (3:1), square, with a `label`-style label above. In a toolbar the label sits to the left.
- Numbers typed into a field are right-aligned and tabular, with the unit in a hint below ("AI Credits per month"), never inside the value.
- **Hover** darkens the edge to `color-text`. **Focus** shows the 2px `color-focus` ring. **Disabled** uses a dashed edge and muted text.
- **Invalid** fields get a doubled `color-danger-text` edge and a message that says what to enter, with an example. Validate on blur, not on every keystroke.
- Search has a 16px magnifier, filters as you type, and clears with Escape.
- Checkboxes use the native control tinted with `color-accent-fill`, in a row at least `size-target-min` high, with the label clickable.

Maps to: `.input` and `.field` in `theme.css`, the session search, Config and `ColumnChooser.tsx`.
