# 0009. Ledger design tokens

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- **Status:** Accepted (partly implemented: token source and emitter; nothing uses them yet)
- **Date:** 2026-12-09

## Context

The Ledger design system's migration is already planned, tested and accepted.
Its tokens belong in `ui-kit`, so the migration needs phase 1 first, and phase 1 is done.

## Decision

Apply the planned Ledger token migration rather than redesign the styles again.

## Consequences

- Done: `packages/ui-kit/src/tokens/tokens.json` is the single source, and `tokens.css` is generated from it by an emitter and checked by a test.
- Not done: nothing imports the generated file, and `packages/web/src/theme.css` still holds the tokens the app uses.
- The migration steps are in `docs/plans/ledger-v2/design-system/migration.md`.
- The phase exit criterion is that no component stylesheet holds a literal color and the contrast tests pass in all four themes.
- The contrast math is in `packages/ui-kit/src/lib/contrast.ts`, and the theme check is `packages/web/src/theme-contrast.test.ts`.

## Alternatives considered

- Redesign the styles again: not chosen, because the migration plan already exists, is tested and was accepted.
