# Ledger v2: route grammar

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Phase 2 task 2.0 of [architecture-plan.md](architecture-plan.md). It fixes which view state is in the URL, its string form, its defaults and fallbacks, and the exact spec task 2.1 implements. Facts about today's code are from commit `67d2c558` (9 December 2026), with file:line references.

## 1. Scope and principles

- The hash is the source of truth for what is on screen: mode, log provider, session or scenario, view, turn, inspector, dashboard tab and the dashboard's filters.
- The route module is pure: no `window`, no `location`, no storage, no React, no imports from other packages.
- `parseRoute` is total: any string gives a valid route, and it never throws.
- `formatRoute` gives one canonical string per route.
- A bad part of a URL is dropped, and the valid part before it is kept.
- Hosts restrict routes through `normalizeForHost`, a pure function of the route and the host's capabilities.
- Stored view state only restores the last route on start (§7).

Deliberately not in the URL:

| Kind of state | Examples | Why |
| --- | --- | --- |
| Loaded data and load status | session list, open session's data, attempts, errors | The URL names what to show; the data is fetched for it |
| Stored preferences | turns table columns, Learn simulation model, extra vendor models, color mode, last MCP client | They apply to every view; a second copy in the URL would be a second source of truth |
| Transient UI | open dialogs, popovers, drawers, search text, hover, focus, in-progress forms | Reload or Back should not reopen them, and typing must not write history |
| Width-dependent layout | wide, medium, narrow | Derived from the panel width |
| Per-session tool audit filters | outcome chips, category, program, agent | Reset per session today; not named by the plan; addable later because `parseRoute` ignores unknown parameters |
| Values derived from report data | Savings detail key, Project tab compared months | Keys change with the data and the range, so a stale link would show nothing |

## 2. The route type

This is the type task 2.1 implements in `packages/web/src/routes/route.ts`.

```ts
export type LearnPane = "explanation" | "vendors";
export type AnalyzePane = "explanation" | "system-prompt" | "tools";
export type SessionView = "turns" | "audit";
export type Inspector = "none" | "turn" | "prompt";
export type ReplayChannel = "session-channel" | "copilot" | "api";
export type DayRange = "7" | "30" | "90" | "all";
export type CostBasis = "preferred" | "billed" | "reported" | "priced";
export type CostPeriod = "this-month" | "last-month" | "last-90-days" | "this-year";
export type CostUnit = "AI_CREDITS" | "USD";
export type Pricing = "as-of-use" | "today";
export type CostBucket = "day" | "week" | "month";
export type ChartScale = "shared" | "own";
export type CompareGroup = "auto" | "project" | "repository";
export type CompareVersus = "previous" | "last-year";
export type SavingsDays = 7 | 30 | 90;
export type DashboardTabId = "overview" | "cost-over-time" | "compare" | "project" | "billing" | "savings";
export type SelectionField =
  | "project" | "repository" | "vendor" | "channel" | "costBasis"
  | "provider" | "date" | "hour" | "session"
  | "model" | "trigger" | "usage"
  | "tool" | "toolKind" | "program" | "outcome" | "failureCategory"
  | "findingKind" | "severity" | "findingCategory";
// Each present field has 1 to 100 distinct values, in the order chosen.
export type Selections = Readonly<Partial<Record<SelectionField, readonly string[]>>>;

export interface CostFilters { period: CostPeriod; unit: CostUnit; pricing: Pricing }
export interface SavingsFilters { days: SavingsDays; only?: string; pricing: Pricing; simulated: boolean }
export interface ReplayOptions { model?: string; channel: ReplayChannel; compare: boolean }

export type DashboardTab =
  | { id: "overview" }
  | { id: "cost-over-time"; cost: CostFilters; bucket: CostBucket; scale: ChartScale }
  | { id: "compare"; cost: CostFilters; group: CompareGroup; versus: CompareVersus }
  | { id: "project"; cost: CostFilters }
  | { id: "billing"; project?: string; month?: string }
  | { id: "savings"; savings: SavingsFilters };

export type Route =
  | { kind: "learn" }
  | { kind: "scenario"; scenarioId: string; turn: number; pane: LearnPane }
  | { kind: "analyze"; provider: string; view: SessionView }
  | {
      kind: "session";
      provider: string;
      sessionId: string;
      view: SessionView;
      turn: number;
      inspector: Inspector;
      pane: AnalyzePane;
      replay: ReplayOptions;
    }
  | { kind: "rollup"; provider: string; range: DayRange }
  | { kind: "dashboard"; range: DayRange; basis: CostBasis; selections: Selections; tab: DashboardTab }
  | { kind: "savings"; savings: SavingsFilters }
  | { kind: "projects" };
```

| Kind | Today's state it stands for |
| --- | --- |
| `learn` | Learn mode, no scenario open (the app's start state) |
| `scenario` | Learn mode with a scenario open |
| `analyze` | Analyze mode, Turns or Tool audit view, no session open |
| `session` | Analyze mode with a session open, in Turns or Tool audit, with an optional inspector over it |
| `rollup` | Analyze, All sessions view |
| `dashboard` | Analyze, Dashboard view and one of its tabs |
| `savings` | Analyze, Savings as its own view (the extension) |
| `projects` | The Projects editor that replaces the dashboard (standalone) |

Field rules:

- `turn` is the 0-based position in the session's `turns` array, from 0 to 99,999.
- `provider` matches `^[a-z0-9][a-z0-9-]{0,63}$`; the default is `"vscode"`.
- `scenarioId`, `sessionId`, `replay.model` and each selection value are opaque strings of 1 to 512 UTF-16 code units.
- `only` (the Savings provider filter) and `project` (the billing project) match `^[a-z0-9][a-z0-9-]{0,63}$`.
- `month` matches `^[0-9]{4}-(0[1-9]|1[0-2])$`.
- Optional fields are absent when unset; they are never present with the value `undefined`.
- `compare` group `"auto"` means today's derived default: `"repository"` when no project and at least one repository is selected, else `"project"` (`CompareTab.tsx:110`).
- `billing.project` absent means today's default: the single selected project, else the first project (`BillingTab.tsx:62`).
- `billing.month` absent means today's default: the last ended month (`BillingTab.tsx:63`).

## 3. The string form

### 3.1 Path (EBNF, canonical form)

```ebnf
route-hash   = "#/" , path , [ "?" , query ] ;
path         = learn-path | analyze-path ;
learn-path   = "learn" , [ "/scenario/" , id , [ "/turn/" , turn ] ] ;
analyze-path = "analyze" , [ "/" , analyze-sub ] ;
analyze-sub  = "audit"
             | "session/" , id , [ "/audit" ] , [ "/turn/" , turn ] , [ "/inspect" | "/prompt" ]
             | "rollup"
             | "dashboard" , [ "/" , tab ]
             | "savings"
             | "projects" ;
tab          = "cost-over-time" | "compare" | "project" | "billing" | "savings" ;
turn         = nonzero-digit , { digit } ;       (* 1 to 99999; 0 is never written *)
id           = { unreserved | pct-encoded } ;    (* encodeURIComponent output, non-empty *)
query        = param , { "&" , param } ;
param        = name , "=" , value ;
```

| Example | Route |
| --- | --- |
| `#/learn` | `{ kind: "learn" }` |
| `#/learn/scenario/clear/turn/2?pane=vendors` | scenario `clear`, turn 2, Vendors pane |
| `#/analyze` | Analyze, Turns view, no session, provider `vscode` |
| `#/analyze/audit?provider=claude-code` | Analyze, Tool audit view, no session, Claude Code |
| `#/analyze/session/s1/turn/3` | session `s1` of `vscode`, Turns view, turn 3 |
| `#/analyze/session/s1/audit/turn/2/inspect` | Tool audit view, turn 2, turn inspector open |
| `#/analyze/session/s1/prompt?pane=system-prompt` | system prompt inspector open over turn 0 |
| `#/analyze/rollup?provider=pi-agent&range=all` | All sessions view, pi, all time |
| `#/analyze/dashboard/compare?range=7&f.project=portal,billing` | Dashboard, Compare tab, two projects selected |
| `#/analyze/savings?days=7` | Savings as its own view, 7-day window |
| `#/analyze/projects` | Projects editor |

Path rules:

- Segment keywords and enumeration values are lower case and case-sensitive.
- In a session path the order is fixed: id, then `audit`, then `turn/<n>`, then `inspect` or `prompt`.
- `overview` is accepted as a dashboard tab on input and never written.
- `turn/0` is accepted on input and never written.
- One trailing `/` is ignored.
- Hash routes are not normalized for `.` and `..`, so `..` is a valid id.

### 3.2 Query parameters

Path segments carry what is shown: mode, entity, view, turn, inspector, tab. Query parameters carry how it is shown and the provider scope. The provider is a parameter, not a path segment, so the path needs no reserved words and new providers (an open set) never clash with view names.

| # | Name | Route kinds and tabs | Values | Default (omitted) |
| --- | --- | --- | --- | --- |
| 1 | `provider` | `analyze`, `session`, `rollup` | provider id pattern | `vscode` |
| 2 | `pane` | `scenario`: `explanation`, `vendors`; `session`: `explanation`, `system-prompt`, `tools` | enumeration | `explanation` |
| 3 | `replay` | `session` | opaque string, 1 to 512 | absent (replay Off) |
| 4 | `channel` | `session` | `session-channel`, `copilot`, `api` | `session-channel` |
| 5 | `compare` | `session` | `1`, `0` | `0` |
| 6 | `range` | `rollup`, `dashboard` | `7`, `30`, `90`, `all` | `30` |
| 7 | `basis` | `dashboard` | `preferred`, `billed`, `reported`, `priced` | `preferred` |
| 8 | `period` | tabs `cost-over-time`, `compare`, `project` | `this-month`, `last-month`, `last-90-days`, `this-year` | `last-90-days` |
| 9 | `bucket` | tab `cost-over-time` | `day`, `week`, `month` | `week` |
| 10 | `scale` | tab `cost-over-time` | `shared`, `own` | `shared` |
| 11 | `unit` | tabs `cost-over-time`, `compare`, `project` | `AI_CREDITS`, `USD` | `AI_CREDITS` |
| 12 | `pricing` | tabs `cost-over-time`, `compare`, `project`, `savings`; kind `savings` | `as-of-use`, `today` | `as-of-use` |
| 13 | `group` | tab `compare` | `auto`, `project`, `repository` | `auto` |
| 14 | `versus` | tab `compare` | `previous`, `last-year` | `previous` |
| 15 | `project` | tab `billing` | project id pattern | absent |
| 16 | `month` | tab `billing` | `YYYY-MM` | absent |
| 17 | `days` | tab `savings`; kind `savings` | `7`, `30`, `90` | `30` |
| 18 | `only` | tab `savings`; kind `savings` | provider id pattern | absent (all providers) |
| 19 | `sim` | tab `savings`; kind `savings` | `1`, `0` | `0` |
| 20 to 39 | `f.<field>` | `dashboard` (every tab) | comma-separated encoded values | absent |

Encoding and canonical form:

- Opaque strings (ids, model, selection values) are written with `encodeURIComponent` and read with `decodeURIComponent`.
- Percent-encoding hex is upper case in the canonical form; lower case is accepted on input.
- `+` is a literal plus, never a space; `URLSearchParams` is not used.
- Parameter names are compared literally and are never decoded.
- A selection value list is split on a literal `,` before each value is decoded, so a value containing `,` is written as `%2C`.
- Numbers are plain decimal digits with no sign, no leading zero, no exponent and no fraction.
- Dates are `YYYY-MM` months only; date ranges are presets, never explicit dates.
- Parameters appear in the order of the `#` column, and `f.<field>` parameters in the `SelectionField` order of §2.
- Values within one `f.<field>` keep the order they were chosen in.
- A parameter whose value equals its default is omitted.
- `?` is written only when at least one parameter is written.
- The empty hash (`""`, `#` or `#/`) parses to `{ kind: "learn" }`, which formats as `#/learn`.

## 4. Defaults and fallbacks

### 4.1 Syntactic fallbacks (the pure module)

Bounds: a hash is at most 8,192 UTF-16 code units; an opaque string is 1 to 512 code units after decoding; a turn is 0 to 99,999; a selection field has at most 100 values.

| Bad input | `parseRoute` returns | Example and canonical result |
| --- | --- | --- |
| Hash longer than 8,192 code units | `{ kind: "learn" }`, checked before anything else | 100,000-character hash gives `#/learn` |
| Path not starting with `/` after the optional `#` | `{ kind: "learn" }` | `#analyze` gives `#/learn` |
| Unknown top-level segment, or wrong case | `{ kind: "learn" }` | `#/Analyze` gives `#/learn` |
| Unknown segment under `analyze` | the `analyze` route | `#/analyze/foo` gives `#/analyze` |
| Unknown or out-of-order segment after a valid prefix | the route parsed so far | `#/analyze/session/s1/turn/2/audit` gives `#/analyze/session/s1/turn/2` |
| Unknown dashboard tab | dashboard with tab `overview`, dashboard-level parameters kept | `#/analyze/dashboard/nope?range=7` gives `#/analyze/dashboard?range=7` |
| Missing or empty id | the parent route | `#/analyze/session/` gives `#/analyze` |
| Empty segment in the middle | the route parsed before it | `#/analyze/session//turn/1` gives `#/analyze` |
| Id longer than 512 after decoding | the parent route | 513 `a` characters give `#/analyze` |
| Bad percent-encoding in a path segment | the parent route | `#/analyze/session/%E0%A4%A` gives `#/analyze` |
| Turn not matching `0` or `[1-9][0-9]{0,4}` | turn 0; parsing stops there | `1e20`, `-1`, `1.5`, `007`, `100000`, `abc` all give turn 0 |
| Unknown query parameter | ignored | `?foo=1` |
| Parameter not used by the route kind or tab | ignored | `range` on a session route |
| Parameter without `=` | ignored | `?compare` |
| Duplicate parameter | the first occurrence wins | `?range=7&range=90` gives range `7` |
| Value outside its enumeration, or wrong case | that field's default | `?range=ALL` gives range `30` |
| Bad percent-encoding or empty value in an opaque parameter | parameter ignored | `?replay=%E0` gives no replay model |
| Malformed provider, `only`, `project` or `month` | default or absent | `?provider=Claude` gives `vscode` |
| Unknown provider that is well formed | kept: a semantic case | `?provider=foo` is kept |
| Unknown `f.<field>` | ignored | `?f.color=red` |
| Selection list with more than 100 items | the whole field ignored | 101 values give no field |
| Empty, undecodable, over-long or repeated selection value | that value dropped; an empty list drops the field | `f.model=b,,a,b` gives `["b","a"]` |

### 4.2 Semantic fallbacks (the shell, after data loads)

The shell replaces the URL (§7) whenever it corrects a route.

| Case | What the shell shows | URL after |
| --- | --- | --- |
| Product profile not loaded yet | Nothing changes: the shell does not normalize with the fallback features | unchanged until the profile settles |
| Tab or view the host does not offer | The `normalizeForHost` result (§6) | normalized route |
| `provider` differs from the server's active provider | Calls `setActiveLogProvider(provider)`, then loads, as "Open in Analyze" from Savings does today (`App.tsx:583-599`) | unchanged |
| `provider` not in `/api/log-providers` | The `analyze` route of the active provider and a notice "Unknown log source <id>" | `analyze` route, same `view` |
| `provider` listed but unavailable | The same as choosing it in the header today | unchanged |
| Session answers 404 | The `analyze` route of that provider and a notice that the session was not found, saying that Claude Code, pi and mitmproxy ids change when the log file changes | `analyze` route, same `view` |
| Session load fails otherwise | Today's error state with Retry (`App.tsx:875-889`) | unchanged |
| `turn` at or past the session's turn count | Turn 0, no inspector | corrected route |
| Scenario id not in the scenario list | The Learn list | `#/learn` |
| `pane=vendors` on a scenario that is not simulated | The Explanation pane | `pane` dropped |
| `replay` model not offered by the vendor profiles, or replay unavailable for the session's provider | Replay Off | `replay`, `channel`, `compare` dropped |
| Selection value not in the loaded dataset | That value dropped | corrected selections |
| `project` not in the projects file, or `month` not among the 12 offered months | Today's default project or month | parameter dropped |
| `only` not among the providers | All providers | `only` dropped |
| Formatted route longer than 8,192 | The route without `f.<field>` parameters is written; the selections stay in component state | route without selections |

## 5. Round-trip laws

These are property tests in task 2.1, with `fast-check` (already used in `packages/web/src/lib/layout.property.test.ts`).

| Law | Statement | Care needed |
| --- | --- | --- |
| L1 Round trip | `parseRoute(formatRoute(r))` deep-equals `r` (`toStrictEqual`) for every valid `r` with `formatRoute(r).length <= 8192` | Generators keep ids short; ids include `/`, `#`, `?`, `%`, `+`, `,`, `&`, `=`, space, `..` and non-ASCII |
| L2 Total | `parseRoute(s)` never throws for any string `s` | Includes lone surrogates, `%`, very long strings |
| L3 Canonical | `formatRoute(parseRoute(s))` starts with `#/` and `parseRoute(formatRoute(parseRoute(s)))` deep-equals `parseRoute(s)` | Default omission makes many inputs share one canonical string |
| L4 Idempotent format | `formatRoute(parseRoute(formatRoute(r))) === formatRoute(r)` | |
| L5 Normalize | `normalizeForHost(normalizeForHost(r, c), c)` deep-equals `normalizeForHost(r, c)`, and the result satisfies L1 | |
| L6 Defaults | A route whose fields all equal their defaults formats with no `?` | |

A valid route has: fields within §2's rules, no optional field set to `undefined`, no empty or duplicate selection lists, and well-formed strings (no lone surrogates).

## 6. Host capability

`normalizeForHost(route, capabilities)` is a pure function in the route module; `parseRoute` takes no host argument. The shell builds the capabilities from the product profile with `routeCapabilitiesFor(features)`, so the module never reads the host.

```ts
export interface RouteFeatureFlags {
  costAnalysis: boolean;
  projectsAndBilling: boolean;
  savingsReport: boolean;
  sessionReplay: boolean;
  vendorSimulation: boolean;
}
export interface RouteCapabilities {
  dashboardTabs: readonly DashboardTabId[]; // display order, always starts with "overview"
  savings: "dashboard-tab" | "view" | "off";
  projectsEditor: boolean;
  replay: boolean;
  vendorsPane: boolean;
}
```

`routeCapabilitiesFor` mirrors today's code (`InsightsDashboard.tsx:105-111`, `App.tsx:413-415`, `App.tsx:630`):

- `dashboardTabs`: `["overview"]` without `costAnalysis`; with it, `["overview", "cost-over-time", "compare"]`, plus `"project", "billing"` when `projectsAndBilling`; then `"savings"` appended when `savingsReport && projectsAndBilling`.
- `savings`: `"dashboard-tab"` when `savingsReport && projectsAndBilling`; `"view"` when `savingsReport && !projectsAndBilling`; else `"off"`.
- `projectsEditor` = `projectsAndBilling`; `replay` = `sessionReplay`; `vendorsPane` = `vendorSimulation`.

What the code enables today:

| Product | Source | Dashboard tabs | Savings | Projects editor | Replay | Vendors pane |
| --- | --- | --- | --- | --- | --- | --- |
| Standalone app | `create-standalone-api-service.ts:44-66` | Overview, Cost over time, Compare, Project, Billing, Savings | dashboard tab | yes | yes | yes |
| VS Code extension with the bundled price book | `create-extension-api-service.ts:41-64, 84-95` | Overview, Cost over time, Compare | own Analyze view after Dashboard | no | yes | yes |
| VS Code extension without it | same | Overview, Cost over time, Compare | off | no | no | yes |
| No profile (older server, `App.tsx:145-158`) | fallback features | Overview | off | no | no | no |

`normalizeForHost` rules, applied in this order:

1. `savings` route: unchanged when `savings` is `"view"`; becomes the default dashboard route with tab `{ id: "savings", savings: <same filters> }` when `"dashboard-tab"`; becomes the default dashboard route when `"off"`.
2. `dashboard` with tab `savings` not in `dashboardTabs`: becomes `{ kind: "savings", savings: <same filters> }` when `savings` is `"view"`, else the same dashboard route with tab `{ id: "overview" }`.
3. `dashboard` with any other tab not in `dashboardTabs`: the same route with tab `{ id: "overview" }`; `range`, `basis` and `selections` are kept.
4. `projects` without `projectsEditor`: the default dashboard route.
5. `session` without `replay`: `replay` becomes `{ channel: "session-channel", compare: false }`.
6. `scenario` with `pane: "vendors"` without `vendorsPane`: `pane` becomes `"explanation"`.
7. Anything else is returned unchanged.

A savings link is portable: `#/analyze/dashboard/savings?days=7` opens Savings as a view in the extension, and `#/analyze/savings?days=7` opens the Savings tab in the standalone app.

`packages/mcp-apps` is out of scope. Its views are chosen per MCP tool result (`mcp-apps/src/router/select-view.ts`), not by URL. Their only navigation is local drill-down state (`CostRollupView.tsx:38-40`, `CostChangeView.tsx:83-85`), and no view opens a link into the app.

## 7. History behavior (task 2.2) and the stored last route

| Change | History |
| --- | --- |
| Mode (Learn or Analyze) | push |
| Provider chosen in the header | push |
| Open a session or scenario (list, sidebar `selectSession` event, Savings "Open in Analyze", All sessions row) | push |
| Analyze view: Turns, Tool audit, All sessions, Dashboard, Savings | push |
| Dashboard tab | push |
| Open the turn inspector or the system prompt inspector | push |
| Open the Projects editor | push |
| Turn selection (table row, timeline, audit per-turn chart) | replace |
| Right pane tab | replace |
| Replay model, channel, Compare models toggle | replace |
| Every filter: `range`, `basis`, `period`, `bucket`, `scale`, `unit`, `pricing`, `group`, `versus`, `project`, `month`, `days`, `only`, `sim`, list box selections | replace |
| Semantic fallback (§4.2) and host normalization (§6) | replace |
| Restoring the stored last route on start | replace |
| A route whose canonical string equals the current hash | nothing |

Transition rules the shell keeps from today's code:

- Changing the dashboard `range` resets the tab to `overview`, `basis` to `preferred` and the selections to empty (`InsightsDashboard.tsx:208-212` and the body's `key`, `:291`).
- Switching the Analyze view back to Turns or Tool audit reopens the session that was open before, held in shell memory, not in the route (today the store keeps it, `session-store.ts:14`).
- The dashboard's own selection Back (`CurrentSelections`) keeps its own history; browser Back does not undo a selection.
- Closing an inspector or the Projects editor with its own Back button or Escape calls `history.back()` when the app pushed that entry from the parent route, else replaces it with the parent route.
- The Projects editor's Back returns to the tab that opened it (Billing); today it returns to Overview (`InsightsDashboard.tsx:217-221`).
- `pane` is applied after the session loads, because loading resets it (`session-store.ts:20-24`, `App.tsx:541-543`).
- The `selectSession` host event (`rpc.ts:264-270`) maps to a push: `mode: "learn"` to a `scenario` route; otherwise a `session` route with `pane` from `tab`, `view` from `view` (`session-audit` to `audit`, absent keeps today's rule, `App.tsx:573`); `adviceDialog` stays a transient dialog.

The stored last route:

- Key `lastRoute` in the existing `ViewStateStorage` (`state/view-state-storage.ts`): `copilot-cost-analyzer:lastRoute` in `localStorage`, and the `lastRoute` field of the webview state object in VS Code.
- Value: the canonical string `formatRoute(route)` after host normalization.
- Written after every committed navigation, push or replace.
- Read once on start, only when the hash is empty (`""`, `#` or `#/`); a non-empty hash always wins.
- A stored value that is not a string is ignored, and the start route is `{ kind: "learn" }`.
- A stored string that no longer means anything parses to a valid route anyway (§4.1), and semantic fallbacks apply after data loads.
- In VS Code the hash is lost every time the panel is hidden, because `retainContextWhenHidden` is `false` and the page reloads (`analyzer-panel.ts:79-96`); the stored route is what restores it (task 2.3).
- The extension's "Open Learn mode" command used to rely on the app starting in Learn; with a restored route it goes to `#/learn` through the `openLearn` event from an Analyze view, and leaves a Learn route alone (task 2.3, §11).

## 8. Mapping from today's state

Paths are under `packages/web/src/` unless stated.

| Current state | Where | Route |
| --- | --- | --- |
| `mode` (`learn`, `analyze`; default `learn`) | `state/session-store.ts:16` | route kind |
| `activeProviderId` (default `vscode`; persisted by the server in `settings.json` or the extension's `globalState`) | `state/session-store.ts:18`, `server/src/data-sources/log-providers/app-settings.ts:5-17, 36-47` | `provider` |
| open session (`session.id`) | `state/session-store.ts:14` | `sessionId` or `scenarioId` |
| `selectedTurnIndex` (array position, default 0) | `state/session-store.ts:15` | `turn` |
| `rightTab` (`explanation`, `system-prompt`, `tools`, `vendors`) | `state/session-store.ts:17` | `pane` |
| `centerView` (`turns`, `session-audit`, `rollup`, `dashboard`, `savings`) | `App.tsx:207` | kinds `analyze`/`session` (`view`), `rollup`, `dashboard`, `savings` |
| `turnInspectorOpen` | `App.tsx:195` | `inspector: "turn"` |
| `inspectorOpen` (system prompt inspector) | `App.tsx:194` | `inspector: "prompt"` |
| `pendingScenarioId` | `App.tsx:182` | not in the URL: load sequencing, replaced by `scenarioId` |
| `health`, lists, attempts, `sessionLoad`, `configWarnings`, `retentionThreshold`, `providers`, `vendorProfiles`, `productProfile`, `profileSettled`, `fetchError` | `App.tsx:178-211` | not in the URL: loaded data |
| `showConfigBanner`, `adviceSelection`, `adviceDialogOpen`, `detailsOpen` | `App.tsx:190-193, 232` | not in the URL: transient |
| `pickedModelId` (stored as `learnSimulationModel`) | `App.tsx:115, 200-205, 524` | not in the URL: stored preference |
| `chosenColumns` (stored as `turnColumns`) | `App.tsx:114, 213-215, 610` | not in the URL: stored preference |
| replay `model`, `pricing`, `compareOpen` | `state/use-analyze-replay.ts:19-26` | `replay`, `channel`, `compare` |
| replay `summaryOpen` | same | not in the URL: disclosure panel |
| extra vendor models (stored as `learnVendorsExtraModels`) | `state/use-extra-vendor-models.ts:6-20` | not in the URL: stored preference |
| replay assumptions seen (stored as `replayAssumptionsSeen`) | `components/replay/ReplaySummaryPanel.tsx:34, 185` | not in the URL: stored preference |
| color mode (`aca.colorMode` in `localStorage`) | `lib/color-mode.ts:6` | not in the URL: stored preference |
| last MCP client (`aca.mcpSetupClient`) | `lib/mcp-setup/last-client.ts:7` | not in the URL: stored preference |
| dashboard `preset` (`7`, `30`, `90`, `all`; default `30`) | `components/insights/InsightsDashboard.tsx:188` | `range` |
| `dashboardView` (six tabs; default `overview`) | same `:191` | `tab.id` |
| `costBasis` (default `preferred`) | same `:192` | `basis` |
| selections `history.present` | same `:346-347` | `selections` |
| selections `history.past` | same | not in the URL: the dashboard's own Back |
| `editingProjects` | same `:187` | kind `projects` |
| Cost over time `filters`, `scale` | `components/insights/CostOverTimeTab.tsx:67-68` | `period`, `bucket`, `unit`, `pricing`, `scale` |
| Compare `filters` (no bucket shown), `groupBy`, `comparePeriod` | `components/insights/CompareTab.tsx:109-111` | `period`, `unit`, `pricing`, `group`, `versus` |
| Compare extra columns, `detailsFor` | same `:193-194` | not in the URL: transient |
| Project `filters` (bucket fixed at `month`, not shown) | `components/insights/ProjectTab.tsx:75, 107` | `period`, `unit`, `pricing` |
| Project compared months, chosen vendor | same `:79-85, 176` | not in the URL: derived from `period`, transient |
| Billing `projectId`, `period` | `components/billing/BillingTab.tsx:62-63` | `project`, `month` |
| Billing dialog, diff, issue error, export form | same `:145-147, 469-471` | not in the URL: transient |
| Estimate form | `components/billing/EstimatePanel.tsx:34-35` | not in the URL: in-progress form |
| Savings `days` (7, 30, 90; default 30), `provider`, `pricing`, `includeSimulated` | `components/savings/SavingsTab.tsx:25-26, 78-82` | `days`, `only`, `pricing`, `sim` |
| Savings `selectedKey`, `restoreFocus` | same `:211-212` | not in the URL: key derived from the report |
| All sessions `preset` (default `30`) | `components/AuditRollupPanel.tsx:16, 49` | `range` |
| Session audit status, category, program, agent filters | `components/SessionAuditPanel.tsx:42, 162-165` | not in the URL (§1) |
| Turn inspector `format`, round | `components/TurnInspector.tsx:237, 241` | not in the URL: transient |
| System prompt inspector section, `format` | `components/SystemPromptInspector.tsx:99-100` | not in the URL: transient |
| Session list search, focus | `components/SessionList.tsx:53, 55` | not in the URL: transient |
| List box search, findings "show all" | `components/insights/ListBox.tsx:27`, `FindingsTable.tsx:24` | not in the URL: transient |
| Vendors tab sort, candidate | `components/learn/VendorsTab.tsx:81-82` | not in the URL: transient |
| Compare models list | `components/replay/CompareModelsView.tsx:335-336` | not in the URL: transient |
| Projects editor form | `components/projects/ProjectsEditor.tsx:82-87` | not in the URL: in-progress form |
| Allowance dialogs, Connect an agent, assumptions popover | `components/allowance/*.tsx`, `components/mcp-setup/ConnectAgent.tsx:12`, `components/learn/AssumptionsPopover.tsx:20` | not in the URL: transient |
| Layout (wide, medium, narrow) | `lib/layout.ts`, `App.tsx:230, 409` | not in the URL: derived from width |

## 9. Exact spec for task 2.1

This section is the whole brief for the local model. It needs nothing else.

### 9.1 Files

- `packages/web/src/routes/route.ts`: the module.
- `packages/web/src/routes/route.test.ts`: the table-driven tests below.
- `packages/web/src/routes/route.property.test.ts`: the property tests below.

The plan puts "the route model" in the web shell, beside the feature folders. `state/` holds hooks and storage adapters with I/O, so a new `routes/` folder keeps the pure module apart.

Every file starts with these two lines:

```ts
// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
```

### 9.2 Rules

- `route.ts` imports nothing: no React, no domain package, no browser globals (`window`, `location`, `history`, `localStorage`, `URL`, `URLSearchParams`).
- Tests use `vitest` and `fast-check`; both are installed (`fast-check` is a root dev dependency, imported as `import fc from "fast-check"`). Add no dependency.
- Every range or length check runs before any decoding, conversion or arithmetic on that value.
- Turn digits are checked with a regular expression and a length check before `Number(...)` is called; `parseInt` and `parseFloat` are not used.
- Use `encodeURIComponent` and `decodeURIComponent` only; wrap every `decodeURIComponent` call in `try`/`catch`, where a throw means "invalid".
- Never put a key with the value `undefined` into a returned object.
- Write tests first and see them fail.

### 9.3 Exports

The types of §2 and §6, exactly as written there, plus:

```ts
export const DEFAULT_PROVIDER = "vscode";
export const MAX_HASH_LENGTH = 8192;
export const MAX_ID_LENGTH = 512;
export const MAX_TURN = 99999;
export const MAX_SELECTION_VALUES = 100;
export const SELECTION_FIELDS: readonly SelectionField[]; // the §2 order
export const DASHBOARD_TABS: readonly DashboardTabId[];   // overview, cost-over-time, compare, project, billing, savings
export const DEFAULT_ROUTE: Route;                        // { kind: "learn" }
export function defaultTab(id: DashboardTabId): DashboardTab;
export function parseRoute(hash: string): Route;
export function formatRoute(route: Route): string;
export function normalizeForHost(route: Route, capabilities: RouteCapabilities): Route;
export function routeCapabilitiesFor(flags: RouteFeatureFlags): RouteCapabilities;
```

Defaults:

| Thing | Default |
| --- | --- |
| cost filters | `{ period: "last-90-days", unit: "AI_CREDITS", pricing: "as-of-use" }` |
| `defaultTab("cost-over-time")` | `{ id, cost: <cost filters>, bucket: "week", scale: "shared" }` |
| `defaultTab("compare")` | `{ id, cost: <cost filters>, group: "auto", versus: "previous" }` |
| `defaultTab("project")` | `{ id, cost: <cost filters> }` |
| `defaultTab("billing")`, `defaultTab("overview")` | `{ id }` |
| `defaultTab("savings")` | `{ id, savings: { days: 30, pricing: "as-of-use", simulated: false } }` |
| default dashboard route | `{ kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: { id: "overview" } }` |
| session fields | `view: "turns"`, `turn: 0`, `inspector: "none"`, `pane: "explanation"`, `replay: { channel: "session-channel", compare: false }` |
| scenario fields | `turn: 0`, `pane: "explanation"` |
| `analyze` route | `{ kind: "analyze", provider: "vscode", view: "turns" }` |
| `rollup` route | `{ kind: "rollup", provider: "vscode", range: "30" }` |

### 9.4 `parseRoute(hash)` algorithm

1. If `hash.length > MAX_HASH_LENGTH`, return `{ kind: "learn" }`.
2. Remove one leading `#` if present.
3. Split at the first `?` into `pathPart` and `queryPart` (`""` when there is no `?`).
4. If `pathPart` is `""` or `"/"`, return `{ kind: "learn" }`.
5. If `pathPart` does not start with `/`, return `{ kind: "learn" }`.
6. `segments = pathPart.slice(1).split("/")`; if there are at least two segments and the last is `""`, remove the last one.
7. Build the parameter table: split `queryPart` on `&`; skip empty pieces; skip pieces with no `=`; the name is the text before the first `=`, the raw value the text after it; keep only the first piece for each name.
8. Walk the segments by the §3.1 grammar; at the first segment that does not fit, stop and keep what was built.
9. Read the parameters that the resulting kind and tab use (§3.2 table); an invalid value gives that field's default.

Opaque string check: decode with `try`/`catch`; invalid when decoding throws, or the result is empty, or its length is above `MAX_ID_LENGTH`.

Selection field check: split the raw value on `,`; if there are more than 100 items, ignore the field; decode each item and drop invalid ones; drop repeats, keeping the first; if none remain, leave the field out.

### 9.5 `formatRoute(route)` rules

- Path as in §3.1, with opaque strings passed through `encodeURIComponent`.
- Before encoding, replace each lone surrogate with U+FFFD using `s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "�")`, so `formatRoute` never throws.
- Parameters in the order of the §3.2 `#` column, then `f.<field>` in `SELECTION_FIELDS` order, each value encoded and joined with `,`.
- Leave out every parameter equal to its default, and every absent or empty field.

### 9.6 Required table tests (`route.test.ts`)

`S1` below means `{ kind: "session", provider: "vscode", sessionId: "s1", view: "turns", turn: 0, inspector: "none", pane: "explanation", replay: { channel: "session-channel", compare: false } }`. "Gives `X`" means `formatRoute(parseRoute(input)) === X`. Use `toStrictEqual` for objects.

Start and top level:

| # | Input | Expected |
| --- | --- | --- |
| T1 | `""`, `"#"`, `"#/"`, `"/"` | `parseRoute` returns `{ kind: "learn" }` |
| T2 | `formatRoute({ kind: "learn" })` | `"#/learn"` |
| T3 | `"#/Analyze"`, `"#/unknown/x"`, `"#analyze"`, `"analyze"` | each gives `"#/learn"` |
| T4 | `"/analyze"` (no `#`) | `{ kind: "analyze", provider: "vscode", view: "turns" }` |
| T5 | `"#/analyze/"` and `"#/analyze//"` | each gives `"#/analyze"` |
| T6 | `"#/analyze/foo"` | gives `"#/analyze"` |
| T7 | `"#/analyze/audit"` | `{ kind: "analyze", provider: "vscode", view: "audit" }` |
| T8 | `"#/learn?pane=vendors"` | gives `"#/learn"` |

Sessions and turns:

| # | Input | Expected |
| --- | --- | --- |
| T9 | `"#/analyze/session/s1"` | `S1` |
| T10 | `"#/analyze/session/s1/turn/3"` | `S1` with `turn: 3`; gives the same string |
| T11 | `"#/analyze/session/s1/turn/0"` | `S1`; gives `"#/analyze/session/s1"` |
| T12 | turn `"1e20"`, `"-1"`, `"1.5"`, `"007"`, `"+3"`, `"0x10"`, `"Infinity"`, `"NaN"`, `"100000"`, `"9".repeat(400)`, `"abc"` | each `S1` (turn 0) |
| T13 | `"#/analyze/session/s1/turn/99999"` | `S1` with `turn: 99999` |
| T14 | `"#/analyze/session/s1/turn/abc/inspect"` | `S1` (no inspector) |
| T15 | `"#/analyze/session/s1/turn/2/audit"` | `S1` with `turn: 2`; gives `"#/analyze/session/s1/turn/2"` (order rule) |
| T16 | `"#/analyze/session/s1/audit/turn/2/inspect"` | `S1` with `view: "audit"`, `turn: 2`, `inspector: "turn"`; gives the same string |
| T17 | `"#/analyze/session/s1/prompt"` | `S1` with `inspector: "prompt"` |
| T18 | `"#/analyze/session/s1/inspect/turn/2"` | `S1` with `inspector: "turn"`, `turn: 0`; gives `"#/analyze/session/s1/inspect"` |
| T19 | `"#/analyze/session"`, `"#/analyze/session/"`, `"#/analyze/session//turn/1"` | each gives `"#/analyze"` |
| T20 | `"#/analyze/session/s1/turn/2?provider=claude-code&pane=tools"` | `provider: "claude-code"`, `pane: "tools"`, `turn: 2` |

Ids and encoding:

| # | Input | Expected |
| --- | --- | --- |
| T21 | `"#/analyze/session/a%2Fb%20c%23d%3Fe%25f"` | `sessionId: "a/b c#d?e%f"`; gives the same string |
| T22 | `"#/analyze/session/a%2fb"` | `sessionId: "a/b"`; gives `"#/analyze/session/a%2Fb"` |
| T23 | `"#/analyze/session/%E0%A4%A"`, `".../%ZZ"`, `".../%ED%A0%80"` | each gives `"#/analyze"` |
| T24 | `"#/analyze/session/a+b"` | `sessionId: "a+b"`; gives `"#/analyze/session/a%2Bb"` |
| T25 | session id `"Žluť😀"` | formats as `"#/analyze/session/%C5%BDlu%C5%A5%F0%9F%98%80"` and parses back |
| T26 | session id `"0123456789abcdef__branch__22222222-2222-2222-2222-222222222222"` | formats unchanged after `session/`, parses back |
| T27 | session ids `".."`, `"."`, `"'()*!~"`, `"a,b"`, `"x&y=z"` | each round-trips |
| T28 | id of 512 `a`; id of 512 `é` (3,072 encoded characters) | each round-trips |
| T29 | id of 513 `a` | gives `"#/analyze"` |
| T30 | `formatRoute` of `S1` with `sessionId: "a\uD800b"` | `"#/analyze/session/a%EF%BF%BDb"`, no throw |

Provider and parameters:

| # | Input | Expected |
| --- | --- | --- |
| T31 | `"#/analyze?provider=vscode"` | gives `"#/analyze"` |
| T32 | provider `"Claude"`, `""`, `"a_b"`, `"-x"`, `"a".repeat(65)` | each `provider: "vscode"` |
| T33 | `"#/analyze?provider=foo"` | `provider: "foo"` (kept) |
| T34 | `"#/analyze/dashboard?provider=pi-agent"` | gives `"#/analyze/dashboard"` |
| T35 | `"#/analyze/rollup?range=7&range=90"` | `range: "7"` (first wins; `Object.fromEntries` would give `"90"`) |
| T36 | `"#/analyze/rollup?foo=1&range=all"` | gives `"#/analyze/rollup?range=all"` |
| T37 | `"#/analyze/session/s1?compare"` | `S1` |
| T38 | `"#/analyze/session/s1?replay=a+b"` | `replay.model: "a+b"`; gives `"#/analyze/session/s1?replay=a%2Bb"` |
| T39 | `"#/analyze/session/s1?replay="`, `"?replay=%E0"` | `S1` |
| T40 | `compare` values `"1"`, `"0"`, `"true"` | `true`, `false`, `false` |
| T41 | `"#/analyze/rollup?range=ALL"` | `range: "30"` |
| T42 | `"#/analyze/session/s1?compare=1&pane=tools&provider=claude-code&replay=gpt-5.4-nano"` | gives `"#/analyze/session/s1?provider=claude-code&pane=tools&replay=gpt-5.4-nano&compare=1"` |
| T43 | `"#/analyze/rollup?range=all&provider=pi-agent"` | gives `"#/analyze/rollup?provider=pi-agent&range=all"` |

Dashboard:

| # | Input | Expected |
| --- | --- | --- |
| T44 | `"#/analyze/dashboard/overview"` | gives `"#/analyze/dashboard"` |
| T45 | `"#/analyze/dashboard/nope?range=7&period=this-year"` | gives `"#/analyze/dashboard?range=7"` |
| T46 | `"#/analyze/dashboard/compare?versus=last-year&f.repository=r1&group=repository&unit=USD&f.project=p1&basis=billed&range=7"` | gives `"#/analyze/dashboard/compare?range=7&basis=billed&unit=USD&group=repository&versus=last-year&f.project=p1&f.repository=r1"` (not alphabetical) |
| T47 | `"#/analyze/dashboard?f.session=s&f.date=2026-12-01&f.project=p"` | gives `"#/analyze/dashboard?f.project=p&f.date=2026-12-01&f.session=s"` (field order, neither input nor alphabetical order) |
| T48 | `"#/analyze/dashboard?f.model=b,,a,b"` | `selections: { model: ["b", "a"] }` (order kept, not sorted) |
| T49 | `f.model` with 100 distinct values; with 101 | kept; field absent |
| T50 | selections `{ project: ["a,b"] }` | formats as `"#/analyze/dashboard?f.project=a%2Cb"`; parses back to `["a,b"]` |
| T51 | `"#/analyze/dashboard?f.color=red"`, `"?f.model="` | `selections: {}` |
| T52 | `"#/analyze/dashboard/billing?month=2026-13&project=Portal"` | `tab: { id: "billing" }` |
| T53 | `"#/analyze/dashboard/billing?project=portal&month=2026-11"` | `tab: { id: "billing", project: "portal", month: "2026-11" }` |
| T54 | `"#/analyze/dashboard/project?bucket=day"` | gives `"#/analyze/dashboard/project"` |
| T55 | `"#/analyze/dashboard/cost-over-time?bucket=week&scale=own"` | gives `"#/analyze/dashboard/cost-over-time?scale=own"` |
| T56 | `"#/analyze/dashboard/savings?days=7"` | `tab: { id: "savings", savings: { days: 7, pricing: "as-of-use", simulated: false } }` |

Savings, Learn, other kinds, bounds:

| # | Input | Expected |
| --- | --- | --- |
| T57 | `"#/analyze/savings?sim=1&pricing=today&only=pi-agent&days=7"` | gives `"#/analyze/savings?pricing=today&days=7&only=pi-agent&sim=1"` |
| T58 | `"#/analyze/savings?days=14"` | `savings.days: 30` |
| T59 | `"#/learn/scenario/clear/turn/2?pane=vendors"` | `{ kind: "scenario", scenarioId: "clear", turn: 2, pane: "vendors" }`; gives the same string |
| T60 | `"#/learn/scenario/clear?pane=tools"` | `pane: "explanation"` |
| T61 | `"#/learn/scenario"` | `{ kind: "learn" }` |
| T62 | `"#/analyze/projects"`, `"#/analyze/projects/x"` | each `{ kind: "projects" }` |
| T63 | `"#/analyze/session/" + "a".repeat(99982)` (100,000 characters) | `{ kind: "learn" }` |
| T64 | `"#/analyze/session/s1?replay=" + "a".repeat(n)` with total length exactly 8,192 | `S1` (model over 512, so absent; the route is not the default) |
| T65 | the same with total length 8,193 | `{ kind: "learn" }` |
| T66 | a route whose fields are all defaults, for each kind | its string has no `?` |

Host capability:

| # | Case | Expected |
| --- | --- | --- |
| N1 | `routeCapabilitiesFor` with all five flags `true` | tabs `["overview","cost-over-time","compare","project","billing","savings"]`, `savings: "dashboard-tab"`, `projectsEditor: true`, `replay: true`, `vendorsPane: true` |
| N2 | flags `{ costAnalysis: true, projectsAndBilling: false, savingsReport: true, sessionReplay: true, vendorSimulation: true }` | tabs `["overview","cost-over-time","compare"]`, `savings: "view"`, `projectsEditor: false` |
| N3 | the N2 flags with `savingsReport: false, sessionReplay: false` | `savings: "off"`, `replay: false` |
| N4 | all five flags `false` | tabs `["overview"]`, `savings: "off"`, everything else `false` |
| N5 | flags `{ costAnalysis: false, projectsAndBilling: true, savingsReport: true, sessionReplay: false, vendorSimulation: false }` | tabs `["overview","savings"]`, `savings: "dashboard-tab"` |
| N6 | N2 caps, `#/analyze/dashboard/billing?range=7&f.project=p` | gives `"#/analyze/dashboard?range=7&f.project=p"` |
| N7 | N2 caps, `#/analyze/dashboard/savings?range=7&days=7` | gives `"#/analyze/savings?days=7"` |
| N8 | N1 caps, `#/analyze/savings?days=7` | gives `"#/analyze/dashboard/savings?days=7"` |
| N9 | N3 caps, `#/analyze/savings` and `#/analyze/projects` | each gives `"#/analyze/dashboard"` |
| N10 | N3 caps, `#/analyze/session/s1?replay=m&compare=1` | gives `"#/analyze/session/s1"` |
| N11 | N4 caps, `#/learn/scenario/clear?pane=vendors` | gives `"#/learn/scenario/clear"` |
| N12 | N1 caps, every T-table route except kind `savings` (T57, T58) | unchanged |

"N2 caps" means `routeCapabilitiesFor(<N2 flags>)`, and likewise for N1, N3 and N4.

Enumeration guard: one test checks that the route module's lists equal the domain's: `costBasisChoiceSchema.options`, `pricingModeSchema.options`, `costBucketSchema.options`, `costCompareGroupBySchema.options` (plus `"auto"`), `comparePeriodSchema.options` from `@agent-cost-analyzer/domain`, and `Object.values(FIELD)` from `lib/insights/insights-model.ts` equals `SELECTION_FIELDS`. Only the test imports them.

### 9.7 Required property tests (`route.property.test.ts`)

- Arbitrary opaque string: `fc.oneof(fc.string({ unit: "binary", minLength: 1, maxLength: 40 }), fc.constantFrom("/", "#", "?", "%", "%25", "+", " ", ",", "&", "=", ".", "..", "é", "😀", "a/b?c#d"))`.
- Arbitrary provider: `fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,20}$/)`.
- Arbitrary route: one arbitrary per kind and per dashboard tab, at most 4 selection fields with at most 5 values each; filter with `fc.pre(formatRoute(r).length <= MAX_HASH_LENGTH)`.
- L1: `expect(parseRoute(formatRoute(r))).toStrictEqual(r)`.
- L2 and L3 over `fc.string({ unit: "binary", maxLength: 300 })` and over near-grammar strings from `fc.stringMatching(/^#\/(learn|analyze)(\/[a-z0-9%._~-]{0,12}){0,6}(\?([a-z.]{1,9}=[A-Za-z0-9%,._+-]{0,10}&?){0,6})?$/)`.
- L4 over the route arbitrary.
- L5 over the route arbitrary and an arbitrary of the five feature flags fed through `routeCapabilitiesFor`.

### 9.8 Clarifications found by the acceptance tests

The acceptance tests (`route.acceptance.test.ts`) were written from this document alone. They found these gaps; the module's behavior is stated where it was checked.

- **Id length is checked after decoding.** §4.1 says so; the "before any decoding" rule of §9.2 applies to the raw segment's upper bound only.
- **Lone surrogates.** A raw lone surrogate in an id or value parses, and `formatRoute` writes it as U+FFFD (`%EF%BF%BD`), so law L3 does not hold for such input. `parseRoute` and `formatRoute` still never throw. The id then matches no session, and the shell's not-found fallback applies.
- **L3 and the 8,192 limit.** A hash within the limit that holds raw non-ASCII text can have a canonical form over the limit. L3 holds only when the formatted string fits; the shell rule of §4.2 covers the rest.
- **Not specified and not tested:** whether enumeration values and path keywords are percent-decoded (`range=%37`, `#/%61nalyze`), and whether `parseRoute("")` returns a fresh object.
- **Derived from the algorithm and tested:** the 100-value limit counts raw items before empty and repeated ones are dropped; the first of a repeated parameter wins even when it is invalid; a piece without `=` is skipped before that rule; after a bad turn the query is still read; the `#` counts toward the 8,192 limit.

## 10. Decisions

The owner decided these on 2026-12-09. The grammar above already follows them.

| Question | Decision |
| --- | --- |
| Dashboard tabs in the extension | Keep today's split. The extension's dashboard has Overview, Cost over time and Compare, and Savings is its own Analyze view there. `normalizeForHost` maps a tab the host lacks to Overview and moves Savings between tab and view. |
| A URL that names another log source | Opening it switches the active provider, as Savings "Open in Analyze" does today. The MCP tools' default provider changes with it. |
| Session ids that change | Claude Code, pi and mitmproxy ids hash the log file's path and modification time, so a link to a session that is still being written stops matching. A route whose session is not found opens that provider's session list with a "session not found" notice (§4.2). No server change in phase 2. |
| List box selections in the URL | Included. A Compare or Project link opens with the same items selected. |
| Turn numbers in the URL | The 0-based array position, which the store and the turn detail API use. `turn/0` is never written. This was the designer's recommendation and was not put to the owner as a question. |

## 11. What task 2.2 implemented, and where it differs

Task 2.2 wired the shell to the route (`packages/web/src/routes/`). These points differ from §4.2 and §7, or settle what they leave open.

| Topic | Implemented | Why |
| --- | --- | --- |
| Fields wired | Mode, provider, scenario, session, view, turn, inspector, pane, the savings filters (`days`, `only`, `pricing`, `sim`, for the Savings view and the dashboard's Savings tab; task 3.5), the All sessions `range` (task 3.3; a change is a replace), the replay options `replay`, `channel` and `compare` (task 3.6) and the whole dashboard: tab, `range`, `basis`, list box selections, each tab's filters (`period`, `bucket`, `scale`, `unit`, `pricing`, `group`, `versus`), Billing's `project` and `month`, and the Projects editor (task 3.4). `wiredRoute` drops only dashboard selections that would take the address past its limit, so every other field is written | Every route field is wired; phase 3's remaining extractions add none |
| Replay options | In the URL since task 3.6: `replay`, `channel` and `compare` are read from and written to a session route, each change a replace. `use-analyze-replay` is controlled and keeps only the summary panel's disclosure, per session. §4.2's replay fallback applies: a model that no vendor profile simulates, or a session whose provider cannot be replayed, is Replay Off and the three are dropped by a guarded correction. Until the vendor profiles have loaded the model waits: nothing is asked for and nothing is dropped. Until the correction lands the render already reads Off, so no request names the model | The options were per-session state; they now follow the route, so Back, reload and the stored last route keep them. The profiles are fetched by the shell (Learn shares them), so the feature cannot tell an unknown model before they arrive |
| Stored last route | A stored string is used only when it is its own canonical form; anything else is ignored and the app starts in Learn | §7 lets such a string parse to some route; a stored value is always written canonical, so a mismatch means an older grammar, whose meaning is not known |
| Writing the stored route | Only once the product profile has settled | The stored value is the host-normalized route (§7), which needs the profile |
| VS Code webview: route and storage | An in-memory route source (`MemoryRouteSource`), starting empty, and the stored last route in the webview state (`lastRoute` next to the other saved fields, through `getState` and `setState`). The page restores it with the same `restoreLastRoute` and the same canonical-form rule as the browser, writes it after the profile settles, and applies `normalizeForHost` with the extension's capabilities (a stored Billing tab opens Overview; a stored Savings tab becomes the Savings view). `main.tsx` differs between the hosts only in which source and storage `hostRouting` injects | The webview has no address bar, and its page is rebuilt whenever the panel is shown. A probe in the pinned VS Code showed that `history.pushState` and `location.hash` do work in the webview frame, but its address (`vscode-webview://<id>/index.html?id=...`) is new after every rebuild, so the hash would not survive it, and a browser Back or the mouse Back button would walk the joint session history of the whole workbench window, which was not tested. The in-memory source keeps Back inside the app |
| "Open Learn mode" | The command opens the panel and posts a new `openLearn` host event, held until the page listens (`postWhenReady`); the page pushes `#/learn` when the current route is an Analyze route (the advice dialog and details drawer close, as for the mode switch). When the current route is already a Learn route, the list or a scenario, it changes nothing: the scenario, turn and pane stay, no history entry is written and nothing is closed. The route is read from the source when the event arrives, so a rebuilt page whose stored route is a scenario keeps it, and one whose stored route is an Analyze view goes to Learn | A restored route means the page no longer starts in Learn. The command's target wins over the stored route |
| `selectSession` before the page has loaded | The host holds the event until the page's first message. The route is restored in the page's first render, before any event can arrive, so the event always pushes after the restored route. It may arrive before the profile and the log sources have loaded: the route is written at once, the stored route stays the previous one until the profile settles, and then the target is stored. The view of a session opened this way still follows today's rule (Tool audit when the current view is Tool audit) | The restore is synchronous, so the event cannot be overwritten by it |
| Back in the webview | A Back button in the panel's header, shown only where the host has no browser Back (`hostRouting` says `backControl`, which is true in the webview only; the standalone app's header is unchanged). It steps the in-memory history one entry back, as the browser's Back does, and is disabled when the in-memory history has no earlier entry (`RouteSource.canGoBack`, which only the in-memory source has). A replace (a correction, a turn or pane selection, a filter) does not enable it. Closing an inspector or the Projects editor still goes back when the shell pushed that entry, so one click is one step. After the panel is hidden and shown again the history restarts with one entry, the restored route, so the button is disabled until the user navigates. No Forward button, and no mouse button or Alt+Arrow binding: Alt+Left is VS Code's own Go Back and also reaches it from a webview, so both would act | The owner chose a visible Back control (task 2.4) over a binding that could not be tested |
| Provider chosen in the header on Dashboard, Savings or the Projects editor | The server switches; no history entry | These routes name no provider, so the route does not change (§7, last row) |
| A route written before the active provider is known | Takes the server's active provider instead of switching the server to `vscode` | The shell could only write the default as a placeholder; a provider in the address at start still switches the server |
| Unknown provider on an All sessions route | The `analyze` route of the active provider with the Turns view | §4.2 keeps "the same view", and All sessions has none |
| `pane` after a session loads | Read from the route at every render | The route is the source of the pane, so loading resets nothing |
| Turn past the end of a scenario | Turn 0, as for a session | Same reason as the session row of §4.2 |
| `pane=vendors` on a scenario that is not simulated | The Explanation pane shows at once; the URL drops `pane` once the simulated copy has arrived | Until then the shell cannot tell whether the scenario is simulated |
| Notices | "Unknown log source <id>" and "Session <id> was not found in this log source. Claude Code, pi and mitmproxy session ids change when their log file changes.", in the page's existing notice line; each goes when the user moves on | §4.2 gives the content, not the wording |
| Dashboard derived defaults (task 3.4) | Compare's `group=auto` and Billing's absent `project` and `month` are worked out at every render from the route's selections, the projects file and the clock, not fixed when the tab mounts as before | A fixed value would be route state copied into the component; a link opens on the same grouping and statement |
| Projects editor's Back (task 3.4) | Returns to the dashboard route that opened the editor, with its range, basis, selections and Billing project and month; before, it reset the basis to Preferred. A value the edit removed is dropped by §4.2 once the dataset reloads. Opened from its URL, the editor's Back replaces it with `#/analyze/dashboard/billing` | §7 says "the tab that opened it"; keeping the rest of that route is what Back means elsewhere |
| "Show all time" in the empty dashboard (task 3.4) | Follows the `range` rule of §7: Overview, Preferred, no selections | It is a range change like the range buttons |
| Billing statement picked from the issued list (task 3.4) | A period the route cannot name (a range of months, or a month older than the 12 offered) stays in the dashboard's state while the URL stays where it was picked; an offered month is written as `month` | The grammar's `month` holds one of the 12 offered months only (§2) |
| Dashboard fallbacks (task 3.4) | Selection values, a Billing `project` and a `month` that the loaded data or the clock rule out are dropped by a guarded replace once the dataset for the route's range has loaded; the render before it already leaves them out, so no request names them. A tab the product profile lacks shows Overview at once, and the shell's host normalization replaces the URL once the profile settles | §4.2; the dashboard does not check the host, it reads the features the shell passes in |
| The dashboard's own selection Back (task 3.4) | Its history is kept in the dashboard for the current range and the selections it last wrote; browser Back, a link or a new range starts it again | §7 keeps it out of the URL; a history for other selections than those shown would undo the wrong thing |
