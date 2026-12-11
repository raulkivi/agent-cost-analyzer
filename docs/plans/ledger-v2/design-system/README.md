# Ledger

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

One design system for every surface of **Agent Cost Analyzer**: the standalone app, the **AI Credits Analyzer** VS Code extension, and the MCP App views that render inside Claude and VS Code chat.

> **Status: recommendation (v2), direction confirmed with the maintainer** (evolve Ledger, IBM Plex, all three surfaces, dense with a toggle, Light + Dark with Auto, cost unit follows the source, plain and factual tone, step-by-step migration). This system proposes how to replace the three looks the repository ships today: *Industry* (Barlow and blueprint corners in the webview and MCP views), *Ledger* (all-monospace in the standalone app), and the host overrides layered on both. The section **Why a new system, and how to migrate** has the audit, the decisions and a test-first migration plan. Colors, series and status values are kept from the code. The roles, type, cost colors and component rules are new.

The product reads the logs your coding agents already write and shows where tokens and money went. The UI is a ledger: dense tables of figures, a few charts, and short explanations. The design system exists so that a reader trusts those figures and can find the one that matters.

## Who it's for

Software engineers, software developers and AI researchers who read logs for a living. They are fluent in tokens, models and diffs and want the exact figure, not a summary of it. They scan columns, compare turns and copy identifiers into terminals. So the default is **dense**: more rows on screen beats more air. Explanations exist for the moments the numbers surprise them, such as a cache miss or a price change, and are kept short.

## Principles

1. **Figures first.** A number is the content. Set it in tabular figures, right-aligned, with its unit beside it, at the same size as the text around it. Chrome, decoration and color step back.
2. **Never draw a number you don't have.** An unknown cost is a dashed gap in `color-cost-unknown` with the word "unknown". It is never a zero-height bar, a 0 in a cell, or a blank.
3. **The host owns the frame; the brand owns the data.** In VS Code and in a chat host, grounds, text, fonts and focus come from the host. Ledger keeps the accent, the cost colors and the series palette. The standalone app is the one place where Ledger draws the frame too.
4. **Square and hairline.** Panels are separated by grounds and 1px `color-border` rules, not by shadows or rounded cards. Only floating layers (tooltip, menu, dialog) lift, with `shadow-overlay`.
5. **Color is never alone.** Every status has an icon or pattern. Every change has a written sign (+ or −). Every series has a legend entry and, in High Contrast, a dash pattern.

## Content fundamentals

The repository's own writing is the model: plain, exact and calm, with no marketing. Rules for UI copy:

- **Name the unit every time.** Write "120.15 AI Credits" or "$1.20", never a bare "120.15". In a table, put the unit in the column header ("AI Credits", "Input tok.") and keep it out of the cells.
- **The unit follows the source.** Show GitHub Copilot sessions in AI Credits and Claude Code and pi sessions in USD. A view that mixes sources uses the unit of most of its cost, and the AI Credits / USD switch converts everything (1 AI Credit = $0.01) and is remembered. Converted figures say so once, in the footnote ("USD at 1 AI Credit = $0.01"), and a tooltip gives the other unit.
- **Write the sign.** Use "+12.4%" and "−8.1%" (a real minus, U+2212). Color (`color-cost-up-text`, `color-cost-down-text`) repeats the sign. It never replaces it.
- **Say what is missing.** Use "21 of 23 turns known", "unknown", or "No request/response data captured for this session". Don't write "N/A", "—" for a cost, or "0".
- **Explanations are plain and factual.** Learn mode and the Explanation panel use short sentences that carry the actual numbers: "This turn sent 7,045 new input tokens, wrote 6,473 to cache and reused 53,423 from cache." Name the mechanism (prompt caching, compaction, a model switch) in the reader's own terms, use no analogies and no encouragement, and write one idea per sentence. If a number is surprising, say why in the next sentence.
- **Sentence case** for titles, buttons and tabs ("Cost over time", "Inspect request/response"). Uppercase only through the `overline` style, which also sets the letter-spacing.
- **Product and model names exactly as their owners write them** (GitHub Copilot Chat, Claude Code, `claude-sonnet-5`). Identifiers go in the `code` style.
- **No emoji** in UI or data. Attachments are outline tags labeled `path · size`, or size alone.
- **Numbers:** a thousands separator (53,423), AI Credits to 2 decimals, percentages to 1 decimal, and compact forms only in narrow MCP tiles (489 k). Use ISO dates in tables and filters (2026-10-30), short dates on chart axes (Oct 7) and full dates in tooltips (Oct 7, 2026).
- **Turns are 1-indexed for people.** Rounds keep the 0-index of the capture format.

## Visual foundations

### Color

Tokens are **roles**, not palette steps. Components name a role (`color-accent-tint`), never a ramp step (`accent-100`), so a theme or host can change the value without changing what it means. The ramp steps the code uses today are covered in the migration section.

The table shows Light and Dark. Paper and High contrast values are in the Colors view.

| Role | Light | Dark | Use |
|---|---|---|---|
| `color-bg` | parchment `#ebe7e4` | canvas `#161d27` | page ground |
| `color-surface` | `#f4f2f0` | `#212730` | panels, tiles, table headers |
| `color-surface-sunken` | `#e2ddd9` | `#10161e` | inputs, list boxes, payload wells |
| `color-text` / `color-text-muted` | `#252f3d` / `#5c5752` | `#ebe7e4` / `#9fa4ab` | text: 4.5:1 on all three grounds |
| `color-border` / `color-border-strong` | hairline / control edge | | strong = 3:1, for anything clickable |
| `color-accent` · `-text` · `-fill` · `-tint` | slate blue | | marks · links · primary ground · selection |
| `color-rust` · `-text` · `-tint` | rust | | second brand color, and "spend went up" |

Usage rules:

- **One accent.** Slate blue (`color-accent`) marks the product: the selected row's left rule, chart columns in single-series charts, the focus ring and the primary button. Rust (`color-rust`) is the only other brand hue, and it means *increase*.
- **Cost direction is rust versus blue,** not red versus green: `color-cost-up` / `color-cost-down`, with `-text` variants for written deltas. The two also differ in lightness (blue is clearly darker in light, lighter in dark), so the pair holds for colour-blind readers and in grayscale. Rust has no other meaning in data.
- **Status is for tool calls only:** `color-status-success` (teal), `-error` (crimson), `-interrupted` (amber), `-denied` (violet) and `-unknown` (gray). They are mark colors. For error text, use `color-danger-text`, on `color-danger-tint` in a banner.
- **One meaning per color.** Status, cost direction and the accent never share a value in any theme, and the contrast test fails if they do. Slate blue means ours or selected, teal and crimson mean a tool call's outcome, and rust and blue mean a change in spend.
- **Series 1–8** are identity colors for vendors, projects and models, in a fixed order. A series keeps its slot when filters change, and from the 9th series on, entries fold into "Other" in `color-cost-unknown`. Series colors fill marks. Text never takes a series color. A chart that shows cost direction or status doesn't also use series colors.
- **No `color-mix()` and no literal hex in component CSS.** Each tint is its own token, and the contrast test checks it (see the migration section).

### Type

Two families from one superfamily. **IBM Plex Sans** is for the UI and for figures, and **IBM Plex Mono** is for identifiers and payloads. Both are bundled locally through `@fontsource` (Latin, weights 400/500/600), so no network call is made. In VS Code, the families map to `--vscode-font-family` and `--vscode-editor-font-family`. In MCP hosts, they map to the host's `--font-sans` and `--font-mono`. Until step 6 of the migration, the token file's `font-mono` is the standalone app's Commit Mono, as the owner decided on 2026-12-10, and the app keeps Commit Mono for all UI text.

| Style | Size / line | Weight | For |
|---|---|---|---|
| `display` | 28 / 34 | 600 | one page or session title |
| `title` | 20 / 26 | 600 | section, chart and dialog titles |
| `heading` | 15 / 20 | 600 | card titles, row titles |
| `overline` | 11 / 16 | 600, +0.08em, uppercase | kickers, column headers |
| `prose` | 15 / 24 | 400 | explanations, Learn narration (max `size-measure`) |
| `body` | 13 / 20 | 400 | default UI text and table cells |
| `label` | 12 / 16 | 500 | field labels, chips, segments |
| `caption` | 11 / 16 | 400 | notes, footnotes, axis labels |
| `figure-xl` | 24 / 28 | 500, tabular | KPI values |
| `figure` | 13 / 20 | 400, tabular | numbers in tables |
| `code` / `payload` | 12 / 18 | 400 mono | model and tool names, paths, JSON |

Rules: every number takes `font-variant-numeric: tabular-nums`. Mono is for things a person could paste into a terminal or a config file, never for labels or prose. Nothing is smaller than 11px.

### Space, size and shape

- **Spacing** is `space-N = 2N px`, which matches the names the code already uses: `space-1` 2px up to `space-16` 32px. Dense views use `space-2`/`space-4` cell padding (4×8). Panels use `space-6` (12px) padding and gaps.
- **Sizes:** controls and rows are `size-control` / `size-row` (28px), and every target is at least `size-target-min` (24px). Icons are `size-icon` (16px) and status dots `size-dot` (8px). Bars are `size-bar` (12px) thick, and columns at most 20px wide.
- **Radius:** `radius-none` for frames, panels, tables, buttons and inputs, `radius-sm` and `radius-md` (both 0 since the owner's decision of 2026-12-10: the app stays square) for tags, chips, swatches and a bar's data end, and `radius-full` for dots.
- **Elevation:** `shadow-overlay` on overlays only. Everything else is flat.

### Layout and density

- **Two densities, one setting.** *Dense* is the default: `size-row` (28px), `size-control` (28px) and `body` (13/20). *Comfortable* switches to `size-row-comfortable` (36px), `size-control-comfortable` (32px) and `body-comfortable` (15/22), with figures at the same size as text, and roomier tiles, tags, bars and list rows (see the Density component). Spacing tokens don't change, and the setting is per user (Settings → Density, or `data-density="comfortable"` on `<html>`). In VS Code, Dense follows the editor's font size.
- **Themes:** the standalone app offers Light, Dark, Paper and High contrast (see the Themes component). Auto follows the OS for Light or Dark and switches to High contrast when the OS asks for more contrast. Paper is neutral white for projectors, screenshots and print. VS Code and chat views always follow their host's theme, including High Contrast, through their adapters.

- The standalone app uses three columns: filters or session list (240px), the main ledger, and an explanation panel (360px). Below 1000px the side columns narrow, and below 720px the explanation moves under the table.
- VS Code panels and MCP views are a single column and must work from 320px up. KPI tiles wrap with `repeat(auto-fit, minmax(150px, 1fr))`.
- **Payload blocks are height-capped** and scroll internally: args/result 140px, added messages 260px, response 320px, reasoning 200px.
- **Narrow hosts scroll, they don't shrink.** Tables sit in `.table-wrap` and charts in `.chart-scroll`: below their natural width they scroll sideways, the table's first column stays put, and no text drops under 11px. Units never wrap away from their figure.
- Selection is shown by `color-accent-tint` plus a 2px `color-accent` left rule on rows, and by a tinted band on chart columns.

### Data visualization

- Prefer horizontal bars for ranked lists and columns for time. Lines are for trends of 8 or more points. There are no pie charts.
- Gridlines are `color-border`, the baseline is `color-border-strong`, and axis text is `caption` in `color-text-muted`.
- A 2px `color-bg` gap separates stacked segments.
- Unknown periods are dashed `color-cost-unknown` outlines labeled "unknown".
- Every chart has a "View as table" toggle that shows the same figures.

### Inspectors

The turn inspector and the system prompt inspector show the text that was sent to the model. They follow four extra rules:

- **Color by category, not by section.** System prompt parts map to ten `color-prompt-*` categories (identity, work, tools, style, yours, skills, memory, agents, workspace, other). A category color never repeats, and subparts inherit their parent's.
- **Color in the margin, never behind text.** A rail marks the category. Prompt text sits on `color-surface` in `color-text`.
- **Readable by default, Raw on request.** Readable uses the `reading` style and shows the tag as a label. Raw shows the exact bytes with tags in place.
- **Size is always visible.** Every part shows estimated tokens and share, a parent shows total and own, and the turn inspector shows a usage line per round (uncached in, cache read, cache write, output, cost).

## Surfaces and adapters

Components read only Ledger role tokens. One small adapter stylesheet per host re-points the roles, so a new host means one new adapter and no component changes.

| Role | Standalone | VS Code webview | MCP App host |
|---|---|---|---|
| `color-bg` | Ledger value | `--vscode-editor-background` | `transparent` (host ground) |
| `color-text` | Ledger | `--vscode-editor-foreground` | `--color-text-primary` |
| `color-text-muted` | Ledger | `--vscode-descriptionForeground` | `--color-text-secondary` |
| `color-surface` | Ledger | `--vscode-input-background` | `--color-background-secondary` |
| `color-border` | Ledger | `--vscode-panel-border` | `--color-border-primary` |
| `color-focus` | `color-accent` | `--vscode-focusBorder` | `--color-ring-primary` |
| fonts | Plex Sans / Mono | editor UI / editor font | host sans / mono |
| accent, rust, cost, series | **Ledger, always** | Ledger | Ledger |

Each adapter keeps the Ledger value as its fallback, and the contrast test runs every adapter against the hosts' recorded theme snapshots (light, dark, high-contrast dark and high-contrast light).

## Iconography

- **The product glyph** is three rising bars on a baseline, drawn on a 24-unit grid with a 1.5-unit round stroke (see *Logos*). The extension icon is that glyph in white on a 5-unit-radius square in `color-accent-fill` (`#4b607c`, `product-icon-ledger.svg`), replacing the Industry slate `#5980a6`.
- Draw UI icons the same way: 24-unit grid, 1.5 stroke, round caps and joins, `currentColor`, shown at `size-icon`. In VS Code, use the editor's own icons where one exists.
- Status icons pair with status colors: success ✓ (check path), error ✕, interrupted ‖, denied ⊘ and unknown ?. Draw them as SVG paths, not text glyphs.
- No emoji, and no illustration in the product UI.

## Components

Static previews of the recommended classes follow, styled by `components/bundle.css`, which is written against the role tokens and is a drop-in successor to `theme.css`'s component section. Each component's README lists the React component in `packages/web/src/components` that it maps to.

- **Actions and inputs:** Button · SegmentedControl · FormControls · ListBox · InteractionStates
- **Display and data:** Tag · StatTile · DataTable · PayloadView · AllowanceMeter · Density · Themes
- **Charts:** BarChart · CostOverTime · CostWaterfall · ChartTooltip
- **Navigation:** AppHeader · Tabs · SessionList · TimelineScrubber
- **Inspectors:** CompositionBar · PromptPart
- **Overlays:** Dialog · Drawer
- **Feedback and states:** Banner · EmptyState · LoadingState

The blueprint corner marks are **retired** from components. They are kept only as the outer frame of an MCP App card, where they mark the view as ours inside someone else's chat.
