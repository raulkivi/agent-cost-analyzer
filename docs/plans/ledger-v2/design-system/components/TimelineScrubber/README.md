# TimelineScrubber

**Last changed:** 2026-12-12 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

A strip of one column per turn, its height the turn's cost, for moving through a session and spotting expensive turns.

- Columns are `color-accent` on a `color-border-strong` baseline, `size-scrubber` (32px) tall, with a 2px gap. The current turn is `color-accent-fill` with a focus-style ring.
- Heights are linear on one cost basis for the whole session: billed AI Credits where the log has them, else the cost the log reports, else the priced cost (the preferred order, taken over the session). The most expensive turn fills the strip; any known cost above zero is at least 2px. A turn with no figure on that basis is unknown.
- Context compaction turns keep the `color-accent` fill and gain a 4px `color-text` cap, since rust is reserved for cost increases. Unknown-cost turns are a hatched `color-cost-unknown` column at half the strip height, never a zero-height column. The title spells both out ("Turn 6: cost unknown").
- The head reads "Turn 3 of 8 · 5.37 AI Credits", 1-indexed; a reported or priced basis reads "$0.42 reported cost" or "$0.42 priced cost", and an unknown turn "cost unknown".
- Every turn is always visible and the strip never scrolls: columns share the width with no minimum, the gap goes to 0 when gapped columns would be under 3px, and below 1px a turn, neighbors share a 1px column that shows the highest cost among them (unknown only if every turn in it is).
- Keyboard: it is one `role="slider"`, where ←/→ move a turn and Home/End jump; columns are not tab stops. Previous/Next buttons give pointer users the same moves, and a click (or drag) on the strip selects the turn under it.

Maps to: `TimelineScrubber.tsx`.
