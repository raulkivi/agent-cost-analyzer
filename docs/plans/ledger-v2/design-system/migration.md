# Why a new system, and how to migrate

**Last changed:** 2026-12-11 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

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
   *Change (done):* `theme.css` defines an old name as `var(--role)` only where the role equals the old value in light and in dark, the two color modes the app has today. Four pairs qualify, computed from `theme.css` and `tokens.json` and pinned in `packages/web/src/theme-roles.test.ts`:

   | Old name | Role | Light | Dark |
   |---|---|---|---|
   | `--color-neutral-700` | `--color-text-muted` | `#5c5752` | `#9fa4ab` |
   | `--color-accent-100` | `--color-accent-tint` | `#dde3ea` | `#243246` |
   | `--color-accent-600` | `--color-accent` | `#5b7698` | `#6a9fcc` |
   | `--color-accent-2-100` | `--color-rust-tint` | `#f0ddd5` | `#3a2a27` |

   One flat rule for both modes, after the two mode blocks, holds the four aliases, and the old literals are gone from the mode blocks. The plan's own example `--color-neutral-100: var(--color-surface-sunken)` is not equal in dark (`#252f3d` against `#10161e`), so it is not aliased; the pairs that differ are listed under step 4. Only `--color-accent-100` was an equal example.
   *Mechanism:* `packages/web/src/main.tsx` imports the generated `tokens.css` before `theme.css`, so at equal specificity `theme.css` wins every name both files declare. Seven names differ between the files (`--color-status-success` and `--color-status-error` in both modes, `--color-status-denied` and `--color-series-6` in dark, `--font-mono`, `--radius-sm` and `--radius-md`), and each keeps today's value in the app; step 4 and the later steps retire them one by one. `tokens.css` adds 49 custom properties that nothing reads. One of them, `--color-border`, was read by `.projects-rates` as `var(--color-border, rgba(127, 127, 127, 0.3))` and always took the fallback, so that rule is now the literal fallback. `theme-roles.test.ts` fails if any source uses a name only `tokens.css` defines. The MCP Apps views and the extension do not load `tokens.css`, and the `:root` Industry set is untouched; the aliases sit under `html[data-color-mode]`, which only the standalone app sets. `theme-contrast.test.ts` reads `tokens.css` first, as the app loads it. The bundle's CSS grows from 75.47 kB to 82.11 kB (gzip 13.44 kB to 14.53 kB) because `tokens.css` carries all four themes.
4. **Replace literals.**
   *Test:* a lint rule (stylelint `color-no-hex` plus `function-disallowed-list: color-mix`) fails on component CSS. This step adds stylelint as a development dependency.
   *Change:* move `#b02a2a`, the list-box grays and the `color-mix` tints to roles. Delete the `html[data-color-mode="dark"] .stat-tile-value--alert…` overrides.
   *Visible changes found in step 3 (the owner approves each before merge):* the old names below differ from the role the plan maps them to in at least one mode, so step 3 left them as literals. Moving them to the role changes what a user sees, in the cells marked with an arrow.

   | Old name | Role | Light | Dark |
   |---|---|---|---|
   | `--color-accent-2` | `--color-rust` | `#b86b52` (same) | `#e8704f` → `#dc6443` |
   | `--color-accent-2-600` | `--color-rust-text` | `#9b5641` → `#8f4f3b` | `#ec8a6e` (same) |
   | `--color-control-border` | `--color-border-strong` | `#7d766f` (same) | `#6b737e` → `#7d8590` |
   | `--color-neutral-100` | `--color-surface-sunken` | `#e2ddd9` (same) | `#252f3d` → `#10161e` |
   | `--color-accent-700` | `--color-accent-text` | `#4b607c` (same) | `#8ab4da` → `#7aaad4` |
   | `--color-accent-800` | `--color-accent-fill-hover` | `#34445a` (same) | `#b3cde6` → `#8ab4da` |
   | `--color-accent-900` | `--color-accent-fill-active` | `#26313f` (same) | `#d4e3f1` → `#b3cde6` |
   | `--color-divider` | `--color-border` | 40% mix of `#8b847d` → `#cfc8c2` | 50% mix of `#495059` → `#323b47` |
   | `--color-diverging-increase` (step 8) | `--color-cost-up` | `#e34948` → `#b86b52` | `#e34948` → `#dc6443` |
   | `--color-diverging-decrease` (step 8) | `--color-cost-down` | `#1c5cab` → `#1f4e85` | `#3987e5` → `#9cc8f0` |

   The same-name tokens differ too, and `theme.css` won them until this step: `--color-status-success` (light `#2f7fb0` → `#0f6b5f`, dark `#5d9fd6` → `#4fc4b0`), `--color-status-error` (light `#d6453d` → `#c93a52`, dark `#e8704f` → `#f0708a`), `--color-status-denied` (dark `#9085e9` → `#a78bfa`) and `--color-series-6` (dark `#008300` → `#2f9a2f`); `--font-mono` and `--radius-sm` and `--radius-md` also differed (Commit Mono and 0 in the app against IBM Plex Mono, 2px and 4px in `tokens.json`); the owner decided on 2026-12-10 that the app keeps its own values, so `tokens.json` now carries them and the difference is gone. The status colors are the teal and crimson switch the plan lists as unowned. The ramp steps with no role (`neutral-200` to `neutral-600`, `neutral-800`, `neutral-900`, `accent-200` to `accent-500`, `accent-2-200` to `accent-2-900` except `-600`) stay literals until the components that use them move to roles.

   *Color move (prepared 2026-12-10, approved by the owner and merged 2026-12-11):* the owner decided that the colors move to the Ledger values all together, in one pull request, after seeing before and after screenshots. This part replaces the literals with role aliases for the eight pairs above and the same-name status colors; the lint rule, stylelint and the hard-coded colors in component CSS are covered in the "Lint and stand-ins" paragraph below. In `theme.css`, the eight old names are `var(--role)` aliases in the flat alias rule, and their literals and the status and series literals (`--color-status-success` and `--color-status-error` in both modes, `--color-status-denied` and `--color-series-6` in dark) are gone from the mode blocks, so `tokens.css` supplies those values. `--color-diverging-increase` and `--color-diverging-decrease` stay literals until step 8. `theme-roles.test.ts` pins the moved pairs and the status colors, and `theme-color-mode.test.ts` and `theme-contrast.test.ts` read `tokens.css` too, because an alias resolves through it. The standalone dark series 6 is now `#2f9a2f`.
   *Lint and stand-ins (2026-12-11):* stylelint 17 is a development dependency, and `npm run lint:css` runs in CI beside `npm run lint`. It fails on a hex color (`color-no-hex`) or a `color-mix()` (`function-disallowed-list`) in a component rule of `packages/web/src` and `packages/mcp-apps/src`; custom-property definitions are exempt. Component CSS now holds no literal color. No role in `tokens.json` equals any of the old values in every mode the rules apply in, and the roles exist only under `html[data-color-mode]`, so the VS Code webview and the MCP Apps views cannot read them. Each literal and `color-mix()` therefore moved into a named stand-in custom property in the definition blocks of `theme.css` (`:root`, with dark values in the dark block) and of `theme-vscode.css`, with the same computed value in every mode. The stand-ins that read a token the webview sets on `<body>` are declared there again. The stand-ins still waiting for a role: `--alert-text`, `--alert-ground`, `--text-on-strong-ground`, `--text-on-pale-ground`, `--selection-ground`, `--listbox-ground`, `--listbox-alternative-ground`, `--listbox-excluded-ground`, `--listbox-excluded-text`, `--severity-critical-ground`, `--severity-high-ground`, `--severity-medium-ground`, `--severity-low-ground`, `--dialog-scrim`, and the washes `--selection-wash`, `--corner-mark-color`, `--control-hover-wash`, `--control-active-wash`, `--ghost-hover-wash`, `--ghost-active-wash`, `--input-hover-border`, `--session-row-hover-wash`, `--table-rule`, `--table-row-hover-wash`, `--list-row-hover-wash`, `--bar-row-hover-wash`, `--soft-value-text`, `--listbox-rule`, `--sim-wash`, `--savings-pressed-wash`, `--ledger-grid-major`, `--ledger-grid-minor` (and the extension's `--contrast-active-outline` and `--sim-wash-editor`). The dark overrides for the alert red and the alternative and excluded grays are gone because the stand-ins carry the dark values; nothing a user sees changed. The owner accepted the stand-ins on 2026-12-11. *Follow-up:* turn each stand-in into a role in `tokens.json` or map it to an existing one. Each such change alters a computed color, so it is a visible change that needs the owner's approval from before and after screenshots. Step 4 stays unticked in the Task ratings table until that follow-up is done.
   *Screenshots:* before and after full-page screenshots of ten screens in light and dark (dashboard overview, cost over time, compare, session turns, turn inspector, tool audit, settings, savings, system prompt inspector, Learn start) with side-by-side sheets and a table of every changed token are the owner's review material. The owner approved them on 2026-12-11. Step 4 stays unticked in the Task ratings table (see the lint paragraph above).
   *No-attribute check:* with no `data-color-mode` attribute (the VS Code webview, the MCP Apps views), every custom property resolves as before: 2,796 values compared in Chromium across eight host cases, none differ.
   *Computed-style snapshot:* regenerated. Only color properties changed (border, background, text, outline and fill colors); no font, size, radius or shadow value changed.
5. **Adapters.**
   *Test:* an adapter-completeness test (every role mapped) and the MCP and VS Code contrast tests against the recorded host snapshots in `docs/plans/mcp-apps-spike-results/`.
   *Change:* rewrite `theme-vscode.css` and `theme-mcp-host.css` to map roles, and drop `brand.css`'s duplicated ramp.
5a. **Paper and High contrast in the standalone app.**
   *Decision (owner, 2026-12-10):* the standalone app keeps Commit Mono and square corners, so `tokens.json` now carries the app's `font-mono` (Commit Mono) and `radius-sm` and `radius-md` (0) until step 6 decides the type. Step 6 then replaced Commit Mono with IBM Plex Mono. This step is numbered 5a so the existing step numbers stay valid.
   *Test:* the theme setting offers Auto, Light, Dark, Paper and High contrast, sets `html[data-color-mode]` to `paper` or `contrast`, and Auto resolves to High contrast under `prefers-contrast: more`; the computed-style spec and the contrast tests cover both new modes.
   *Change:* the theme setting and its pre-paint script in the standalone app learn the two new modes, and `theme.css` aliases follow `tokens.css` in them.
   *Done (2026-12-11):* `lib/theme-mode.ts` is the one place that names the five preferences and resolves Auto (High contrast under `prefers-contrast: more`, else Dark under `prefers-color-scheme: dark`, else Light); `lib/color-mode.ts` keeps only storage (same key, `aca.colorMode`; a stored `auto`, `light` or `dark` still works), the DOM attribute and the two media queries, and `use-color-mode.ts` re-resolves Auto when either query changes. The `<head>` script in `index.html` mirrors the module, and `color-mode.test.ts` runs it against `resolveThemeMode` for every stored value and system preference. The setting is a self-contained select named "Color theme" (Auto, Light, Dark, Paper, High contrast), not the segmented control: five segments clip the header at 1440 px, and `color-mode.spec.ts` now asserts that every header control lies inside the header (the status text, which ellipsizes by design and was already 6 px short on main, is exempt from the clipped-label check). It stays absent in the VS Code webview and the MCP Apps views. `theme.css` has a Paper block and a High contrast block (the tonal ramps, the stand-ins that name a ground or its text, the series dashes in High contrast) and a shared rule for the ledger shape and the cost direction (`--color-diverging-*` follow `--color-cost-up` and `--color-cost-down`); the alias rule lists all four modes. Stand-ins in Paper: `--alert-text` danger-text, `--dialog-scrim` scrim, `--text-on-strong-ground` on-accent, `--text-on-pale-ground` text, `--selection-ground` `#2e7d32`, `--listbox-ground` bg, `--listbox-alternative-ground` neutral-200, `--listbox-excluded-ground` neutral-400, `--listbox-excluded-text` text, severity critical `#7a1616`, high `#d03b3b`, medium `#eba524`, low accent-300. In High contrast: the same names take danger-text, scrim, on-accent (black), on-accent (black), status-success, surface, neutral-200, neutral-300, text, and status-error, rust, status-interrupted and accent for the four severities. The washes derive from `--color-text` and `--color-accent`, so they follow each mode. One contrast failure turned up: `.savings-bar` and `.async-progress` draw on the divider, which is a bright gray in High contrast, so the accent marks reached 1.8:1; both take `--color-neutral-200` there. The contrast tests cover both modes (text, series, status, boundaries, savings bars); `mode-screens-a11y.spec.ts` runs axe, color contrast included, on the session list, turns, turn inspector, tool audit, system prompt inspector (its alert state: the fixture holds no captured prompt), Dashboard and settings dialog in all four Playwright projects. The `paper` and `contrast` projects also run `computed-styles.spec.ts` (ten new snapshot entries) and `overview-a11y.spec.ts`; the `contrast` project leaves the setting on Auto and emulates `prefers-contrast: more`. The light and dark snapshot entries changed only in the header, where the select replaces the segmented control; no other element changed.
6. **Type.**
   *Test:* `a11y.test.tsx` asserts no computed font-size under 11px, and that `.stat-tile-value` and `td.num` have `tabular-nums`.
   *Change:* swap the `@fontsource` imports in `fonts.ts` for Plex Sans and Mono, set `--font-body` to sans, and use mono only for `.mono`, code and payload.
   *Decision (owner, 2026-12-11):* the standalone app moves to IBM Plex Sans (UI text and figures) and IBM Plex Mono (identifiers, code, payloads). This replaces the 2026-12-10 decision to keep Commit Mono until this step. Bundled: Plex Sans 400, 500 and 600, Plex Mono 400, Latin only; Source Serif 4 stays for prose. The `a11y.test.tsx` test reads the stylesheets, because jsdom does not resolve their font sizes. Kickers, axis text and the turns-table header went from 10px to 11px.
7. **Components.**
   *Test:* each component's existing `*.test.tsx` plus a class-contract test per component (renders the classes in `bundle.css`).
   *Change:* port `bundle.css` from this system into `theme.css`'s component section, and remove `Blueprint` from in-app cards.
8. **Cost colors.**
   *Test:* waterfall and delta tests assert that the sign is present in the text and that the color comes from `color-cost-up` or `color-cost-down`.
   *Change:* replace `--color-diverging-*` and `--view-text-rise/fall`.
9. **Density.**
   *Test:* with `data-density="comfortable"`, rows compute to 36px, body text to 15px and controls to 32px, and Dense is unchanged by default.
   *Change:* add a Density setting to Config. The CSS swaps three size tokens and one type style under `[data-density]`.
   *Done:* `packages/web/e2e/specs/density-setting.spec.ts` measures rows (36px), body text (15px), the select (32px) and buttons and segmented controls (at least 32px) with `data-density="comfortable"`, and that Dense, with the attribute or without it, computes the same values (body 12px, controls 28px). The unit tests are `lib/density.test.ts` (read, write, apply, init and the pre-paint script in `index.html`, which is the same inline script as the color mode's), `lib/use-density.test.tsx` and `components/DensitySwitch.test.tsx` (radio group named Density, keyboard). `lib/density.ts` mirrors `lib/color-mode.ts`: key `aca.density`, an unknown, missing or throwing value is Dense. The setting is a two-option segmented control inside a "Display" disclosure panel opened by a header button (`components/DisplayMenu.tsx`: Escape and an outside press close it, focus returns to the button, `aria-expanded` and `aria-controls` are set), because the app has no Config view (the "Config" header item is the warnings status) and the header has no room for a second segmented control (`e2e/specs/header-fit.spec.ts` asserts every header control is fully visible at 1440px and 360px in both densities; the color-theme control stays in the header for now and `.nav .seg` no longer shrinks, so the server status text gives way first; the Source select keeps `min-width: 14ch` and the status text 6ch, and in Comfortable the header wraps onto a second row at 1440px rather than crush either, while Dense stays on one row); it is offered only where `colorMode` is, so the VS Code webview and the MCP Apps views never show it or set the attribute. In `theme.css`, `html[data-density="comfortable"]` swaps `--size-row` and `--size-control` to their `-comfortable` tokens (28px to 36px and 28px to 32px; `tokens.json` has two comfortable size tokens, not three) and the body type style to 15px/22px through `--density-body-size` and `--density-body-line`. Dense sets nothing: the ledger's 12px/1.55 body is the fallback, because the standalone app's body is 12px today, not the 13px of the `body` token. Comfortable also gives table cells and buttons and segmented controls their minimum. Only the computed-style snapshot changed, and only by the new header control: every screen in both modes gains the Display menu's two elements (a wrapper and its button) (the five screens are dashboard-overview, session-turns, turn-inspector, tool-audit and settings); no existing element's value changed.
10. **New component specs** (charts, session list, scrubber, dialogs, drawers, empty and loading states).
   *Test:* per component, a role-only CSS lint, the a11y checks in its README (dialog focus trap, scrubber arrow keys, `aria-busy` on loading), and the contrast pairs.
   *Change:* port the classes from `bundle.css` view by view.
11. **Rename and icon.** "Industry" appears in public docs, so the rename is a documented change, not a silent one.
   *Test:* done. `scripts/ledger-rename.test.mjs` fails if `Industry` appears in `README.md`, `docs/vision.md`, `docs/architecture.md`, `docs/architecture-reference.md`, `docs/UserGuide.md` or `docs/vscode-extension-guide.md`, except on a line with "former Industry". It failed before the change with four hits (three in `docs/architecture-reference.md`, one in `docs/vision.md`) and passes now. `scripts/extension-icon.test.mjs` asserts that every painting fill in `icon.svg` is `#4b607c`; it is an assertion, not a snapshot.
   *Change:* done. In `docs/architecture-reference.md` the `theme.css` layers row and the `theme/` row, and the e2e note that names the `:root` set, say "Ledger"; the `components/ui/*` row gains the sentence "Ledger v2 replaces the former Industry look." In `docs/vision.md` the fallback-tokens line says "Ledger". A new CHANGELOG entry under `[Unreleased]` → Changed records the rename. `CHANGELOG.md`, `docs/implementation-plan.md` and `implementation-plan-gantt.md` keep their history as written. `icon.svg`'s fill changed from `#5980a6` to `#4b607c`, and `icon.png` was re-rendered with `rsvg-convert -w 256 -h 256 icon.svg -o icon.png` (the command in the SVG's comment).
12. **Clean-up.** Remove the alias block from step 3 once a grep for old names returns zero.

## Task ratings

Each migration step has a complexity rating and the model that suits it, by the rule in `architecture-plan.md` ("Task breakdown: complexity and model"). Where a step has a small pure part with an exact specification, that part is listed for the local model setup8. The ratings are a first assessment, refined when phase 5 starts.

| Step | Content | Complexity | Model | Done |
| --- | --- | --- | --- | --- |
| 1a | Emitter from `tokens.json` to `tokens.css` as a pure function | low | setup8 | [x] |
| 1b | `tokens.json` in `ui-kit`, `tokens.test.ts`, the build step | medium | Sonnet | [x] |
| 2 | Contrast and color-meaning tests read from `tokens.json`, ported from `tools/contrast.py`, four themes | medium | Sonnet | [x] |
| 3 | Role aliases with a computed-style snapshot of the five key screens | medium | Sonnet | [x] |
| 4 | Replace literals; add stylelint and its two rules | medium | Sonnet | [ ] |
| 5 | Rewrite the VS Code and MCP host adapters to map roles; adapter-completeness test | high | Opus | [ ] |
| 5a | Paper and High contrast themes in the standalone app's theme setting (done; the owner approved the visible change on 2026-12-11) | medium | Sonnet | [x] |
| 6 | Type: IBM Plex Sans and Mono, minimum size, tabular figures (done; the owner approved the visible change on 2026-12-11) | medium | Sonnet | [x] |
| 7 | Port the component styles from `bundle.css`, one component group per pull request | medium | Sonnet | [ ] |
| 8 | Cost colors on the waterfall and deltas | low | Haiku | [ ] |
| 9 | Density setting (done; the owner approved the visible change on 2026-12-11) | medium | Sonnet | [x] |
| 10 | New component specifications, view by view | medium | Sonnet | [ ] |
| 11 | Rename Industry to Ledger in the documents; icon fill | low | Haiku | [x] |
| 12 | Remove the alias block | low | Haiku | [ ] |
| 13 | Tag-to-category mapping as a pure function, from a given table (the mapping module `lib/prompt-categories.ts` and the inspector's switch to its colors are done; the owner approved the visible change on 2026-12-11) | low | setup8 | [x] |
| 14 | Part sizes: estimates, totals and shares over the prompt tree | low | setup8 | [x] |
| 15 | `PromptPart` and `CompositionBar` (done; the owner approved the visible change on 2026-12-11) | medium | Sonnet | [x] |
| 16 | Per-round usage in the turn inspector. The same work as phase 6 step 3 (server payload done in phase 6 step 3; the `.round-usage` display beside the round switch is done; decided by the owner on 2026-12-10: token counts and AI Credits per round where the log records them, "per-round usage unknown" otherwise, no priced cost per round) | high | Opus | [x] |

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
   *Test:* `system-prompt-menu.test.ts` asserts every known tag maps to one of the ten categories, an unknown tag maps to `other`, and a subpart returns its top-level ancestor's category.
   *Change:* replace `CATEGORICAL_PALETTE` cycling and `tintForDepth` in `lib/system-prompt-menu.ts` with the mapping and the `color-prompt-*` tokens. Remove `assignTextColors`: text is no longer tinted.
   *Done (inspector colors):* `lib/system-prompt-menu.ts` has one `assignColors(root, malformed)` for every node at every depth: a tagged top-level part gets `var(--color-prompt-<category>, <fallback>)` from `categoryOfTag`, an untagged top-level part follows `categoryOfUntagged` (first child preamble, last trailing, a malformed prompt unparsed, one in the middle `other`), and every subpart takes its top-level ancestor's color with no tint by depth. `CATEGORICAL_PALETTE`, `NEUTRAL_COLOR`, `tintForDepth`, `assignTextColors` and `assignIcicleColors` are gone, and the text segments carry no color, so the Pretty and Raw panes are untinted; the menu swatches and the icicle show the color. The fallback is the light-mode token value (`PROMPT_CATEGORIES[].fallback`, tested equal to `tokens.css`), because the extension webview and the MCP Apps views never match `html[data-color-mode]` and would otherwise paint nothing; there the colors are the light palette in every VS Code theme. The icicle picks black or white label text from the token values the page declares (`lib/prompt-color-vars.ts`), so the label follows the color mode. Steps 15 (PromptPart, CompositionBar) and the Ledger inspector layout are still open. The owner approved the visible change from before and after screenshots on 2026-12-11.
   *Done (mapping):* `packages/web/src/lib/prompt-categories.ts` holds the ten categories and the tag table: the mockup's tags plus the owner's `skills`, `memory` and `agents` categories (tags `skills`, `skill`; `memoryInstructions`, `memoryGuidelines`, `memoryScopes`; `agents`, `agent`). Matching is exact and case-sensitive, and a subpart takes its top-level ancestor's category. The owner placed seven more tags on 2026-12-10: `notebookInstructions`, `parallelizationStrategy` and `semantic_search_requirements` in Tools; `fileLinkification` and `communicationExamples` in Response style; `operationalSafety` in Identity and policy; `attachment` in Workspace context. Three more on 2026-12-11: `custom_instructions` in Your additions, `editFileInstructions` in Tools and `reminderInstructions` in How to work. Tags the table does not list fall into Other. Nothing remains undecided from the repository's sample prompt except generic subpart tags (`file`, `name`, `description`, `instruction`), which inherit their top-level ancestor's category.
14. **Part sizes.**
   *Test:* for a fixture prompt, each part's estimate plus its children's equals the parent's total, top-level totals equal the prompt's, and shares sum to 100.0%.
   *Change:* derive estimated tokens from text length per node (labeled as an estimate), with total and own for parents.
   *Done (sizes module):* `packages/web/src/lib/system-prompt-part-sizes.ts` computes the estimates from character offsets with an injected estimator (default: 4 characters per token, rounded up, per part's own text). Totals are sums, and shares are tenths of a percent apportioned by largest remainder, so the top level sums to exactly 100.0. Nothing shows the figures yet; step 15 does.
15. **PromptPart and CompositionBar.**
   *Test:* `SystemPromptInspector.test.tsx` covers Readable showing the tag label and no tag in the body, Raw showing both tags, the "continued" label, collapse hiding subparts, the category filter, and the breadcrumb for a level-three part.
   *Change:* build both components from `bundle.css`, with one segment and chip per category (ten, from `color-prompt-identity` to `color-prompt-other`). Keep Icicle as a third format for full depth.
   *Done (components):* `components/PromptPart.tsx` and `components/CompositionBar.tsx` render view models from `lib/prompt-parts.ts` (blocks in document order, each with its exact text and opening and closing tags, size text, breadcrumb, visibility by format, collapse and category filter) and `lib/prompt-composition.ts` (category totals and shares from the step 14 module). The inspector's formats are Readable, Raw and Icicle: Pretty is renamed Readable in UI text, tests and docs, and no longer re-indents tags, since Readable shows the tag as the heading label and the instructions as paragraphs; `lib/system-prompt-pretty.ts` and `lib/system-prompt-text.ts` are gone. The bar and chips cover the categories the prompt has, at most ten (the mockup and README agree; a category with no part has no segment to size). A segment or chip names its category and share as text and in its accessible name, the filter controls are `aria-pressed` toggle buttons, and a segment's label color comes from `readableTextOn` as in the icicle. A size that cannot be computed reads "unknown", and then the bar shows no segments. The class names `.composition-*` replace the mockup's `.filter-chip*`, which `theme.css` already uses for the audit filters; the rules are in `theme.css`, on the old color names and literal sizes because `theme-roles.test.ts` keeps stylesheets off the roles only `tokens.css` defines. Selecting a nav entry that the filter or a collapsed parent hides clears the filter or expands the parent first. Parts below depth three keep their tags in the level-three part's text. Owner screenshot approval of the visible change is pending.
16. **Per-round usage in the turn inspector.**
   *Test:* the turn inspector builders (`turn-inspector-builder.test.ts`, `agent-host-turn-inspector-builder.test.ts`) return usage per round, and the rounds sum to the turn's figures.
   *Change:* add usage to each round in the server payload and show it as `.round-usage` beside the round switch. Where a source has no per-round usage, show "per-round usage unknown", not zeros.
   *Display done (2026-12-11):* the web turn inspector shows the selected round's figures as `.round-usage` below the round switch (`lib/round-usage-view.ts`), in a labeled live group so a round change is announced. A figure the log keeps only per turn reads "unknown (reason)"; a round without usage reads "per-round usage unknown". The calls outside the rounds (`usageOutsideRounds`) are not shown. The MCP Apps views show no rounds.
   *Decided by the owner on 2026-12-10:* the inspector shows token counts per round and AI Credits per round where the log records them (Copilot Agent Host sessions), "per-round usage unknown" where a source has none, and no priced cost per round.

## Still open

- The category names and which tags belong to each are a first proposal, and need a pass against real captured prompts from each source.
- No user testing yet: the design is reasoned and contrast-tested, not observed in use.
- Chart specifics (axis density, label rules), and whether the MCP card frame keeps the blueprint corners in every host.
