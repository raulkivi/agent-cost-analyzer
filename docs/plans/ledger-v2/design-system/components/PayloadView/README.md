# PayloadView

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

A height-capped, syntax-coloured view of a captured request or response, used in the Turn Inspector.

- Mono `payload` style on `color-surface-sunken`, scrolling inside its cap (args/result 140px, added messages 260px, response 320px, reasoning 200px).
- Pretty mode colors keys `color-json-key`, literals `color-json-literal`, strings `color-text` and punctuation `color-json-punct`, all at 4.5:1. Raw mode shows the exact bytes in `color-text`.
- Each block has an `overline` label ("Args", "Result"), so two blocks are never unlabelled twins.
- Encrypted reasoning shows an outline `encrypted` tag and "withheld by the provider", not the literal string.

Maps to: `TurnInspector.tsx`.
