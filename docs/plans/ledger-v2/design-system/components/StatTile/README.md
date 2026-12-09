# StatTile

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

One headline figure with its label, unit and a note that says how complete it is.

- Label in `overline`, value in `figure-xl` (tabular), unit as a muted 12px suffix, note in `caption`.
- The note carries coverage ("21 of 23 turns known") whenever a figure is partial. Never round a partial total into a full-looking one.
- A change value uses `.delta-up` / `.delta-down` **and** a written sign.
- `.stat-tile-value--alert` (`color-danger-text`) is only for bad news that needs action, such as failed calls.
- Tiles wrap in `.stat-tiles` (min 150px). Use `stat-tile--wide` only for values that don't fit.

Maps to: `ui/StatTile.tsx`, `SessionKpiTiles.tsx`.
