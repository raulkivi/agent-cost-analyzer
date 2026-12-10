# Why a new system, and how to migrate

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

This section is the recommendation itself: what the audit of `raulkivi/agent-cost-analyzer` found, what Ledger v2 decides and why, and a step-by-step migration (steps 1 to 12, then the inspector steps 13 to 16) in which every step starts with a failing test.

## What the audit found

The audit covered `packages/web/src/theme.css` (1,418 lines), `theme-vscode.css`, `packages/mcp-apps/src/theme/*.css`, the twelve MCP view stylesheets, `Design/styles.css`, `Design/README.md`, and screenshots of all three surfaces.

1. **Three looks for one product.** The VS Code webview and MCP views use *Industry*: Barlow and Barlow Condensed, cool grays and blueprint corner marks. The standalone app overrides Industry with *Ledger*: parchment, Commit Mono for all UI and Source Serif 4 for prose. A user who has both the extension and the app sees two different products.
2. **Tokens are palette steps, not roles.** Components name `--color-accent-100` or `--color-neutral-800`. In the Ledger dark theme, the ramps run backwards (100 is a dark tint and 900 is a near-black scrim), so the same class name means opposite things per theme. Each host adapter then re-derives those steps again with `color-mix()`.
3. **Values hide outside tokens.** `theme.css` has 36 `color-mix()` expressions and 20 literal hex colors (14 distinct) outside token declarations (the alert red `#b02a2a`, the QlikView list-box grays), each with a dark-mode override bolted on.
4. **All-mono UI costs readability.** In the standalone app, labels, prose-like notes and figures share Commit Mono at one weight, so a KPI value doesn't stand out from its label. Column headers wrap ("CACHE / READ") because mono is wide.
5. **Decoration competes with data.** Blueprint corner marks on every card add four "+" glyphs per panel. In a stacked list, these fall between rows and read as noise.
6. **Undersized text.** Kickers are 10px. Body text is 13px in the app, the editor's size in VS Code, and 14–15px in the design handoff.
7. **Cost direction is red versus blue in one place and danger versus success in another.** The waterfall uses `--color-diverging-*`, and MCP views use the host's danger and success colors (green fails 3:1 on VS Code Light Modern, as the code itself notes).

What is already good and is **kept**: the contrast discipline (`theme-contrast.test.ts` in web and mcp-apps), the validated 8-slot series palette, status colors chosen to hold on light, dark and High Contrast grounds, the host-adapter pattern, height-capped payload blocks, and the Ledger's parchment, slate and rust palette.

## Decisions

| Decision | Chosen | Considered | Why |
|---|---|---|---|
| One look | Ledger palette everywhere | Keep Industry for hosts | The Ledger palette is newer, warmer and already validated. In hosts, only the accent shows anyway. |
| Type | IBM Plex Sans + Mono | Commit Mono + Source Serif 4 (today) · Barlow (Industry) | One superfamily with tabular figures, a true mono for identifiers, and OFL licensing on `@fontsource`. It is two families instead of four. |
| Token model | Semantic roles (`color-surface-sunken`) | Ramp steps (today) | Roles keep meaning across themes and hosts, and adapters map a role, not a step. |
| Cost direction | Rust ↑ / blue ↓ | Red ↑ / green ↓ | Safe for color blindness, and it reuses the brand pair. |
| Corners | Square, hairline | Industry's 2/4/7 radii | Both themes already override the radii to 0, so this makes the code's real behavior official. |
| Blueprint marks | MCP outer frame only | Everywhere / nowhere | They identify the view inside a chat host without adding noise inside the app. |
| Density | Dense default + Comfortable setting | Dense only · Comfortable only | The target users scan large tables, so Dense comes first. The setting covers long reading sessions and accessibility. |
| Themes | Light, Dark, Paper, High contrast; Auto default; hosts follow their own | Light + Dark only (the interview answer) · also Ink, Dusk, Phosphor | Paper fixes tinted screenshots and projectors. High contrast is the one theme that widens who can use the app. Ink and Dusk duplicate Dark; Phosphor is a later opt-in extra. |
| Spacing names | Keep `space-N = 2N px` | Rename to a 4px base | The existing names already follow one rule, so a rename would touch every file for no gain. |

## Architecture (SOLID applied to styles)

- **Single responsibility:** `tokens.css` holds values only, `ledger.css` holds components only (no literals), and each `adapter-*.css` maps a host only.
- **Open/closed:** a new host (say JetBrains) is a new adapter file, and components don't change.
- **Liskov substitution:** every adapter must provide every role. A test enumerates the roles in `tokens.json` and fails if an adapter leaves one unmapped.
- **Interface segregation:** components depend on the few roles they use. MCP views never need `color-surface-sunken` from the host, because that role is derived from the host ground inside the adapter.
- **Dependency inversion:** components depend on roles (an abstraction), not on `--vscode-*` or host variables (details). Only adapters know host variable names.

## Migration plan (test first)

Confirmed: **step-by-step PRs**, with aliases so nothing breaks in between. Each step lands as its own PR. The test is written first and fails, then the change makes it pass.

1. **Token source of truth.**
   *Test:* `tokens.test.ts` parses `tokens.json` and asserts that the base theme (light) has a value for every token, that the tokens falling back to light in another theme are an explicit pinned list (21 today, so a new gap fails), that `var(` and `color-mix(` appear nowhere in the file, and that every `{alias}` target exists and is not itself an alias (the emitter turns an alias into `var()` in the CSS). It also checks the four themes, that the emitter accepts the file, and that the committed `tokens.css` is up to date.
   *Change:* `tokens.json` moves to `packages/ui-kit/src/tokens/` (the single source; `design-system/tokens.css` stays only for the component previews), and `npm run tokens:build` writes `tokens.css` there through the emitter. `npm run tokens:check` exits 1 and names the file when it is out of date. Nothing imports `tokens.css` yet; step 3 does.
2. **Contrast as a unit test.**
   *Test (done):* a new `tokens-contrast.test.ts` in `packages/ui-kit/src/tokens/` reads the pairs from `tokens.json` (fallback and aliases resolved per theme) and ports every check of `docs/plans/ledger-v2/tools/contrast.py`, in all four themes. These pairs already pass in this system. `web`'s and `mcp-apps`' `theme-contrast.test.ts` parse `theme.css` and host snapshots and stay as they are.
3. **Role aliases (no visual change).**
   *Test (done):* a snapshot of computed styles for the five key screens stays unchanged. `packages/web/e2e/specs/computed-styles.spec.ts` collects, for every element under `<body>`, the computed `color`, `background-color`, the four `border-*-color`, `outline-color`, `fill`, `stroke`, `font-family`, `font-size`, `border-radius` and `box-shadow`, on five screens (dashboard overview, session turns with the scrubber, turn inspector with the payload viewer, session tool audit, settings dialog) in the light and dark Playwright projects, and compares them with `packages/web/e2e/snapshots/computed-styles.json`. A difference fails the test and names the element and the property. It runs in the normal e2e job (about 9 s). It reads `packages/web/dist`, so build first. After an intended visual change, regenerate with `npm run build --workspace=packages/web` and `UPDATE_STYLE_SNAPSHOT=1 npm run test:e2e --workspace=packages/web -- specs/computed-styles.spec.ts`, then review the diff.
   *Change:* define the old names as aliases of roles in `theme.css` (`--color-accent-100: var(--color-accent-tint)`, `--color-neutral-100: var(--color-surface-sunken)`…).
4. **Replace literals.**
   *Test:* a lint rule (stylelint `color-no-hex` plus `function-disallowed-list: color-mix`) fails on component CSS. stylelint is not installed today, so this step adds it as a development dependency.
   *Change:* move `#b02a2a`, the list-box grays and the `color-mix` tints to roles. Delete the `html[data-color-mode="dark"] .stat-tile-value--alert…` overrides.
5. **Adapters.**
   *Test:* an adapter-completeness test (every role mapped) and the MCP and VS Code contrast tests against the recorded host snapshots in `docs/plans/mcp-apps-spike-results/`.
   *Change:* rewrite `theme-vscode.css` and `theme-mcp-host.css` to map roles, and drop `brand.css`'s duplicated ramp.
6. **Type.**
   *Test:* `a11y.test.tsx` asserts no computed font-size under 11px, and that `.stat-tile-value` and `td.num` have `tabular-nums`.
   *Change:* swap the `@fontsource` imports in `fonts.ts` for Plex Sans and Mono, set `--font-body` to sans, and use mono only for `.mono`, code and payload.
7. **Components.**
   *Test:* each component's existing `*.test.tsx` plus a class-contract test per component (renders the classes in `bundle.css`).
   *Change:* port `bundle.css` from this system into `theme.css`'s component section, and remove `Blueprint` from in-app cards.
8. **Cost colors.**
   *Test:* waterfall and delta tests assert that the sign is present in the text and that the color comes from `color-cost-up` or `color-cost-down`.
   *Change:* replace `--color-diverging-*` and `--view-text-rise/fall`.
9. **Density.**
   *Test:* with `data-density="comfortable"`, rows compute to 36px, body text to 15px and controls to 32px, and Dense is unchanged by default.
   *Change:* add a Density setting to Config. The CSS swaps three size tokens and one type style under `[data-density]`.
10. **New component specs** (charts, session list, scrubber, dialogs, drawers, empty and loading states).
   *Test:* per component, a role-only CSS lint, the a11y checks in its README (dialog focus trap, scrubber arrow keys, `aria-busy` on loading), and the contrast pairs.
   *Change:* port the classes from `bundle.css` view by view.
11. **Rename and icon.** "Industry" appears in public docs, so the rename is a documented change, not a silent one.
   *Test:* a docs check (`scripts/*.test.mjs`) fails if `Industry` appears in `README.md`, `docs/vision.md`, `docs/architecture.md` or the guides, outside a "history" note. Today `README.md` has no occurrence, `docs/architecture.md` has three and `docs/vision.md` one. A snapshot test pins the icon's fill to `color-accent-fill`.
   *Change:* in `docs/architecture.md` (the `theme.css` layers and `theme/` rows) and `docs/vision.md` (the fallback-tokens line), say "Ledger" and add one sentence that Ledger v2 replaces the former Industry look. Leave the dated history in `CHANGELOG.md`, `docs/implementation-plan.md` and `implementation-plan-gantt.md` as written, and add a new CHANGELOG entry. Set `icon.svg`'s fill to `#4b607c`, then re-render `icon.png` with the existing `rsvg-convert` command.
12. **Clean-up.** Remove the alias block from step 3 once a grep for old names returns zero.

## Task ratings

Each migration step has a complexity rating and the model that suits it, by the rule in `architecture-plan.md` ("Task breakdown: complexity and model"). Where a step has a small pure part with an exact specification, that part is listed for the local model setup8. The ratings are a first assessment, refined when phase 5 starts.

| Step | Content | Complexity | Model | Done |
| --- | --- | --- | --- | --- |
| 1a | Emitter from `tokens.json` to `tokens.css` as a pure function | low | setup8 | [x] |
| 1b | `tokens.json` in `ui-kit`, `tokens.test.ts`, the build step | medium | Sonnet | [x] |
| 2 | Contrast and color-meaning tests read from `tokens.json`, ported from `tools/contrast.py`, four themes | medium | Sonnet | [x] |
| 3 | Role aliases with a computed-style snapshot of the five key screens | medium | Sonnet | [ ] |
| 4 | Replace literals; add stylelint and its two rules | medium | Sonnet | [ ] |
| 5 | Rewrite the VS Code and MCP host adapters to map roles; adapter-completeness test | high | Opus | [ ] |
| 6 | Type: IBM Plex Sans and Mono, minimum size, tabular figures | medium | Sonnet | [ ] |
| 7 | Port the component styles from `bundle.css`, one component group per pull request | medium | Sonnet | [ ] |
| 8 | Cost colors on the waterfall and deltas | low | Haiku | [ ] |
| 9 | Density setting | medium | Sonnet | [ ] |
| 10 | New component specifications, view by view | medium | Sonnet | [ ] |
| 11 | Rename Industry to Ledger in the documents; icon fill | low | Haiku | [ ] |
| 12 | Remove the alias block | low | Haiku | [ ] |
| 13 | Tag-to-category mapping as a pure function, from a given table | low | setup8 | [ ] |
| 14 | Part sizes: estimates, totals and shares over the prompt tree | low | setup8 | [ ] |
| 15 | `PromptPart` and `CompositionBar` | medium | Sonnet | [ ] |
| 16 | Per-round usage in the turn inspector. The same work as phase 6 step 3 | high | Opus | [x] |

## Answered in the interview

- Direction: evolve Ledger. Type: IBM Plex Sans + Mono (not Commit Mono). Surfaces: all three. Density: Dense with a Comfortable toggle. Themes: Light + Dark, Auto default, and VS Code and chat follow the host. Rollout: step-by-step PRs.

Round 3: the cost unit follows the source (AI Credits for Copilot, USD for Claude Code and pi), explanations are plain and factual, the icon moves to `#4b607c`, and "Industry" is public, so it is renamed in step 11.

## Changed after the UX review (tokens v3)

- **Color meanings separated.** Success is teal and error crimson, so neither shares a value with cost up/down or the accent. Rust means only "cost went up", and the scrubber marks compaction with a dark cap instead.
- **Lightness, not hue alone.** Cost up and down now differ by at least 1.6:1 in both themes, and success and error by 1.25:1.
- **Contrast gaps closed.** Control edges on dialogs and tooltips in dark reach 3:1. Status marks are checked on the selection tint.
- **New tests in the contrast suite** (add to migration step 2): no two meanings share a value; the lightness pairs above; control edges on overlays.
- **Narrow widths.** Tables and charts scroll instead of clipping or shrinking, the segmented control hugs its options, and tile units don't wrap.
- **Clearer states.** Disabled buttons are sunken with a dashed edge, neutral tags are outlined, the loading bar is 4px, and unknown-cost turns are hatched.
- **Waterfall** gains connector lines between steps. **Cover** no longer overlaps its tagline.

## Added in the second pass

- **InteractionStates:** default, hover, focus, pressed, disabled and selected, drawn for buttons, inputs, tabs and rows, with `color-accent-fill-hover` and `-active` tokens (contrast-tested).
- **FormControls, Tabs, AppHeader, AllowanceMeter:** the pieces the first pass lacked. Tabs now switch views and SegmentedControl switches a unit or period. Theme, density and status text move out of the header into Settings.
- **ListBox** has all four associative states again: selected, possible, alternative, excluded.
- **Density** covers tiles, tags, bars, list rows, inputs and tabs, not only table rows.

## Themes added (tokens v4)

- **Paper** and **High contrast** join Light and Dark. This reverses the interview's "Light + Dark only" at the maintainer's request.
- *Test first:* the contrast suite runs every pair in all four themes, and High contrast has its own stricter rule (text 7:1, marks 4.5:1). Add a test that Auto resolves to High contrast under `prefers-contrast: more`.
- *Change:* two more `html[data-color-mode]` blocks generated from `tokens.json`, a four-way theme setting in Settings, and dash classes on chart series.

## Inspectors (accepted mockups, tokens v5)

The maintainer accepted the turn inspector and system prompt inspector mockups. Each step starts with a failing test.

13. **Tag-to-category mapping.**
   *Test:* `system-prompt-menu.test.ts` asserts every known tag maps to one of the seven categories, an unknown tag maps to `other`, and a subpart returns its top-level ancestor's category.
   *Change:* replace `CATEGORICAL_PALETTE` cycling and `tintForDepth` in `lib/system-prompt-menu.ts` with the mapping and the `color-prompt-*` tokens. Remove `assignTextColors`: text is no longer tinted.
14. **Part sizes.**
   *Test:* for a fixture prompt, each part's estimate plus its children's equals the parent's total, top-level totals equal the prompt's, and shares sum to 100.0%.
   *Change:* derive estimated tokens from text length per node (labeled as an estimate), with total and own for parents.
15. **PromptPart and CompositionBar.**
   *Test:* `SystemPromptInspector.test.tsx` covers Readable showing the tag label and no tag in the body, Raw showing both tags, the "continued" label, collapse hiding subparts, the category filter, and the breadcrumb for a level-three part.
   *Change:* build both components from `bundle.css`. Keep Icicle as a third format for full depth.
16. **Per-round usage in the turn inspector.**
   *Test:* the turn inspector builders (`turn-inspector-builder.test.ts`, `agent-host-turn-inspector-builder.test.ts`) return usage per round, and the rounds sum to the turn's figures.
   *Change:* add usage to each round in the server payload and show it as `.round-usage` beside the round switch. Where a source has no per-round usage, show "per-round usage unknown", not zeros.

## Still open

- The category names and which tags belong to each are a first proposal, and need a pass against real captured prompts from each source.
- No user testing yet: the design is reasoned and contrast-tested, not observed in use.
- Chart specifics (axis density, label rules), and whether the MCP card frame keeps the blueprint corners in every host.
