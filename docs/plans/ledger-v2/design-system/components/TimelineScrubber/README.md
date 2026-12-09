# TimelineScrubber

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

A strip of one column per turn, its height the turn's cost, for moving through a session and spotting expensive turns.

- Columns are `color-accent` on a `color-border-strong` baseline, `size-scrubber` (32px) tall, with a 2px gap. The current turn is `color-accent-fill` with a focus-style ring.
- Context compaction turns keep the `color-accent` fill and gain a 4px `color-text` cap, since rust is reserved for cost increases. Unknown-cost turns are a hatched `color-cost-unknown` column at a neutral height, never a zero-height column. The title spells both out.
- The head reads "Turn 3 of 8 · 5.37 AI Credits", 1-indexed.
- Keyboard: it is one `role="slider"`, where ←/→ move a turn and Home/End jump. Previous/Next buttons give pointer users the same moves.

Maps to: `TimelineScrubber.tsx`.
