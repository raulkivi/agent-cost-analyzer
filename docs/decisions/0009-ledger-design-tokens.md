# 0009. Ledger design tokens

**Last changed:** 2026-12-11 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- **Status:** Accepted (partly implemented: token source, emitter, contrast tests, and role aliases for the old names that equal a role; the colors moved to the Ledger values in step 4, which the owner approved on 2026-12-11 from before and after screenshots)
- **Date:** 2026-12-09

## Context

The Ledger design system's migration is already planned, tested and accepted.
Its tokens belong in `ui-kit`, so the migration needs phase 1 first, and phase 1 is done.

## Decision

Apply the planned Ledger token migration rather than redesign the styles again.

## Consequences

- Done: `packages/ui-kit/src/tokens/tokens.json` is the single source, and `tokens.css` is generated from it by an emitter and checked by a test.
- Done (step 3): the standalone app loads the generated file before `theme.css`, and four old color names are aliases of roles. The pairs that differ waited for the owner's look in step 4.
- Done (step 4, color move, approved by the owner on 2026-12-11): the remaining old names are aliases of roles and the status colors come from `tokens.css`, so the app's colors move to the Ledger values. The owner decided on 2026-12-10 that the app keeps Commit Mono and square corners, so `tokens.json` carried those values until step 6. Step 6 (owner, 2026-12-11) moved the app to IBM Plex Sans and IBM Plex Mono, and `font-mono` is now Plex Mono.
- Done (step 4, lint, 2026-12-11): stylelint runs in CI (`npm run lint:css`, `color-no-hex` and `function-disallowed-list: color-mix`), and component CSS holds no literal color. Literals no role equals sit in named stand-in custom properties in the definition blocks, listed in `migration.md` step 4, until they become roles.
- Not done: `packages/web/src/theme.css` still holds most of the tokens the app uses, and the MCP Apps views and the extension do not load the generated file.
- The migration steps are in `docs/plans/ledger-v2/design-system/migration.md`.
- The phase exit criterion is that no component stylesheet holds a literal color (enforced by the lint) and the contrast tests pass in all four themes.
- The contrast math is in `packages/ui-kit/src/lib/contrast.ts`, and the theme check is `packages/web/src/theme-contrast.test.ts`.

## Alternatives considered

- Redesign the styles again: not chosen, because the migration plan already exists, is tested and was accepted.
