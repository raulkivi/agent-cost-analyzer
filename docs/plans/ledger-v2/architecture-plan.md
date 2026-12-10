# Agent Cost Analyzer: target architecture and implementation plan

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Dec 9, 2026 · @Raul

## Summary

The proposal keeps the current packages and technology, and changes three things: shared UI and chart code move into two new packages, the web app gets URLs and is split by feature, and one rule governs missing data on every surface. No feature is added or removed.

It answers five problems found in the code at commit `fde5fe8` (6 December 2026):

| Problem                                    | Evidence                                                                                                                                                                                                                                                                                               | Fix                                                |
|--------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|----------------------------------------------------|
| The web app's root component does too much | `App.tsx` is 1,044 lines with 23 pieces of state                                                                                                                                                                                                                                                       | A thin shell plus one container per feature        |
| No URLs                                    | The current view is held in component state only: a reload resets it, and there is no back button or deep link                                                                                                                                                                                         | A route model, with storage as a fallback          |
| Charts are implemented twice               | The 8 chat-view charts in the chart register are redrawn. Only the cost-change waterfall, which is not in the register, wraps a web chart (`Waterfall`)                                                                                                                                                | A shared chart core that both surfaces render from |
| Chat views depend on the whole web app     | `mcp-apps` imports 10 modules and `theme.css` from web through package subpaths: tags, tiles, formatting, the waterfall chart, savings and subagent view helpers, and contrast math in tests. Its e2e tests and `vite.config.ts` also reach web's e2e support files and a Vite plugin by relative path | A small shared UI package                          |
| Missing data is drawn three ways           | Left out, shown as a band, or hatched, depending on the chart                                                                                                                                                                                                                                          | One rule: a hatched gap and the word "unknown"     |

The figures in this plan were checked against the repository on 9 December 2026 and corrected where they differed.

The work is eight phases, numbered 0 to 7, of small pull requests. Each starts with a failing test, and each can be reverted on its own. The riskiest phase is splitting `App.tsx`, so it goes one view at a time.

This plan has no dates or effort estimates. Those depend on who does the work and what else is in flight.

## Target architecture

Every package depends only on packages below it, and the two surfaces that draw data share one UI package and one chart package.

![Target package dependencies: 8 packages, 2 new](architecture-diagram.png)

The diagram leaves out `cli-alias` and `pi-system-prompt-logger`, which do not change. With them the repository has 10 packages, 2 of them new.

The arrows are build-time dependencies. At run time the web app talks to the server over HTTP and the chat views over MCP tools, as they do today.

| Package          | Status              | Holds                                                                       | Depends on                                                                        |
|------------------|---------------------|-----------------------------------------------------------------------------|-----------------------------------------------------------------------------------|
| domain           | Unchanged           | Types and pricing rules                                                     | Nothing                                                                           |
| `ui-kit`           | New                 | Design tokens, Tag, `StatTile`, `SegmentedControl`, number and cost formatters  | domain                                                                            |
| `charts-core`      | New                 | Scales, layout, the missing-data model and table data. No React, no styles. | domain                                                                            |
| server           | Restructured        | Log providers, enrichment, pricing, replay; one router per feature          | domain                                                                            |
| web              | Restructured        | A shell, the route model, one folder per feature, chart renderers           | `ui-kit`, `charts-core`, domain                                                       |
| `mcp-apps`         | Changed             | Chat views and their chart renderers                                        | `ui-kit`, `charts-core`, domain; no longer web                                        |
| `vscode-extension` | Unchanged           | Sidebar, status bar, webview host                                           | server, domain                                                                    |
| cli              | Dependency declared | Starts the server; MCP client setup                                         | server, which it imports today through relative paths with no declared dependency |
| `cli-alias`        | Unchanged | The `agent-cost-analyser` spelling alias of the CLI package | cli |
| `pi-system-prompt-logger` | Unchanged | A pi extension that logs the assembled system prompt | Nothing |

Inside web, each feature folder has the same three parts: a container that reads the route and calls the API client, hooks that hold the feature's state, and presentation components that take props only. The features are session turns, session tool audit, all-sessions rollup, dashboard, savings, replay, inspectors and settings.

## Design rules

Each rule is a SOLID principle applied to this codebase, and each has a test that fails when the rule is broken.

| Rule                  | What it means here                                                                                                    | Test that enforces it                                                                     |
|-----------------------|-----------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------|
| Single responsibility | A feature folder owns one view: its container, its hooks and its presentation. The shell only routes and lays out.    | A size check fails if the shell passes 200 lines or imports a feature's internals.        |
| Open/closed           | A new host, chart or log source is added as a new file behind an existing interface. Nothing existing is edited.      | Each interface has a contract test that every implementation must pass.                   |
| Liskov substitution   | Every chart renderer accepts the same chart model, and every log provider returns the same session shape.             | The contract tests run the same cases against each implementation.                        |
| Interface segregation | Chat views import only the shared UI and chart packages, never the web app.                                           | A dependency test reads each `package.json` and import path, and fails on a forbidden edge. |
| Dependency inversion  | Features depend on the API client's interface and on the route model, not on fetch, the address bar or local storage. | Feature tests run with an in-memory transport and an in-memory route.                     |

Three rules are specific to this product:

- **One rule for missing data.** A period or turn with no known figure is a hatched gap labeled "unknown". It is never left out, never zero, and never interpolated. The chart core owns this, so no renderer can get it wrong.

- **Every chart has a table twin.** The chart core returns the table data with the chart model, so "View as table" is available on every surface without extra work.

- **The URL is the source of truth for what is on screen.** Mode, source, session, view, turn and dashboard filters are in the route. Stored view state is only used to restore the last route on start.

## Decisions

| Decision           | Chosen                                                                                                             | Considered                                            | Why                                                                                                                                                                  |
|--------------------|--------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Navigation         | Hash routes (`#/analyze/session/<id>/turn/3`) built from a pure route model                                        | History API paths; keep local storage only            | Hash routes work in the standalone app and inside a VS Code webview, where paths are not available. A pure model is easy to test.                                    |
| State              | React state and hooks per feature, with the route as shared state                                                  | A global store library                                | The state that features share is the route. A store would add a dependency to solve a problem the route already solves.                                              |
| Shared UI          | A new `ui-kit` package: tokens, primitives and formatters                                                            | Keep importing from web; copy the files into `mcp-apps` | It removes the dependency of chat views on the whole web app without duplicating code.                                                                               |
| Charts             | A new `charts-core` package: scales, layout, the missing-data model and table data, with a thin renderer per surface | Adopt a chart library; keep two implementations       | The chat views ship as one small file and need hatched gaps, which rules out the common libraries. A shared core removes the duplication and keeps the bundle small. |
| Missing data       | Hatched gap plus the word "unknown", everywhere                                                                    | Leave out; band; per-chart choice                     | It is the most visible of the three current behaviors and does not rest on color.                                                                                  |
| Server performance | Measure first, then cache parsed logs by path, size and modified time if a budget is missed                        | Cache now; add a database                             | Phase 0 measured it: at 2000 sessions the dashboard calls miss their 2 s target. The cache pattern already exists for one source, so it is cheap to extend.                                                       |
| Server structure   | Split `api-service.ts` (689 lines) into one router per feature                                                       | Leave it                                              | Each feature then changes in one place, on the server as in the web app.                                                                                             |
| Documentation      | A short overview plus one decision record per choice                                                               | Keep the single 3,656-line document                   | A reader can find the current design without reading its history.                                                                                                    |
| Styling            | The Ledger token migration, already planned                                                                        | Redesign again                                        | The plan exists, is tested and was accepted.                                                                                                                         |

## Implementation plan

Eight phases, numbered 0 to 7, each a series of small pull requests. In every step the test is written first and fails, then the change makes it pass. Phase 0 comes first and phase 1 second. After that, phases 2 to 3, phase 4, phase 5 and phase 6 can run side by side.

### Phase 0: Guardrails

Nothing is moved until these exist.

1.  **Dependency test.** *Test:* a test reads each package's `package.json` and import paths and asserts the allowed edges. It judges each package's `src` folder and its `package.json`; imports from e2e, test and configuration files are reported but not judged. It fails today on `mcp-apps` importing web and on `cli` importing server without declaring it. Both are listed as known failures, and the test also fails when a listed failure no longer occurs. *Change:* none.

2.  **Behavior baseline.** *Test:* for each main view, a rendering test records what a fixture session shows (headings, figures, table rows). *Change:* none. These tests must stay green through phases 2 and 3. They live in `packages/web/src/baselines/`, render the whole app over a fake transport and assert visible content only.

3.  **Performance baseline.** *Test:* a script times session list, session detail and dashboard on a large generated fixture. The web's `performance-marks` cover only first render and data ready in the browser, so the script times the server calls itself. *Change:* record the numbers and agree a budget. The fixture comes from `packages/server/scripts/perf-fixture-lib.mts` and the timings from `npm run perf:baseline`, which CI runs with `--enforce`. The recorded numbers, the regression guard and the targets are in `packages/server/scripts/perf-budgets.mts`. Since 10 December 2026 the targets at 2000 sessions fail the run on repeat (warm) calls, which the session cache serves, and are only reported on first (cold) calls. The guards for both series were re-based on nine CI runs with the cache (see `session-cache.md` §11.4).

**Done when:** the three kinds of test run in CI.

Pull requests for this phase:

| Pull request | Content | Complexity | Model | Done |
| --- | --- | --- | --- | --- |
| 0.0 | Correct this plan and `design-system/migration.md` against the repository | low | Haiku | [x] |
| 0.1 | Dependency test: `scripts/package-dependencies.mjs` and its repository test, with the known failures listed | low | setup8 (module), Haiku (repository test) | [x] |
| 0.2a | Baseline rendering tests: session turns, session tool audit, all-sessions rollup | medium | Sonnet | [x] |
| 0.2b | Baseline rendering tests: dashboard tabs, savings, replay, inspectors, settings | medium | Sonnet | [x] |
| 0.3a | Generated large fixture and a timing script, reported in CI without failing it | medium | setup8 (generator), Sonnet (timing script) | [x] |
| 0.3b | Record the numbers, agree a budget and enforce it | medium | Sonnet | [x] |

Local model record: in pull request 0.1 the local model (setup8) wrote `scripts/package-dependencies.mjs`. Its first run failed 1 of 112 acceptance tests it never saw (specifier order followed the import form, not the source position). The second run, briefed with that rule and four concrete cases, passed all 112. No task was reassigned to a Claude model. In pull request 0.3a it wrote `packages/server/scripts/perf-fixture-lib.mts` and passed all 67 unseen acceptance tests on its first run. In pull request 1.0 it changed `checkEdges` and passed all 43 on its first run. In task 2.1 it wrote the route module (`packages/web/src/routes/route.ts`, 770 lines) with 85 tests of its own and passed all 987 acceptance tests on its first run.

#### Performance baseline (9 December 2026)

Slowest best of three attempts over two runs on GitHub's runner. The guard is twice that figure, rounded up, with a 100 ms floor. Standing is shown for the 2000 x 20 rows only, where the targets apply.

| Size | Call | CI best ms | Guard ms | Target ms | Standing |
| --- | --- | ---: | ---: | ---: | --- |
| 200 x 20 | session-list | 159.3 | 320 | | |
| 200 x 20 | session-detail | 4.7 | 100 | | |
| 200 x 20 | dashboard-insights | 664.0 | 1330 | | |
| 200 x 20 | dashboard-cost-series | 700.1 | 1400 | | |
| 2000 x 20 | session-list | 1448.0 | 2900 | 1000 | missed |
| 2000 x 20 | session-detail | 15.1 | 100 | 100 | met |
| 2000 x 20 | dashboard-insights | 7645.7 | 15300 | 2000 | missed |
| 2000 x 20 | dashboard-cost-series | 7749.1 | 15500 | 2000 | missed |

The development PC is about 3 times faster than the CI runner. There is no cache for main session files, so a repeated call costs the same as the first.

### Phase 1: Shared UI package

1.  *Test:* the dependency test's `mcp-apps` to web case. *Change:* create `packages/ui-kit` and move Tag, `StatTile`, `SegmentedControl` and the cost and AI Credits formatters into it, with their tests.

2.  *Test:* existing web tests. *Change:* web re-exports the moved modules from their old paths, so no web import changes yet.

3.  *Test:* the dependency test now passes. *Change:* `mcp-apps` imports from `ui-kit` and drops its dependency on web.

The move list in step 1 does not cover everything `mcp-apps` takes from web. `lib/savings/savings-view`, `lib/subagent-priced`, `lib/ai-credits-usd` and `lib/contrast` move to `ui-kit` with the formatters. `charts/Waterfall` stays in web until phase 4 ports it to `charts-core`, so the dependency test keeps that one import as a known failure until then. `packages/web/src/package-exports.test.ts` pins web's export list and changes in the same pull request as each move.

**Done when:** the dependency test passes, and its only known failure for `mcp-apps` is the `Waterfall` import that phase 4 removes.

### Phase 2: Routes

1.  *Test:* property tests that any view state converts to a URL and back unchanged, and that an unknown or malformed URL falls back to a safe default. *Change:* a pure route module with no browser access.

2.  *Test:* browser Back returns to the previous view; opening a session URL shows that session and turn. *Change:* the shell reads and writes the route. Stored view state is used only to restore the last route on start. No view is stored today, so this step adds the stored last route.

3.  *Test:* the same tests inside the VS Code webview harness. *Change:* the extension restores the route through the webview's saved state.

**Done when:** every main view, session, turn and dashboard tab has a URL, and Back works.

### Phase 3: Split the web app by feature

One pull request per feature, in this order: session turns, session tool audit, all-sessions rollup, dashboard, savings, replay, inspectors, settings.

For each: *Test:* the feature's baseline test from phase 0, now run against the feature folder with an in-memory transport and route. *Change:* move the feature's state, effects and markup out of `App.tsx` into `features/<name>/`.

**Done when:** `App.tsx` is a shell under 200 lines that only routes and lays out, and the size check enforces it.

### Phase 4: Chart core

1.  *Test:* unit tests for the missing-data model: known, partly known and unknown periods, and the table data each produces. *Change:* `packages/charts-core` with scales, layout and that model. No React, no styles.

2.  *Test:* a contract test that every renderer draws a hatched gap for unknown and exposes the table twin. *Change:* port the web charts to the core one at a time, starting with columns over time.

3.  *Test:* the same contract test against the chat views. *Change:* replace the eight chat-view charts with thin renderers over the core, and delete the duplicates. The cost-change waterfall moves to the core in this step, which removes the last `mcp-apps` import from web.

4.  *Test:* bundle size of the chat-view file stays within the agreed budget. *Change:* none unless it fails.

**Done when:** no chart computes its own scale or missing-data handling, and every chart on every surface has "View as table".

### Phase 5: Ledger design tokens

The 16 steps already written in the Ledger design system's migration section. It needs phase 1, because the tokens and primitives belong in `ui-kit`.

**Done when:** no component stylesheet contains a literal color, and the contrast tests pass in all four themes.

### Phase 6: Server

1.  *Test:* existing API tests, unchanged. *Change:* split `api-service.ts` into one router per feature.

2.  *Test:* the performance baseline from phase 0. *Change:* cache parsed sessions by path, size and modified time, following the existing Claude Code run cache. Phase 0 measured the targets as missed at 2000 sessions, so this is planned work. When it lands, tighten the regression guard to the new figures.

3.  *Test:* the turn inspector builders return usage per round, and the rounds sum to the turn. *Change:* add per-round usage to the payload.

**Done when:** each feature's server code is in one folder and the budget is met.

### Phase 7: Documentation

*Change:* replace the single architecture document with a short overview and one decision record per row of the Decisions table. Move step-by-step history into `docs/history.md`. This can happen at any time.

The owner decided on 2026-12-10: `docs/architecture.md` is the overview and the former long text is `docs/architecture-reference.md`, unchanged; history goes to `docs/history.md`, not to the changelog.

**Done when:** the overview fits on a few screens and links to every decision record.

## Task breakdown: complexity and model

Every task has a complexity rating (low, medium, high) and the model that suits it. Haiku takes mechanical edits, Sonnet typical feature work, and Opus cross-cutting design or tricky logic. The local model setup8 takes only a task of about three files with an exact specification, verified by acceptance tests it never sees; a Sonnet agent writes those tests from the same specification. Only one setup8 task runs at a time.

Phase 0 is rated in its pull request table above. Phase 1 is broken down to pull requests. Phases 2 to 7 are rated per step as a first assessment, and each is broken down to pull requests when it starts. Phase 5 is rated in `design-system/migration.md`.

### Phase 1 tasks

| Pull request | Content | Complexity | Model | Done |
| --- | --- | --- | --- | --- |
| 1.0 | A known failure in `scripts/package-dependencies.mjs` can name one specifier, so `mcp-apps` to web can narrow to single imports | low | setup8 | [x] |
| 1.1 | Scaffold `packages/ui-kit`: manifest, TypeScript and test configuration, workspace and build order, the Vite bundling plugin's package list | medium | Sonnet | [x] |
| 1.2 | Move the formatters with their tests: `ai-credits-usd`, `format-ai-credits`, `cost-format`. Web re-exports them from the old paths | low | Haiku | [x] |
| 1.3 | Move the primitives with their tests: `Tag`, `StatTile`, `SegmentedControl`. Web re-exports them. Their styles stay in `theme.css` until phase 5 | low | Haiku | [x] |
| 1.4 | Move `savings-view`, `subagent-priced` and `contrast` with their tests. Web re-exports them | low | Haiku | [x] |
| 1.5 | `mcp-apps` imports from `ui-kit`. Its known failures narrow to the `Waterfall` import (until phase 4) and the `theme.css` import (until phase 5). `package-exports.test.ts` follows | medium | Sonnet | [x] |
| 1.6 | Declare the `cli` to server dependency, or record why it stays relative, and remove that known failure | medium | Sonnet | [x] |

### Phase 2 tasks

| Step | Content | Complexity | Model | Done |
| --- | --- | --- | --- | --- |
| 2.0 | Route grammar: which view state is in the URL, its defaults and its fallbacks. Written in [route-grammar.md](route-grammar.md) | high | Opus | [x] |
| 2.1 | Pure route module (`parse`, `format`) from that grammar, with property tests | low | setup8 | [x] |
| 2.2 | The shell reads and writes the route; Back works; the last route is stored and restored | high | Opus | [x] |
| 2.3 | The same tests in the VS Code webview harness; the extension restores the route from saved state | medium | Sonnet | [x] |
| 2.4 | A Back button in the extension panel's header, shown only where the host has no browser Back (owner decision, 2026-12-10) | medium | Sonnet | [x] |

What task 2.0 found in the code, which changes the later tasks:

- **Session URLs need the provider.** Session ids are unique only within a provider, so the grammar adds a `provider` query parameter (default `vscode`). The form `#/analyze/session/<id>/turn/3` from the Decisions table still parses.
- **Task 2.2 overlaps phase 3 step 3.4.** Dashboard filters live inside `InsightsDashboard` and five tab components today, so putting them in the route means lifting that state. Task 2.2 covers mode, provider, session, view, turn, inspector and the dashboard tab; the dashboard filters and selections join the route when the dashboard is extracted in phase 3. Replay options also wait for phase 3: wiring them needs the replay hook made controlled. `routes/wired-route.ts` states in one place what the shell wires today.
- **The VS Code webview loses the hash.** The panel has `retainContextWhenHidden: false`, so the page reloads each time the panel is shown again. The stored last route does the restoring there (task 2.3).
- **Back in the VS Code webview.** VS Code gives a webview no Back button and Alt+Left is its own Go Back, so the panel has its own Back button over the in-memory history (task 2.4). The history restarts when the panel is hidden and shown, so the button is disabled until the user navigates again.
- **"Open Learn mode" relies on the app starting in Learn.** With a stored route it must navigate explicitly (task 2.3).
- **"No view is stored today"** holds for navigation only: six UI preferences are stored, and the active provider is stored by the server.

### Phase 3 tasks

One pull request per feature, each guarded by its baseline in `packages/web/src/baselines/`.

| Step | Feature | Complexity | Model | Done |
| --- | --- | --- | --- | --- |
| 3.1 | Session turns. The first extraction sets the container, hooks and presentation pattern, and the in-memory transport and route | high | Opus | [x] |
| 3.2 | Session tool audit | medium | Sonnet | [x] |
| 3.3 | All-sessions rollup | medium | Sonnet | [x] |
| 3.4 | Dashboard, six tabs | high | Opus | [x] |
| 3.5 | Savings | medium | Sonnet | [x] |
| 3.6 | Replay | medium | Sonnet | [x] |
| 3.7 | Inspectors | medium | Sonnet | [x] |
| 3.8 | Settings | medium | Sonnet | [x] |
| 3.8b | Learn simulation (vendor picker, Vendors tab, scenario comparison). Not one of the eight views, but the shell cannot pass the size check with it in `App.tsx` (found in 3.1) | medium | Sonnet | [x] |
| 3.9 | Size check: the shell stays under 200 lines and imports no feature internals | low | setup8 | [x] |

The pattern from 3.1 is in `docs/architecture-reference.md` §4.2.2: a feature folder holds containers, hooks, pure rules and presentation components; it reads the route through `useRouteControl` and the server through `useApiClient`; its baseline runs against the folder alone on an in-memory route and transport. `features/import-rule.test.ts` covers every feature folder, and `App.size.test.ts` ratchets `App.tsx` down with each extraction (941 lines before 3.1, 781 after).

### Phase 4 tasks

| Step | Content | Complexity | Model | Done |
| --- | --- | --- | --- | --- |
| 4.1a | `packages/charts-core`: the chart model, the missing-data model and the table data | high | Opus | [x] |
| 4.1b-1 | Ticks and the linear scale as pure functions (spec: `charts-core.md` §6.1, §6.2) | low | setup8 | [x] |
| 4.1b-2 | Band scale, label thinning and period buckets as pure functions (§6.3, §6.4, §6.6) | low | setup8 | [x] |
| 4.1c | Make the new modules the default scale kit and delete the provisional one; redraw the package diagram | low | Sonnet | [x] |
| 4.2 | Renderer contract test: hatched gap for unknown, table twin exposed | medium | Sonnet | [x] |
| 4.3a | Port the simple web charts one at a time: columns over time first, then stacked columns, horizontal bars, sparkline, replay bars | medium | Sonnet | [x] |
| 4.3b | Port the cost time chart (columns, lines, compact, reference line) and the waterfall | high | Opus | [x] |
| 4.4 | Replace the eight chat-view charts with thin renderers and delete the duplicates | medium | Sonnet | [x] |
| 4.5 | Bundle-size test for the chat-view file. Met by the existing `packages/mcp-apps/test/bundle-size.test.ts`: 1.2 MiB uncompressed, the budget the owner set on 2026-11-07; the file is about 0.83 MiB after the chart ports | low | Haiku | [x] |

The design from 4.1a is in [charts-core.md](charts-core.md): seven chart models cover the 37 charts of the register, §6 is the spec for 4.1b, §7 lists the visible changes the single missing-data rule causes, and §8 the open owner decisions. Local model record: task 4.1b-1 took two setup8 runs. The first wrote code that passed every acceptance test but was stopped by the time limit on a spelling tool its sandbox lacks, which counts as a failure; the second passed. Task 4.1b-2 passed on its first run.

### Phase 6 tasks

The router pattern from 6.1a: each feature is a transport-neutral class in `packages/server/src/services/api/<feature>/`, and `ApiService` stays the one facade that delegates to it. "Each feature's server code is in one folder" means this router folder; the domain services stay under `services/`, because the MCP tools use them too. `api-structure.test.ts` enforces the import rule and ratchets the size of `api-service.ts` down with each split. Routers 6.1b-04 to 6.1b-14 were split one commit each on one branch and merged as one pull request: three parallel pull requests on the same file (6.1b-01 to 6.1b-03) cost more in merge conflicts than they saved. `api-service.ts` went from 689 to 318 lines and now holds only the dependency interface, re-exports, the constructor and delegations.

| Step | Content | Complexity | Model | Done |
| --- | --- | --- | --- | --- |
| 6.1a | Split the first router out of `api-service.ts` and set the pattern | high | Opus | [x] |
| 6.1b-01 | Split the `log-providers` router | low | Sonnet | [x] |
| 6.1b-02 | Split the `product` router | low | Sonnet | [x] |
| 6.1b-03 | Split the `learn` router | low | Sonnet | [x] |
| 6.1b-04 | Split the `audit` router | low | Sonnet | [x] |
| 6.1b-05 | Split the `insights` router | low | Sonnet | [x] |
| 6.1b-06 | Split the `allowance` router | low | Sonnet | [x] |
| 6.1b-07 | Split the `price-book` router | low | Sonnet | [x] |
| 6.1b-08 | Split the `projects` router | medium | Sonnet | [x] |
| 6.1b-09 | Split the `settings` router | medium | Sonnet | [x] |
| 6.1b-10 | Split the `estimates` router | low | Sonnet | [x] |
| 6.1b-11 | Split the `statements` router | medium | Sonnet | [x] |
| 6.1b-12 | Split the `replay` router | medium | Sonnet | [x] |
| 6.1b-13 | Split the `savings` router | medium | Sonnet | [x] |
| 6.1b-14 | Split the `cost-analysis` router | medium | Sonnet | [x] |
| 6.2a | Cache key and eviction for parsed sessions (path, size, modified time) as a pure module | low | setup8 | [x] |
| 6.2b | Wire the cache into the providers, with a test that edits a log and expects fresh data; tighten the regression guard | high | Opus | [x] |
| 6.3 | Per-round usage in the turn inspector payload, for every log source | high | Opus | [x] |

### Phase 7 tasks

| Step | Content | Complexity | Model | Done |
| --- | --- | --- | --- | --- |
| 7.1 | Short architecture overview with current diagrams | medium | Sonnet | [x] |
| 7.2 | One decision record per row of the Decisions table | low | Haiku | [x] |
| 7.3 | Move step-by-step history into docs/history.md | low | Haiku | [x] |

## Risks and rollback

| Risk                                                          | Phase  | How it is contained                                                                                                              | Rollback                                                               |
|---------------------------------------------------------------|--------|----------------------------------------------------------------------------------------------------------------------------------|------------------------------------------------------------------------|
| Moving state out of `App.tsx` breaks a view in a way tests miss | 3      | One feature per pull request, guarded by its baseline test from phase 0                                                          | Revert that one pull request; other features are untouched             |
| Routes behave differently in the VS Code webview              | 2      | The route model is pure and tested without a browser; the webview only stores and restores a string                              | Keep the stored-state path as the fallback, which is today's behavior |
| A ported chart looks different from the one it replaces       | 4      | Port one chart at a time and compare it with the old one on the same fixture before deleting the old                             | The old chart stays until its replacement is accepted                  |
| The chat-view file grows past what hosts accept               | 4      | A bundle-size test with an agreed budget                                                                                         | Keep that chart's old implementation and revisit the core's size       |
| Shared packages become a dumping ground                       | 1, 4   | `ui-kit` holds only tokens, primitives and formatters; `charts-core` holds no React and no styles; the dependency test enforces both | Move the offending module back to the feature that owns it             |
| Feature work collides with the refactor                       | 2 to 4 | Small pull requests merged often; re-exports keep old import paths working during the move                                       | Pause the phase; nothing is left half-moved between pull requests      |
| Caching serves stale data                                     | 6      | Only added if the budget is missed; keyed by path, size and modified time; a test edits a log and expects fresh data             | Turn the cache off behind a setting                                    |
| Effort is spent without visible change                        | all    | Phases 2 and 4 each deliver something users see: URLs and Back, then consistent charts with tables                               | Stop after any phase; each leaves the app working                      |

## Out of scope and open questions

Out of scope: new features, a change of framework or language, a database, multi-user support, and any change to the log parsers' behavior.

Open questions:

- [x] Is server speed a real problem? Yes at 2000 sessions: on the CI machine the Sessions list takes 1.4 s against a 1 s target and each dashboard call 7.7 s against 2 s. Caching (phase 6 step 2) is planned work (decided 9 December 2026).

- [x] Which dashboard tabs does the VS Code extension turn on? Overview, Cost over time and Compare, with Savings as its own Analyze view; Project, Billing and the Projects editor are off there. The owner keeps that split (decided 2026-12-09, [route-grammar.md](route-grammar.md) §10).

- [x] Should the extension panel get a visible Back control? Yes: a Back button in the panel's header, disabled when there is nothing to go back to (decided 2026-12-10, task 2.4). "Open Learn mode" leaves a panel that is already in Learn alone (decided the same day).

- [x] What size budget do the chat hosts impose on a view file? 1.2 MiB uncompressed, the existing budget in `packages/mcp-apps/test/bundle-size.test.ts`.

- [ ] Should the standalone app keep hash routes, or move to paths later? Hash routes are enough for both hosts today.

- [ ] Who reviews the phase 3 pull requests? They touch every view, so one consistent reviewer helps.

- [x] Does the per-round usage in phase 6 exist in every log source? No. The inspector shows token counts and AI Credits per round where the log records them (Copilot Agent Host sessions), "per-round usage unknown" where a source has none, and no priced cost per round (decided 2026-12-10, [migration.md](design-system/migration.md) step 16).

- [x] Where does the waterfall chart go? It stays in web as a known failure of the dependency test until phase 4 (decided 9 December 2026).

- [x] Does the dependency test judge e2e, test and configuration files? No: it judges `src` and `package.json` only, so the e2e support files and the Vite plugin that `mcp-apps` shares with web stay where they are (decided 9 December 2026).

- [x] Is the undeclared `cli` to server import fixed in phase 0? No: it is a known failure, fixed in its own later pull request (decided 9 December 2026).

- [x] Do numbers follow the system locale, and does the chat views' "Analyse" button keep its spelling? <!-- codespell:ignore analyse --> Number formatting follows the system locale as a feature, and tests pin a locale. The button keeps its spelling as a literal label, exempt from the US spelling rule (decided 2026-12-10, [decision 0011](../../decisions/0011-locale-numbers-and-analyse-label.md)).
