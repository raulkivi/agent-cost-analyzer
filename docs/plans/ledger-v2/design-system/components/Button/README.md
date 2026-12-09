# Button

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Square, 28px-high buttons in three kinds: primary for the one action that moves the task forward, secondary for the rest, and ghost for link-like actions inside text and tables.

- **Primary** (`.btn-primary`): `color-accent-fill` ground with a `color-on-accent` label. At most one per view.
- **Secondary** (`.btn`): transparent, with a `color-border-strong` edge (3:1) so it reads as a control on every ground.
- **Ghost** (`.btn-ghost`): `color-accent-text`. Use it for "View as table", "Dismiss" and links inside cells. Inside a table, drop the padding but keep a 24px target (`size-target-min`).
- **Small** (`.btn-sm`): 24px high, for header-row actions like "Inspect request/response".
- Labels are sentence case and name the verb and object. Icons (16px, 1.5 stroke) go before the label.
- Disabled buttons switch to muted text and a hairline edge, not opacity, so the label stays legible.

Maps to: `.btn*` classes used across `packages/web/src/components`.
