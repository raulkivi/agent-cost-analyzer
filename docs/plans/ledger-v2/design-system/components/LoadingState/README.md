# LoadingState

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Placeholder while logs are read or prices are fetched: a thin progress bar, a line saying what is happening, and skeleton rows shaped like the result.

- A 2px `color-accent` bar on `color-surface-sunken`. It slides only when the user allows motion (`prefers-reduced-motion`) and is static otherwise.
- The status line names the work and the count when known ("Reading 214 session logs…").
- Skeleton rows match the real table's columns and `size-row` height in `color-surface-sunken`, with no shimmer.
- Wrap the view in `aria-busy="true"`. Show nothing for loads under 300ms, to avoid flashes.

Maps to: the loading branch of `ui/AsyncView.tsx`.
