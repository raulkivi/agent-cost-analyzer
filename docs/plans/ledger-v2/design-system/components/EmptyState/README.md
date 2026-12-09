# EmptyState

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

What a view shows when it has nothing to show, and why.

- A dashed `color-border-strong` frame, a 24px muted glyph in the product's stroke style, a `heading` title, one or two sentences of muted body text, then actions.
- Name the cause and the fix: "No sessions yet" plus the setting to turn on, "No turns match these filters" plus Clear filters, "This turn made no request to the model".
- Offer Learn mode when the user has no data of their own.
- **Partial data is not empty.** Show the data and a Banner with coverage ("21 of 23 turns known").

Maps to: the empty states in `ui/AsyncView.tsx`, Learn and Analyze.
