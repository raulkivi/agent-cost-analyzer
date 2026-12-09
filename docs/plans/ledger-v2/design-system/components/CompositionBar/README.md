# CompositionBar

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

A stacked bar of the system prompt by category, with filter chips, so size is the first thing a reader sees.

- One segment per category in the `color-prompt-*` colors, sized by estimated tokens, with a 2px gap between segments.
- Each chip repeats the category: swatch, name, tokens and share. The bar never stands alone.
- Selecting a segment or chip filters the inspector to that category and dims the others. "All parts" clears the filter.
- Shares show one decimal so they add up to 100%. Token counts are estimates from text length, and the component says so.
- At most seven categories: the six named ones plus Other. A tag the mapping doesn't recognize goes to Other, never to a new color.

Maps to: a new header for `SystemPromptInspector.tsx`. It replaces the separate Icicle view for the top level; Icicle stays for full depth.
