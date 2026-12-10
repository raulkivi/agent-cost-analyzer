# Ledger v2 hand-off: design system and architecture change

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Prepared 9 December 2026 for `raulkivi/agent-cost-analyzer`, from the code at commit `fde5fe8` (6 December 2026).

This folder holds everything needed to implement two accepted proposals: the Ledger v2 design system and the target architecture. Nothing here has been implemented yet. Unzip it into the repository as `docs/plans/ledger-v2/` and work from it with Claude Code.

## What is in this folder

| Path | What it is | Use it for |
| --- | --- | --- |
| `README.md` | This brief | Order of work, process, prompts, open questions |
| `architecture-plan.md` | Target architecture and the eight-phase plan | The source of truth for phases 0 to 7 |
| `route-grammar.md` | The route type, the URL grammar, fallbacks and the exact spec for the route module | The source of truth for phase 2 |
| `session-cache.md` | A profile of the server calls, the session cache design and the exact spec for its pure module | The source of truth for phase 6 step 2 (tasks 6.2a and 6.2b) |
| `charts-core.md` | The chart core's value model, chart models, table twin, renderer contract, the exact scale spec and the migration map of all 37 charts | The source of truth for phase 4 |
| `architecture-diagram.png` | Target package dependencies | Read with the plan |
| `design-system/README.md` | Ledger brand book: principles, color, type, spacing, hosts, inspectors | Design rules |
| `design-system/migration.md` | Audit of today's styles, decisions, 16 migration steps, open items | Phase 5, step by step |
| `packages/ui-kit/src/tokens/tokens.json` | All tokens, four themes (version 5). Moved here from `design-system/` in phase 5 step 1b | The single source for token values |
| `design-system/tokens.css` | The same tokens compiled by hand, with `[data-theme]` selectors | Only the component previews load it. The app's file is the generated `packages/ui-kit/src/tokens/tokens.css` |
| `design-system/components/bundle.css` | Reference styles for all components, roles only | Port into component styles |
| `design-system/components/<Name>/` | 27 components, each a `README.md` (rules) and `preview.html` (reference markup), plus a cover preview | Component behavior and states |
| `design-system/assets/Logos/` | Icon notes and the Ledger product icon | Icons |
| `tools/contrast.py` | Contrast and colour-meaning tests for `tokens.json` | Ported to `packages/ui-kit/src/tokens/tokens-contrast.test.ts` (phase 5 step 2). The script stays as the reference: run it with the path of `tokens.json` |
| `chart-register.csv` | All 37 charts: where used, data, encoding, missing-data rule, source file | Phase 4, and any chart work |
| `mockups/*.png` | Seven screens rendered from the design canvas | Visual targets |
| `mockups/source/` | The mockups' HTML sources and layout file | Exact markup and spacing |

The previews in `design-system/components/` expect `tokens.css` and `bundle.css` to be loaded and a `data-theme` attribute (`light`, `dark`, `paper` or `contrast`) on the root element.

## Order of work

The plan says phases 2 to 6 can run side by side. For one maintainer working with an agent, do them in this order:

1. **Phase 0, guardrails.** Dependency test, behavior baseline, performance baseline. No code moves.
2. **Phase 1, shared UI package.** Create `packages/ui-kit`; `mcp-apps` stops importing `web`.
3. **Phase 5, Ledger tokens.** The 16 steps in `design-system/migration.md`. Tokens and primitives land in `ui-kit`.
4. **Phases 2 and 3, routes, then the feature split.** One feature per pull request.
5. **Phase 4, chart core.** One chart at a time, against `chart-register.csv`.
6. **Phases 6 and 7, server and documentation.** Any time after phase 0.

The design goes before the feature split because phase 3 moves every view's markup. Restyling first means each view is moved once, already on tokens, and the baseline tests from phase 0 protect both changes.

## Process for every step

1. Write the test named in the plan step. Run it and see it fail for the expected reason.
2. Make the smallest change that passes it.
3. Run the whole suite, lint and type check.
4. Open one pull request per step. It must be revertible on its own.
5. Tick the step off in `architecture-plan.md` or `design-system/migration.md` in the same pull request.
6. Run each task in a subagent on the model its row names. The ratings are in `architecture-plan.md` ("Task breakdown: complexity and model") and in `design-system/migration.md` ("Task ratings").

Rules that hold throughout:

- No component stylesheet contains a literal color. Components use role tokens only.
- Missing data is a hatched gap and the word "unknown". It is never zero, left out or interpolated.
- Every chart has a "View as table".
- `mcp-apps` never imports from `web`. `charts-core` has no React and no styles.

## Prompts for Claude Code

Start each session in the repository root, on a new branch.

**Kick-off (once):**

```text
Read docs/plans/ledger-v2/README.md, architecture-plan.md and
design-system/migration.md. Do not change any code yet. Check each claim
about the current code against the repository (file sizes, imports from web
in mcp-apps, the three missing-data behaviors) and list anything that no
longer matches. Then propose the pull requests for phase 0.
```

**Each step:**

```text
Implement phase <N> step <M> from docs/plans/ledger-v2/architecture-plan.md.
Follow the process in the README: write the failing test first and show me
the failure, then make it pass with the smallest change. Use SOLID design.
Run the full test suite, lint and type check. Stop after this one step and
summarize what changed.
```

**Design steps (phase 5):**

```text
Implement migration step <N> from docs/plans/ledger-v2/design-system/migration.md.
Token values come only from design-system/tokens.json. For component rules
read design-system/components/<Name>/README.md and compare the result with
mockups/<Screen>.png. Test first. No literal colors in component styles.
```

**Chart steps (phase 4):**

```text
Port chart <ID> from docs/plans/ledger-v2/chart-register.csv to charts-core.
The register row gives its data, encoding, missing-data rule and source file.
Write the contract test first (hatched gap for unknown, table twin exposed).
Keep the old chart until I accept the new one on the same fixture.
```

## Done when

- The dependency test passes with no known failures. Until phase 4 the waterfall import is the one allowed exception for `mcp-apps`.
- `App.tsx` is a shell under 200 lines, and a size check enforces it.
- Every main view, session, turn and dashboard tab has a URL, and Back works.
- No chart computes its own scale or missing-data handling, and every chart has "View as table".
- No component stylesheet contains a literal color, and the contrast tests pass in all four themes.
- The architecture overview fits on a few screens and links to one decision record per decision.

## Open questions

These need your answer. The agent should not decide them.

| Question | Needed before |
| --- | --- |
| Which dashboard tabs does the VS Code extension turn on? | Phase 2 |
| What size limit do chat hosts put on a view file? | Phase 4 |
| Does per-round usage exist in every log source? | Phase 6 step 3 |
| Who reviews the phase 3 pull requests? | Phase 3 |
| Items under "Still open" in `design-system/migration.md` | Phase 5 |

## Known limits of this package

- The design has not been tested with users.
- The prompt categories in the system prompt inspector (identity, work, tools, style, yours, workspace) are a first proposal. Token counts in the mockups are estimates.
- `mockups/SystemPrompt.png` shows whole-number percentages. The design system specifies one decimal; follow the design system.
- The mockups show the Turns view, both inspectors and three themes. Other views (dashboard, tool audit, savings, replay, settings) have component rules but no full-screen mockup.
- In `chart-register.csv`, the dashboard tabs Cost over time, Compare, Project and Billing are listed as web app only, because which tabs the extension enables was not verified.
- The repository copies of `architecture-plan.md` and `design-system/migration.md` were corrected against the code on 9 December 2026 and are the working source. The live documents do not carry those corrections yet.
- `architecture-plan.md` began as an export of the live document. Where the two disagree on a fact about the code, the repository copy wins; on design intent, ask the maintainer.

## Live sources

| Artifact | Link |
| --- | --- |
| Architecture and implementation plan | https://claude.ai/artifact/TYNzoUSkJdXr6rrYDYzFgx |
| Chart register (sheet) | https://claude.ai/artifact/MP9kDMciqCTS3hx4PRuXKx |
| Ledger design system | https://claude.ai/code/artifact/53853d54-3e41-4fc9-b2e0-aa50c7d5a4eb |
| Mockups canvas | https://claude.ai/code/artifact/cc044393-5015-4a22-a291-dc97f7f91395 |

The files here were taken from design system version `1796825430-5991`, canvas version `1796825130-1966`, plan revision 9 and register revision 6.
