# VS Code UI automation of the manual checks

**Last changed:** 2026-12-16 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Status: **merged to `main` (#117, #121, #127; later specs #139, #157,
#172); T15 and Q2 closed by the owner's decision D4, 2026-11-11: the job is required and runs in the release workflow (step 10.17 G1, #202)**; §6 records
what was built and learned, §6.9 the suite and its CI record as of
2026-11-11. Extends
[vscode-extension.md](vscode-extension.md) step 10.9 (integration suite,
manual checks) and step 10.11 (UI check). Automates the rows of
[vscode-extension-manual-checks.md](vscode-extension-manual-checks.md)
§1-§2 that need a real VS Code window, with
[`wdio-vscode-service`](https://github.com/webdriverio-community/wdio-vscode-service)
(WebdriverIO) on Linux under `xvfb-run`.

Today three layers exist:

| Layer | Runs | Reaches | Can't reach |
|---|---|---|---|
| Unit tests (vitest) | `npm test` | Pure code, jsdom | A real VS Code, CSS layout |
| Integration suite (`@vscode/test-cli` 0.0.15 + `@vscode/test-electron` 3.1.0, mocha 12) | `npm run test:integration`, `xvfb-run` in CI | VS Code API, the extension's internal test-hook commands, the MCP server over stdio | Anything rendered: the webview's DOM, tree rows, editor tabs, focus, themes |
| UI check (Playwright 1.64.1, Chromium) | `npm run test:ui` | The real `media/` build with the real `MessageDispatcher`/`ApiService`, VS Code theme variables faked in a page | VS Code's own chrome: iframes, workbench focus, real theme switching, editor tabs, side bar |

The new layer drives the real workbench and the real webview together.

## 1. Goal and non-goals

**Goal:** turn the §1-§2 checks below into a repeatable suite that runs in
CI on every PR, so the owner's per-release manual run shrinks to what no
automation can do.

| Check | Assertion | Deterministic |
|---|---|---|
| 1.5 Large session | Fixture session with 150 turns. Open it with `aiCreditsAnalyzer.openSession`. Assert 151 rows in the turns table (header included), `first-render`/`data-ready` marks under the §3.5 budget (`evaluateBudgets`, from `aiCreditsAnalyzer.internal.perfMarks`), and selecting a turn updates the Explanation within a generous CI bound (500 ms, actual time logged). No horizontal overflow at the panel's width. | Yes, except the interaction time: logged, bound loose. |
| 1.6 Cancel / retry | A new test hook holds the host's reply to `getInsights` (or `getAuditRollup` for the tool audit). Open the dashboard, assert the skeleton (`data-testid="async-skeleton"`) shows Cancel, press it, assert "Loading cancelled" with Retry, release the hold, press Retry, assert the dashboard renders. | Yes, with the hold hook (task T4). Without it, the load is too fast to catch. |
| 1.7 Keyboard only | No mouse calls. Focus the Sessions view by command, Down/Enter opens a session, focus moves into the panel (`workbench.action.focusActiveEditorGroup`), Tab walks every focusable element and each shows a visible focus style (outline or box-shadow not `none`), Enter opens the column chooser, Escape closes it and focus returns to Columns, arrow keys move the system prompt diagram's selection, "View as table" toggles `aria-pressed`. | Yes. Focus crossing the workbench/webview iframe boundary is the risky part (§5). |
| 1.8 High contrast | Set `workbench.colorTheme` to `Default High Contrast`, then `Default High Contrast Light`. In the webview, assert the body class (`vscode-high-contrast`, `vscode-high-contrast-light`) and run the UI check's contrast judge (`scripts/ui-check/contrast.mts`, `judge.mts`) on the real rendered page: every text at WCAG AA on its painted ground, selection and focus outlines present. "Charts still distinguishable" is not asserted; a screenshot per theme is kept as a CI artifact. | Text, selection, focus: yes. Charts: no (screenshot only). |
| 1.9 Narrow panel | Close the side bar, set the window size so the webview's `innerWidth` is 640 then 360 px (± 8). Assert the layout class (`layoutFor`: 2x2 KPIs, view select, priority columns, details drawer) and `document.documentElement.scrollWidth <= clientWidth`. VS Code's minimum window width (unverified, about 400 px) may force 360 px through an editor split instead of the window size. | Yes. |
| 1.10 Theme and font | Switch to `Default Light Modern`, assert the body class and a themed colour (`--vscode-editor-background`) change in the webview. Set `editor.fontSize` to 20, assert `--vscode-editor-font-size` is `20px` in the webview. **Finding to confirm:** `theme-vscode.css` sizes text from `--vscode-font-size` (the workbench size), not `--vscode-editor-font-size`, so the panel may not follow `editor.fontSize`. The test pins whichever behaviour the owner chooses (§5, Q4). | Yes. |
| 1.11 System prompt read-only | Open the fixture session with a system prompt, System prompt tab → open in editor (the `openTextDocument` host command). Assert, through `executeWorkbench`, the active editor's URI scheme is `ai-credits-analyzer-doc` (`READ_ONLY_DOCUMENT_SCHEME`), a typed key leaves `isDirty` false and the text unchanged, and select-all + copy puts the prompt on the clipboard (`vscode.env.clipboard.readText()`). | Yes. Clipboard under xvfb needs an X selection owner; to confirm in the spike. |
| 1.13 Learn view | Through the side bar page objects: open the Learn view, click a scenario, assert the panel is in Learn mode with no scenario list in the panel and full width; click another, assert it changed; click a session in Sessions, assert Analyze mode. | Yes. |
| 2.1, 2.2, 2.6 MCP setting | Toggle `aiCreditsAnalyzer.mcp.enabled` in User settings. Assert VS Code's own server list (*MCP: List Servers* quick pick) shows no `ai-credits-analyzer` when off, shows it when on, and its tool list has the 21 tools (20 before Phase 16 SR19, 19 before Phase 12 A13, 17 before step 14.5, 9 before step 15.13); off again, it's gone. The integration suite already asserts the provider level (`internal.mcpServerDefinitions`, 21 tools over stdio); this adds the workbench UI. Whether VS Code core lists extension-provided servers without Copilot Chat installed is unverified (spike T0). | Yes, if the list works without Copilot Chat. |
| 2.5 Restricted Mode | A workspace folder whose `.vscode/settings.json` sets the setting `true`, user setting off, workspace trust **on** (wdio-vscode-service disables it by default). Assert no server while untrusted, trust the folder through the trust editor, assert the server appears. | Yes, if trust can be re-enabled (§2, F8). |
| 1.12 Uninstall | Not in the first cut. The service only runs the extension from `extensionPath` as a development extension, which can't be uninstalled. Feasible only by installing the VSIX into the extensions dir, running `code --uninstall-extension`, relaunching and asserting no AI Credits Analyzer UI and an unchanged `settings.json`. Optional task T14. | Yes, if done. |

**Stays manual:**
- 1.1-1.4: need a fresh profile with Copilot Chat signed in and real
  chats; 1.2/1.3 parts are covered by unit tests and the Setup view's
  model.
- 2.3, 2.4: Copilot agent mode answering questions needs a signed-in
  Copilot and a live model; not deterministic.
- §3 Remote-SSH/WSL/Dev Container (D6).
- README/listing review (10.10) and the §4 screenshots (the suite keeps
  failure screenshots, not listing-quality ones).
- 1.8's "charts still distinguishable" judgement.

**Non-goals:** replacing the integration suite or the UI check (both stay;
the new suite reuses their fixtures and judges); Windows/macOS runs;
testing Copilot Chat itself; a VS Code web (`vscode.dev`) run.

## 2. Feasibility facts

Verified against the repo (2026-11-03, `main` at `1e6fc43`) and the
`wdio-vscode-service@8.0.0` package contents:

- **F1 Webview reachability.** The service's `WebView` page object finds
  `iframe.webview.ready`, switches into it, then into `#active-frame`
  (two nested frames); `workbench.getAllWebviews()` and
  `getWebviewByTitle(title)` list them. `webview.close()` returns to the
  workbench. The panel's title is `AI Credits Analyzer` (`TITLE` in
  `panel/analyzer-panel.ts`), its view type `aiCreditsAnalyzer.panel`.
- **F2 Test mode and test hooks.** The service launches VS Code with
  `--extensionDevelopmentPath` and its own `--extensionTestsPath` (a proxy
  that serves `browser.executeWorkbench`). VS Code should then run the
  extension in `ExtensionMode.Test`, so the internal commands in
  `diagnostics/test-hooks.ts` (`perfMarks`, `rpcTrace`, `sessionsTree`,
  `mcpServerDefinitions`, `resetDiagnostics`) are reachable through
  `executeWorkbench((vscode) => vscode.commands.executeCommand(...))`.
  Unverified at runtime: the spike's first assertion.
- **F3 Fixture user data.** The service sets `--user-data-dir` to
  `<storagePath>/settings` and, at session start, **overwrites**
  `<storagePath>/settings/User/settings.json` with its defaults plus the
  `userSettings` capability. So: seed the Copilot stores into
  `<storagePath>/settings` before launch (in `wdio.conf.mts`), and pass
  the fixture's `USER_SETTINGS` (`scripts/integration-fixture.mts`) as
  `userSettings`, not as a file. Overriding `userDataDir` through
  `vscodeArgs` would also work (they're spread last) but loses the
  service's proxy-port setting, which breaks `executeWorkbench`.
- **F4 Fixture sources to reuse.** `createIntegrationFixture`
  (200 Copilot Chat sessions, one with a debug log),
  `seedUiCheckFixture` in `scripts/ui-check/webview-harness.mts` (adds a
  system prompt and the Agent Host stores via `writeCopilotCliAgentHostStores`),
  `COPILOT_CLI_FIXTURE_HOME`/`COPILOT_CLI_FIXTURE_SESSION_IDS`
  (`packages/server/src/test-support/copilot-cli-fixtures.ts`). Missing: a
  session with 100+ turns for 1.5 (task T1).
- **F5 Isolation from the developer's data.** The extension derives every
  Copilot Chat and Agent Host path from `context.globalStorageUri`
  (`platform/vscode-user-data-dir.ts`, `copilot-log-paths.ts`), so
  `--user-data-dir` isolates them. The Copilot CLI event log (10.14) is
  read from `COPILOT_HOME`, else `~/.copilot`
  (`create-vscode-provider.ts`): the config must set `COPILOT_HOME` to
  `COPILOT_CLI_FIXTURE_HOME` in the launcher's environment (inherited by
  chromedriver and VS Code; to confirm in the spike), and a guard test
  asserts the Sessions view shows exactly the fixture's session count.
- **F6 Copilot Chat absent.** The service passes `--disable-extensions`
  and a fresh extensions dir, so Copilot Chat is not installed. The config
  check then reports `copilot-chat-unavailable` (severity `required`,
  `config-check.ts`), and the status bar says setup is needed. The
  integration suite runs the same way and still lists the seeded
  sessions, so listing doesn't depend on it. Tests treat that warning as
  the expected baseline.
- **F7 Network and telemetry.** `USER_SETTINGS` already sets
  `telemetry.telemetryLevel: off`, `update.mode: none`,
  `extensions.autoCheckUpdates: false`; the service adds
  `--disable-updates`, `--skip-welcome`, `--skip-release-notes`. Network
  is still needed once per VS Code version: the service downloads VS Code
  from `update.code.visualstudio.com` and the matching chromedriver
  (Chrome for Testing), cached under `cachePath` (default
  `./.wdio-vscode-service`). The dev container can't download VS Code
  (10.9 notes), so the suite runs in CI and on the owner's machine only.
- **F8 Workspace trust.** The service passes `--disable-workspace-trust`
  and sets `security.workspace.trust.enabled: false`. `vscodeArgs`
  `{ disableWorkspaceTrust: false }` would produce
  `--disable-workspace-trust=false` (`getValueSuffix`); whether VS Code
  reads that as off is unverified. 2.5 needs its own capability with
  trust on.
- **F9 Stable vs Insiders.** `browserVersion` takes `stable`, `insiders`
  or an exact version. Page-object locators ship for versions up to
  `1.123.0` plus `insiders`; any stable 1.143+ falls back to the 1.123
  locators (`getLocators`). D9 says tests run on stable; the owner's
  machine has only Insiders (manual-checks run log). Pin an exact stable
  `x.y.0` in CI: open issue #157 reports chromedriver lookup 404s on
  patch releases (e.g. 1.122.1).
- **F10 Headless.** No headless Electron; `xvfb-run -a` as the
  integration suite already does in `ci.yml` and
  `release-extension.yml`. The service starts VS Code maximised
  (`window.newWindowDimensions: maximized`); xvfb's default screen is
  1280x1024x24 unless `-s "-screen 0 1600x1000x24"` is given.
- **F11 Timeouts and flakiness.** The integration suite waits up to 30 s
  for a webview under xvfb (`WAIT_MS`), and its first CI run took 3 s for
  7 tests after start-up. The service's VS Code proxy defaults are 5 min
  to connect and 60 s per command. Use `waitUntil` on DOM or test-hook
  state, never fixed sleeps; one retry per spec file (`specFileRetries: 1`)
  only after the owner's flake measurement (T15).
- **F12 Selectors.** The web app mostly exposes accessible names (the UI
  check uses `getByRole`), plus a few `data-testid`s
  (`async-skeleton`, `inspector-columns`, `advice-dialog-backdrop`).
  WebdriverIO's `aria/` selector covers roles and names; add a
  `data-testid` only where no accessible name exists.

**Tool status** (npm registry and GitHub, 2026-11-03):

| | wdio-vscode-service | Playwright `_electron` | vscode-extension-tester (ExTester) |
|---|---|---|---|
| Latest | 8.0.0 (2026-06-19); last commit 2026-06-19 | 1.64.1 already a devDependency | 8.28.1 (2026-10-05) |
| Driver | WebdriverIO, peer `webdriverio ^9` (9.33.0 current); wdio 10.0.0 (2026-10-05) not supported yet | Playwright, CDP | selenium-webdriver, mocha |
| Node | `>=18`; `@wdio/mocha-framework` 9.33 needs Node 22 `>=22.23.4` | Same as today | `>=22` |
| Workbench page objects | Yes (activity bar, side bar views, editors, settings, notifications, webviews), locators to 1.123 + insiders | None; VS Code's own smoke tests drive the workbench with Playwright (from memory, unverified here) | Yes, maintained for current stable |
| VS Code API from tests | `executeWorkbench` | None built in | None built in |
| Extension mode | Development extension in Test mode (test hooks usable) | Any: dev path, or a VSIX in the extensions dir | Installs a VSIX: production mode, no test hooks; makes 1.12 feasible |
| New devDependencies | wdio cli/runner/mocha/reporter, the service (fastify 4, `@vscode/test-electron` ^2.4, a second VS Code download cache) | None | selenium-webdriver, ExTester |
| Health signals | 54 open issues; open PRs unmerged since June-August: #165 (fastify and downloader security bumps), #171 (camelCase `extensionDevelopmentPath`, reported on Windows), #172 (`@vscode/test-electron` 3.1); #157 chromedriver 404 on patch releases | Microsoft-maintained; `_electron` marked experimental | Red Hat, monthly releases |

**Recommendation:** run the spike (T0) with `wdio-vscode-service@8.0.0`
pinned to `webdriverio@9.33.x`, because `executeWorkbench` plus Test mode
lets the suite read the existing test hooks and change settings without
UI scripting, and its page objects cover the side bar and editor tabs.
Its maintenance is thin (no merged commit since June, security bumps
pending, locators 20 minor versions behind stable), so the go/no-go is
strict: if the spike needs a patched service, fails on the pinned stable,
or adds a high/critical `npm audit` advisory the owner won't accept, switch
to **Playwright `_electron`** with the VS Code binary that
`@vscode/test-electron` already downloads (no new dependencies; settings
and test hooks reached through a small bridge extension or `settings.json`
writes). ExTester is the second fallback only if 1.12 becomes a
requirement.

## 3. Architecture

The tree below is the plan. The suite as built (13 spec files, more
support modules, the VSIX and S9 scripts) is listed in §6.9.

```
packages/vscode-extension/
  wdio.conf.mts                 # capabilities, services, fixture seeding, COPILOT_HOME
  test/ui/
    tsconfig.json               # types: node, @wdio/globals, @wdio/mocha-framework, wdio-vscode-service
    specs/
      panel.e2e.ts              # 1.5, 1.6, 1.11
      keyboard.e2e.ts           # 1.7
      layout-theme.e2e.ts       # 1.8, 1.9, 1.10
      views.e2e.ts              # 1.13, Sessions guard (F5)
      mcp.e2e.ts                # 2.1, 2.2, 2.6
      mcp-trust.e2e.ts          # 2.5 (own capability: trust on, a workspace folder)
    support/
      vscode-host.ts            # port: runCommand, setSetting, testHook, clipboard
      analyzer-panel.ts         # page object: webview enter/leave, turns table, tabs, column chooser, async view
      sidebar-views.ts          # page object: Sessions, Learn, Setup trees
      focus-probe.ts            # pure: is a computed style a visible focus indicator
      panel-width.ts            # pure: window size for a target webview width
      *.test.ts                 # vitest for the pure helpers
  scripts/ui-automation/
    ui-fixture.mts              # seeds <storagePath>/settings; returns ids and USER_SETTINGS
    ui-fixture.test.ts
```

- **Config.** One `wdio.conf.mts`: `runner: local`, `framework: mocha`
  (TDD UI, like the integration suite), `maxInstances: 1` (one xvfb
  display, deterministic), `services: [["vscode", { cachePath:
  ".wdio-vscode-service" }]]`, `capabilities: [{ browserName: "vscode",
  browserVersion: <pinned stable>, "wdio:vscodeOptions": { extensionPath,
  storagePath, userSettings: USER_SETTINGS, verboseLogging: false } }]`.
  `mcp-trust.e2e.ts` gets a second capability with a workspace folder and
  trust on, filtered by spec. Screenshots and VS Code logs on failure go
  to `test/ui/out/` (git-ignored, uploaded by CI).
- **Fixture provisioning.** `ui-fixture.mts` composes the existing seeders
  (`createIntegrationFixture`, the system prompt write from
  `seedUiCheckFixture`, `writeCopilotCliAgentHostStores`) and one new
  seeder for a 150-turn session. The config calls it in `onPrepare` with
  a fresh `mkdtemp` root (short path: socket length, as
  `.vscode-test.mjs` notes), sets `process.env.COPILOT_HOME`, and removes
  the root in `onComplete`. Specs read the fixture's ids from an
  environment variable, as the integration suite does
  (`integration-fixture-env.mts`).
- **Build and scripts.** The suite tests the built extension
  (`dist/`, `media/`), like the integration suite.
  `"test:ui:vscode": "wdio run wdio.conf.mts"`, run as
  `npm run build && xvfb-run -a -s "-screen 0 1600x1000x24" npm run test:ui:vscode`.
  Not part of `npm test`; vitest excludes `test/ui/specs/`.
  `.gitignore` adds `packages/vscode-extension/.wdio-vscode-service/` and
  `packages/vscode-extension/test/ui/out/`.
- **CI.** A new `extension-ui` job in `ci.yml`, parallel to `extension`,
  so the existing job's time is unchanged: `npm ci`, build, `actions/cache`
  on `.wdio-vscode-service` keyed by the pinned VS Code version, the
  suite under `xvfb-run`, `upload-artifact` of `test/ui/out/` on failure.
  (Superseded 2026-11-11 by D4: required, and in the release workflow,
  step 10.17 G1.) Informational (`continue-on-error: true`) until T15's flake measurement,
  then required. `release-extension.yml` gets the same step after the
  integration suite once it is required. Actions pinned by SHA as today.
- **Runtime budget.** Each spec file is one VS Code launch (wdio
  default). Target: under 4 min for the job's test step with a warm cache,
  under 10 s per launch after the first; measured in T0.
- **SOLID/CUPID.** `vscode-host.ts` is the one port specs use to reach
  VS Code (commands, settings, test hooks, clipboard); the wdio
  `executeWorkbench` adapter implements it, so a Playwright fallback
  swaps the adapter, not the specs (dependency inversion, Liskov). Page
  objects are per surface (panel, side bar), each with a small interface
  of domain verbs (`openSession(id)`, `turnRows()`, `openColumnChooser()`),
  never raw selectors in specs (single responsibility, interface
  segregation). Pure parts (`focus-probe.ts`, `panel-width.ts`, the reused
  `contrast.mts`/`judge.mts`) are unit-tested and composable. Names follow
  the manual-check vocabulary (domain-based); specs cite the check number
  in each `test` title.

## 4. Tasks

Models: Haiku for mechanical edits, Sonnet for typical work, Opus for
tricky logic. No local model in this repo. Every task: failing test first
(architecture-reference.md §11.4); where only a real VS Code run can test a file
(config, specs, CI YAML), record it as a TDD exception like step 10.9 did.

| # | Task | Cx | Model | Files | Failing test first | Depends | Exit |
|---|---|---|---|---|---|---|---|
| T0 | **Spike** (time-box 1 day): add the wdio devDependencies, a minimal `wdio.conf.mts` and one spec that seeds the integration fixture into `<storagePath>/settings`, runs `aiCreditsAnalyzer.openSession` for the usage session through `executeWorkbench`, enters the panel's webview and reads the "Fix the bug" session's turn row. Also measure: launch time, cache size, `npm audit` delta, Test-mode hooks reachable (F2), `COPILOT_HOME` inherited (F5), clipboard under xvfb (1.11), *MCP: List Servers* without Copilot Chat (2.x), `--disable-workspace-trust=false` (F8), Insiders run once. | high | Opus | `package.json`, `wdio.conf.mts`, `test/ui/specs/spike.e2e.ts`, `test/ui/tsconfig.json` | The spec, red before the config seeds the fixture (no session row) | — | **Go** if: 5/5 green runs under `xvfb-run` locally and in CI on a pinned stable; no patch to the service; launch-to-first-assert under 60 s; `npm audit` delta accepted by the owner. **No-go:** rewrite the spike with Playwright `_electron` + `@vscode/test-electron`'s binary and re-judge; findings written into §2 of this plan. |
| T1 | UI fixture: compose existing seeders, add a 150-turn session with a debug log (server test-support helper if none exists), return ids, turn counts, `USER_SETTINGS`, Copilot home | medium | Sonnet | `scripts/ui-automation/ui-fixture.mts`, `.test.ts`; maybe `packages/server/src/test-support/copilot-session-store.ts` | `ui-fixture.test.ts`: layout under `settings/`, 150 turns read back through `createExtensionApiService` | — (parallel with T0) | vitest green; spike spec passes with it |
| T2 | Productionise config and scripts: `test:ui:vscode`, `.gitignore`, vitest exclude, failure screenshots/logs, fixture env var | low | Haiku | `wdio.conf.mts`, `package.json`, `.gitignore`, `vitest.config.mts` | Spike spec red with fixture env var unset (clear message, like `parseIntegrationFixture`) | T0 go, T1 | `npm run test:ui:vscode` green locally under xvfb |
| T3 | `vscode-host.ts` port + wdio adapter; page objects `analyzer-panel.ts`, `sidebar-views.ts`; pure `focus-probe.ts`, `panel-width.ts` | medium | Sonnet | `test/ui/support/*` | vitest for `focus-probe` and `panel-width`; spike spec rewritten on the page objects, red until they exist | T0 go | vitest green; spike spec green on page objects |
| T4 | Test hook: hold/release host replies per method (`aiCreditsAnalyzer.internal.holdRequests`, `releaseRequests`), a `RequestGate` port injected into `MessageDispatcher`, Test mode only | medium | Sonnet | `src/diagnostics/test-hooks.ts`, `src/rpc/message-dispatcher.ts`, `src/extension.ts`, tests | `test-hooks.test.ts`, `message-dispatcher.test.ts`: a held method doesn't reply until released; manifest and bundle-load tests: not contributed, absent in production | — (parallel) | Unit tests green; integration suite still green |
| T5 | Specs 1.5 and 1.6 | medium | Sonnet | `test/ui/specs/panel.e2e.ts` | Spec red before T4's hook is called (Cancel never seen) | T1, T3, T4 | Green 3/3 under xvfb |
| T6 | Spec 1.7 keyboard only, across the workbench/webview focus boundary | high | Opus | `test/ui/specs/keyboard.e2e.ts` | Spec red against a stub page object whose focus check always fails | T3 | Green 3/3; any real focus bug filed in the manual-checks run log |
| T7 | Specs 1.8 and 1.10: themes, contrast judge in the real webview, `editor.fontSize` | medium | Sonnet | `test/ui/specs/layout-theme.e2e.ts`, a browser-side wrapper around `contrast.mts`/`judge.mts` | Spec red before the theme switch (body class still `vscode-dark`) | T3; Q4 for the font assertion | Green 3/3; screenshots per theme in `test/ui/out/` |
| T8 | Spec 1.9 at 640 and 360 px | medium | Sonnet | `test/ui/specs/layout-theme.e2e.ts` (separate `suite`) | `panel-width.test.ts` red first; spec red before resizing | T3 | Green 3/3 at both widths |
| T9 | Specs 1.11 and 1.13 | medium | Sonnet | `test/ui/specs/panel.e2e.ts` (1.11), `views.e2e.ts` (1.13, Sessions count guard) | Spec red before the system prompt fixture is seeded / before the Learn click | T1, T3 | Green 3/3 |
| T10 | Specs 2.1, 2.2, 2.6 through *MCP: List Servers* | medium | Sonnet | `test/ui/specs/mcp.e2e.ts` | Spec red with the setting on but not yet asserted off-state | T0 (MCP list finding), T3 | Green 3/3, or dropped with a note if T0 shows the list needs Copilot Chat |
| T11 | Spec 2.5 Restricted Mode with trust on | high | Opus | `test/ui/specs/mcp-trust.e2e.ts`, `wdio.conf.mts` (second capability) | Spec red while trust is disabled by the service defaults | T0 (F8 finding), T10 | Green 3/3, or documented as staying manual |
| T12 | CI: `extension-ui` job (cache, `xvfb-run`, artifacts, informational) | low | Haiku | `.github/workflows/ci.yml` | TDD exception (YAML, only a real run tests it) | T2 | Job green on the PR |
| T13 | Docs: mark automated rows in the manual-checks doc ("automated: `<spec>`; manual only when red"), 10.16 status and tests count in `vscode-extension.md`, `architecture-reference.md` testing section, this plan's status | low | Haiku | `docs/plans/vscode-extension-manual-checks.md`, `docs/plans/vscode-extension.md`, `docs/architecture-reference.md`, this file | n/a (docs) | T5-T12 | Docs match the merged suite; no CHANGELOG entry (no user-visible change) |
| T14 | Optional: 1.12 uninstall via VSIX install, `code --uninstall-extension`, relaunch | medium | Sonnet | `test/ui/specs/uninstall.e2e.ts` or a script | Spec red before the uninstall step | T0, owner's Q5 | Green, or stays manual |
| T15 | **Owner:** run the job 10 times on `main` (flake rate), run the same checks by hand once in VS Code and compare, decide required vs informational and whether the release workflow runs it | low | Owner | — | — | T12 | Flake rate recorded here; manual-checks doc updated; `continue-on-error` removed or kept by decision |

Parallel groups: {T0, T1, T4} first; after T0 go and T3: {T5, T6, T7, T8,
T9, T10} in separate files (T7 and T8 share a file: separate `suite`
blocks, or run them sequentially); then {T11, T12}; T13 last; T15 after
merge.

**Exit criterion (step 10.16):** the `extension-ui` job runs 1.5-1.11,
1.13, 2.1, 2.2 and 2.6 (plus 2.5 if T11 lands) green in CI on a pinned
stable VS Code, the manual-checks doc lists only the checks in §1 "Stays
manual", and the owner's comparison run (T15) found no check the suite
passes but a human fails.

## 5. Risks and open questions

**Risks:**
- **R1 Service maintenance.** No merged commit since 2026-06-19; security
  bumps (#165) and a `@vscode/test-electron` 3.1 bump (#172) wait;
  wdio 10 is out. Mitigation: pin exact versions, keep specs behind
  `vscode-host.ts` and page objects so a Playwright `_electron` adapter
  can replace it.
- **R2 Locator drift.** Stable 1.143+ uses the 1.123 locators. Mitigation:
  prefer commands and `executeWorkbench` over workbench clicks; the
  webview frame selectors haven't changed since 1.37.
- **R3 Two VS Code downloads in CI** (`.vscode-test/` and
  `.wdio-vscode-service/`, about 150 MB each, size unverified).
  Mitigation: cache both; or point `wdio:vscodeOptions.binary` at the
  `@vscode/test-electron` download (chromedriver matching then unverified).
- **R4 Flakiness** from focus across iframes (1.7), window sizing under
  xvfb (1.9) and timing (1.5). Mitigation: state-based waits, loose time
  bounds with logged actuals, informational job first.
- **R5 Test-only production code.** T4 adds a hook to the shipped bundle
  (registered only in Test mode, like the existing hooks).

**Open questions for the owner:**
1. **Q1 Dependency weight:** accept about five wdio devDependencies plus
   the service (and its transitive fastify 4) for this, or go straight to
   Playwright `_electron` with no new dependencies?
2. **Q2 CI time and gating:** a separate parallel job, informational for
   how long before it's required? Run it in `release-extension.yml` too?
   Answered 2026-11-11 (D4): required on PRs and in `release-extension.yml`.
3. **Q3 Stable vs Insiders:** pin stable in CI (D9) and run Insiders only
   locally (the owner's machine has no stable), or add a nightly
   Insiders job to catch the next VS Code early?
4. **Q4 `editor.fontSize`:** should the panel follow `editor.fontSize`
   (it uses the workbench `--vscode-font-size` today), or should check
   1.10 change to the workbench font?
5. **Q5 Uninstall (1.12):** keep manual, or worth a VSIX-based test
   (T14)?
6. **Q6 Hold hook (T4):** acceptable to add another Test-mode-only hook
   to the shipped bundle for 1.6?

## 6. What was built (2026-11-04, branch `worktree-agent-a096a711cedd6f415`)

Built with the recommended path: `wdio-vscode-service@8.0.0`, run against
pinned stable VS Code 1.150.0 (bumped from 1.146.0, 2026-12-15) under `xvfb-run -a -s "-screen 0 1600x1000x24"`.
The spike (T0) went **go**: no patch to the service was needed, and the
whole suite (6 spec files, one VS Code start per file) takes about 35 s
with a warm download cache. The `npm audit` delta is the
owner decision (Q1, 2026-11-04): accepted, no switch to Playwright. 19 advisories before (2 high), 50 after (19
high; fastify, `@fastify/static`, `find-my-way`, `serialize-javascript`,
`basic-ftp`, `extract-zip` via the service and wdio), all in dev
dependencies that never ship.

### 6.1 Automated, and what stays manual

| Check | Spec | Notes |
|---|---|---|
| 1.5 | `panel.e2e.ts` | 150-turn session: 151 rows with the header, `first-render` about 100 ms and `data-ready` about 130 ms against the 1 s budget, selecting a turn about 10 ms against a 500 ms bound, no sideways overflow |
| 1.6 | `panel.e2e.ts` | The new `holdRequests`/`releaseRequests` hooks hold `getInsights`; Cancel, "Loading cancelled", Retry, dashboard |
| 1.7 | `keyboard.e2e.ts` | Down/Enter in the Sessions tree, Tab walk with a visible focus indicator on every stop, column chooser Enter/Escape and focus return, Readable/Raw/Icicle radios by arrow keys, arrow keys inside the diagram, View as table `aria-pressed` |
| 1.8 | `layout-theme.e2e.ts` | Both High Contrast themes: the UI check's probe and judge on the real page (zero findings), focus outline, selected row. Screenshots in `test/ui/out/`. Since G7 also the chart-mark rule in four themes (below) |
| 1.9 | `layout-theme.e2e.ts` | 640 px gives `medium`, 360 px gives `narrow` (view `<select>`, no radio group); no sideways scroll once the setup banner is dismissed; the banner itself fits 360 and 320 px |
| 1.10 | `layout-theme.e2e.ts` | Light theme changes the body class and `--vscode-editor-background`; `editor.fontSize` reaches the webview as a variable that nothing uses (Q4, decided 2026-11-04: the panel follows the workbench font; the spec pins it) |
| 1.11 | `panel.e2e.ts` | `ai-credits-analyzer-doc` scheme, a typed key leaves it clean, copy puts the prompt on the clipboard (the clipboard works under xvfb) |
| 1.13 | `views.e2e.ts` | Learn scenario, another, then a session; plus the Sessions count guard (F5) |
| Between turns | `subagent-credits.e2e.ts` | Main launch: the Sessions tooltip of an Agent Host session whose background subagent runs spent AI Credits between turns has the line "incl. 2.00 AI Credits between turns" and the reason text; a session without such spend has neither. Seeded by `betweenTurnsSession` in `ui-fixture.mts` (the web e2e fixture's session, dated 60 days back so no other spec's figures move; checked by `ui-fixture-between-turns.test.ts`) |
| 13.8 | `learn-vendors.e2e.ts` | Phase 13 step 13.8 (#139): Learn scenario 15 simulated on Anthropic, OpenAI and xAI models; each turn's cache outcome matches [learn-rule-register.md](../learn-rule-register.md) (image turns a partial hit on Anthropic, "unknown" on the others). **Manual:** that the wording and layout read well |
| Phase 14 (R1) | `r1-replay.e2e.ts` | Phase 14 step 14.7, main launch: the Agent Host usage-records session replayed on two models (strip total and one Simulated group each), Compare models with both and one measured model, and the replay through the probe and judge in Dark Modern, Light Modern and High Contrast |
| 1.14 (S9) | `s9-group-by-repository.e2e.ts` | Phase 15 step 15.14: its own `s9` launch with `workspacePath` on a seeded git folder (`scripts/ui-automation/s9-fixture.mts`): Group by repository's rows, the status bar's text and accessible name against `S9_EXPECTED` (checked by `s9-fixture.test.ts`), and the Cost over time tab through the probe and judge in Dark Modern, Light Modern and High Contrast |
| 2.1, 2.2, 2.6 | `mcp.e2e.ts` | VS Code's own *MCP: List Servers* (`workbench.mcp.listServer`) lists the server without Copilot Chat installed. The 21 tools stay the integration suite's |
| 2.5 | `mcp-trust.e2e.ts` | Own capability: Workspace Trust on, a folder whose settings enable the server; untrusted gives no server, the Trust button in the Workspace Trust editor gives one |

**Still manual:** §3 (remote), §4 and the README review, none of which
gates a release (D2). 1.8's chart judgement (the judge's chart-mark rule,
below), 2.1's *Configure Tools* wording in Copilot Chat and 1.14 on a real
git folder (§7 items 5 and 6) and Copilot agent mode itself (2.3, 2.4, and a
real chat for 1.4, §7) are automated since step 10.17 G7. 1.1-1.4 and 1.12 were automated in a second pass
(§6.6, over fixtures); 2.3 and 2.4 only at tool level, in the integration
suite. 2.2's "21 tools" is asserted by the integration suite, not here.

### 6.2 Deviations from the plan, and facts it got wrong or left open

- **Versions.** `webdriverio@9.33.0` and `@wdio/cli@9.33.0` don't exist;
  everything wdio is pinned to 9.33.1 (exact, in `package.json`), except
  `@wdio/mocha-framework`, bumped to 10.1.0 with `serialize-javascript`
  (#119).
- **F2, F5, F8 verified.** The Test-mode hooks are reachable through
  `executeWorkbench`; `COPILOT_HOME` set in the config reaches VS Code (the
  Sessions guard checks it); `vscodeArgs: { disableWorkspaceTrust: false }`
  plus `security.workspace.trust.enabled: true` in `userSettings` does turn
  Workspace Trust on. The service's default `startupPrompt` is replaced by
  `never`.
- **2.x without Copilot Chat works** (the T0 question): core VS Code lists
  extension-provided MCP servers.
- **Webview frames (new, R4).** Under xvfb the workbench produces frames
  only when asked (about 2 s after), so `ResizeObserver` never ran after a
  resize and the responsive layout never switched. `PanelView.requestFrame()`
  takes a screenshot, which forces one; the config also passes
  `--disable-renderer-backgrounding` and the occlusion flags. Any spec that
  waits for resize-driven UI must poll with it.
- **Resizing (1.9).** The driver can't resize Electron's window
  (`Browser.getWindowForTarget` is missing) and VS Code's minimum is about
  400 px, so the panel's width is set through `vscode.setEditorLayout`, with
  a pure `nextGroupFraction` nudging the group's share until the webview
  measures the target (`panel-width.ts`). The plan's `windowWidthFor` and
  window sizing were dropped.
- **Focus (1.7, 1.8).** `document.hasFocus()` stays false without a window
  manager although keys reach the page, so `focusIntoPanel` runs
  `workbench.action.focusActiveEditorGroup` until a Tab moves focus off the
  body.
- **Start-up Welcome tab.** On a fresh user-data dir VS Code opens a
  Welcome tab (the Get Started walkthrough) a moment after start-up, later
  on a slow machine. It took the editor group and the keyboard focus from the
  keyboard specs. Seeding the extension's `walkthroughOffered` flag into
  `state.vscdb` did **not** stop it (tried, removed), so
  `VscodeHost.waitForExtension()` waits for the tab, once per launch, when an
  earlier launch on the same user-data dir hasn't recorded the offer
  (`walkthrough-state.ts`, unit-tested), then closes all editors. Doing this on
  every call (a spec's `setup` runs it per test) closed the panel a test had
  just opened and failed `1.11` every time; the once-per-launch guard fixed it.
- **Fixture.** The seeded Copilot workspace storage names the fixture's own
  folder in a `workspace.json` (a unit-tested guess at VS Code's storage
  cleaner; the cleaner was never observed deleting it, so the file is
  precautionary).
- **Flake record (this machine, Linux, 24 cores).** Before the two fixes
  above, the first run after a pause of a minute or two failed 1-3 specs in
  about half the batches (slow starts: 2-3 min instead of 35 s); warm runs
  passed. After them: 6 of 6 plain runs and 1 of 1 run beside 24 busy loops
  passed (35 s and 62 s). The owner's 10-run measurement (T15) still decides
  gating, and a cold CI runner is the case not measured here.
- **No `actions/cache` for the second download.** Only the wdio download is
  cached (`.wdio-vscode-service`, keyed on a hash of `wdio.conf.mts` and
  `scripts/ui-automation/vscode-version.mts`, where `PINNED_VSCODE_VERSION`
  lives, 1.145.0); the integration suite's `.vscode-test/` is unchanged.
- **T14 (1.12)** was built in the second pass (§6.6).
- **Failure artefacts:** an `afterTest` hook saves a screenshot per failing
  test into `test/ui/out/`, which the CI job uploads.

### 6.3 Findings for the owner

- **1.9 bug (fixed).** With Copilot Chat missing the config warning banner
  was wider than a 360 px panel (elements reached 404-511 px), so the page
  scrolled sideways: the flex children had no `min-width: 0`, the long
  setting ids could not break, and Dismiss/fix buttons could not wrap.
  `ConfigWarningBanner` now wraps; `1.9 the config warning banner fits a 360
  px panel` (and 320 px) runs on a fresh panel, and the UI check's
  `config-banner` scenario covers 320-1600 px in every theme.
- **1.10 / Q4.** Confirmed: the panel ignores `editor.fontSize`; the spec
  pins that.
- **CI is informational** (`continue-on-error: true`) until T15.

### 6.4 Task status

| Task | Status |
|---|---|
| T0 | Done, **go**; audit delta accepted (Q1) |
| T1 | Done (`scripts/ui-automation/ui-fixture.mts`, 8 tests) |
| T2 | Done |
| T3 | Done (`vscode-host.ts`, `analyzer-panel.ts`, `sidebar-views.ts`, `keyboard.ts`, `mcp-server-list.ts`; `focus-probe.ts` and `panel-width.ts` unit-tested) |
| T4 | Done (`request-gate.ts`, dispatcher option, two hooks; unit, manifest and bundle-load tests) |
| T5-T11 | Done, see 6.1 |
| T12 | Done, informational |
| T13 | Done |
| T14 | Done in the second pass (#121, §6.6); Q5 answered by doing it |
| T15 | Closed by owner decision D4, 2026-11-11 (step 10.17) |

### 6.5 First CI run (PR #117) and the fix

On the cold runner 14 of 18 tests passed; both 1.7 tests, 1.5 and 1.11
failed. The Tab walk showed a `View` select and a `Details` button, i.e. the
narrow layout, with no `Columns` button, no `Turn 120` text and no `System
prompt` radio (all wide-layout parts). The cause is the frame problem of §6.2:
the layout follows the width through a `ResizeObserver`, which runs only in a
painted frame, and a runner without GPU or window manager paints none by
itself, so a panel measured while small stays narrow. Locally frames came
early enough. Fixes: `AnalyzerPanel.openSession` now forces frames until
`data-layout` equals `layoutFor(width)` (`settleLayout`), and the Chat side
bar is closed at start-up so the panel's room doesn't depend on the runner.
Not reproduced locally (screen sizes of 1280x800 and 1600x1000, and 24 busy
loops, all passed before and after), so the cause is inferred from the log.

### 6.6 Second pass: checks 1.1-1.4, 1.12, 2.3, 2.4 and §3 (branch `feat/ui-automation-remaining`, #121)

Feasibility, decided by trying each (VS Code 1.145.0, Linux, xvfb):

| Check | Verdict | How, and what it does not prove |
|---|---|---|
| 1.1 | Automated, partly | `first-run.e2e.ts`, a bare user-data dir: the `Welcome` tab with the analyzer's walkthrough opens, no notification about it, icon and "setup needed" show. **Not automated:** "didn't reopen after a second reload". A reload ends the wdio session (the proxy lives in the extension host), and a quit-and-relaunch cannot stand in: under the driver VS Code keeps global state in memory (its log says "Creating shared storage database at ':memory:'"; no `state.vscdb` appeared within 30 s of a quit, in 3 of 3 attempts after an earlier pass that was timing luck), so the second launch always reopens the tab. The logic is covered by `WalkthroughOffer`'s unit tests. Not proven either: a VSIX installed in a *new profile*. |
| 1.2 | Automated, partly | Both halves: Copilot Chat off (`first-run`: `copilot-chat-unavailable`, Fix opens the Extensions view on the id) and Copilot Chat on (`copilot-available`: Fix opens the Settings editor on exactly the setting). `settings.json` is compared before and after each click. |
| 1.3 | Automated | `first-run.e2e.ts`: welcome text, "Open Learn mode", 17 scenario rows (the other views collapsed, as the tree is virtualised), Setup warnings. |
| 1.4 | Automated over a fixture session; real chat opt-in only (§7) | `copilot-available.e2e.ts`. A real Copilot chat needs a signed-in account and a model: not available here. |
| 1.12 | Automated | `uninstall-installed.e2e.ts` + `uninstall-after.e2e.ts`: `vsce package` builds the VSIX, VS Code's own CLI installs it into the launch's extensions dir, VS Code loads it as a user would (no Test-mode hooks), `workbench.extensions.uninstallExtension` removes it, and a relaunch on the profile shows nothing of it; `settings.json` is byte-identical across the uninstall. Not proven: the Extensions view's button and its reload prompt, and Marketplace installs. 3/3 green, about 3 s each launch. |
| 2.3, 2.4 | Partly (tool level) | The integration suite starts the MCP server as VS Code does and calls `list_sessions`, `get_session_cost`, `list_log_providers` and `list_sessions` with `provider: "claude-code"`. Copilot choosing and calling the tools needs Copilot: manual, or §7. |
| §3 | **Not automated** | Investigated, not faked: Remote-SSH and Dev Containers are Marketplace-only, closed-source Microsoft extensions that need an ssh or container host and a server download; WSL needs Windows. `sshd` and Docker exist on this machine and `code serve-web` exists in the CLI (its `--help` ran; it was not started), but `serve-web` only separates the extension host from the UI: it proves neither the remote layouts (R3) nor where Copilot Chat stores sessions on a remote, so a pass would not show D6. Stays manual. |

New facts and the decisions they forced:

- **The Copilot Chat in VS Code 1.145 is built in** (`resources/app/extensions/copilot`, 0.73.0), and **off** in a fresh profile ("disabled globally by the user"), which is why F6's `copilot-chat-unavailable` baseline holds. `workbench.extensions.action.enableAll` turns it on without a restart, even under the service's `--disable-extensions`; the analyzer then sees `GitHub.copilot-chat` and its real settings. So no stand-in extension was needed (one with the same id is skipped "in favour of the builtin"). Signed in or not, it is real Copilot Chat code: once enabled it writes logs into `COPILOT_HOME`, so the fixture now hands out a **copy** of the Copilot CLI fixture home under its own root (before, a run leaked a `logs/` folder into `packages/server/fixtures/`).
- **wdio loads `wdio.conf.mts` in the launcher and in every worker.** The first-pass config seeded fresh fixtures in each worker, so specs read directories VS Code was not running on (any spec comparing files on disk read a copy; `walkthroughAlreadyOffered` always saw nothing). Only the launcher seeds now and passes its root and fixtures through the environment.
- **The service rewrites `User/settings.json` at every launch** with its defaults plus `userSettings`, so file comparisons are before/after snapshots, never equality with the fixture.
- **`--disable-extensions` blocks installed extensions.** 1.12 needs one, so `KeepExtensionsLauncher` (unit-tested, `scripts/ui-automation/keep-extensions-service.mts`) points marked launches at a wrapper that drops the flag. wdio's service hooks run in parallel, so it runs from the config's `onWorkerStart`, after the download. A second development extension cannot be added (the service's shim joins repeated `--extensionDevelopmentPath` flags into one comma-joined path), so the 1.12 launch runs an empty stand-in as its development extension (`test/ui/fixtures/empty-extension`) and the analyzer as the installed VSIX.
- The wrapper's launch keeps extensions on, so a spec file's mutations to extension state persist between its two launches; each spec file is still one VS Code start.

Run counts, this machine (24 cores): see §6.7.

### 6.7 Run record of the second pass

Full UI suite (12 spec files in 5 launches, 24 tests plus 1 skipped), this machine, Linux, 24 cores, VS Code 1.145.0 under xvfb:

| Run | Result | Time |
|---|---|---|
| 1-3, plain | 3 of 3 green | 70 s, 71 s, 80 s |
| 4, beside 24 busy loops | green | 164 s |

Every launch starts on a freshly seeded user-data directory (a new profile each run), so "fresh profile" holds for every run; the downloaded VS Code stayed cached. Flake observations: an earlier version of the first-run spec failed under load (an unrelated VS Code notification tripped a zero-notifications assertion, now narrowed to notifications about the walkthrough) and the copilot launch's 30 s status-bar wait was too short under load (now 90 s); no flake since. The 1.1 reopen check was dropped for the reason in §6.6. A cold CI runner is still not measured (T15).

### 6.8 Findings for the owner (second pass)

- **Bug, fixed: a session's AI Credits differed between the Sessions list and its detail.** For the seeded usage session the list (and the Sessions tree, status bar and tooltip numbers built from it) said 9.64735, while the session's detail (the panel's turns, and `get_session_cost` over MCP) said 7.33953. Cause: the session's `main.jsonl` has two `user_message` turns and the session store one `turns` row; the list summed every debug-log turn, the detail only those with a store row. 9.64735 is right: it is the sum of all four `llm_request` records' `copilotUsageNanoAiu`, all billed. Both paths now use `summarizeSessionUsage`, and the detail shows the debug-log turn with its usage and why its text is missing (architecture-reference.md §6.2.2, "Debug-log turns without a store row"). The two repro tests (`ui-fixture-credits.test.ts`, `extension.test.ts`) run again.
- `VscodeHost.waitForExtension` reads the right profile now, but because test mode keeps state in memory it still waits for the Welcome tab on every launch of a profile (as in §6.2).
- Q5 (uninstall): answered by doing it; it was not flaky in 3 consecutive runs.

### 6.9 The suite and its CI record (fact-checked 2026-11-11)

Checked against `main` at `3a2d5d5` and the GitHub Actions logs.

**Default suite** (`npm run test:ui:vscode`, `wdio.conf.mts`): 13 spec
files, 38 tests, in six launch configurations (wdio capabilities), each
with its own seeded user-data dir; one VS Code start per spec file (13
starts); VS Code 1.145.0 pinned:

| Capability | Spec files | Tests | Checks |
|---|---|---|---|
| main | `keyboard`, `layout-theme`, `learn-vendors`, `mcp`, `panel`, `r1-replay`, `views` | 23 | 1.5-1.11, 1.13, 2.1, 2.2, 2.6, 13.8, R1, Sessions guard (F5) |
| first-run (bare user-data dir) | `first-run` | 4 | 1.1 (partly), 1.2, 1.3 |
| copilot (built-in Copilot Chat on, signed out) | `copilot-available` | 2 | 1.2, 1.4 over a fixture |
| trust (Workspace Trust on) | `mcp-trust` | 1 | 2.5 |
| s9 (a seeded git folder open) | `s9-group-by-repository` | 5 | 1.14 (S9) over a fixture |
| uninstall (VSIX installed, extensions on) | `uninstall-installed`, `uninstall-after` | 3 | 1.12 |

wdio's summary line reads, for example, "13 passed, 78 total (17%
completed)": it counts every spec file once per capability (13 × 6) and
the specs a capability filters out as not completed. 13 passed is the whole suite.

**Chart marks (check 1.8, step 10.17 G7).** The probe (`probe.mts`) reports each chart's data marks and `judgeProbe` applies the judge's chart-mark rule (`scripts/ui-check/chart-marks.mts`, unit-tested in `chart-marks.test.ts`): (1) every data mark (bar, line, marker, legend swatch, hatching that carries meaning) reaches 3:1 against the ground it is painted on (WCAG 1.4.11), translucent paints composited first; (2) each pair of neighbouring series in a chart (order of first appearance) is told apart by ONE of: paints 3:1 apart, a different non-colour cue (stroke dash pattern or a fill pattern), or a direct label on both in the chart. A legend alone does not count (it makes the reader match colours), and neither does "View as table"; the threshold is not relaxed for light grounds. `layout-theme.e2e.ts` probes the session's turns, the Dashboard's Overview and the Tool audit in Default High Contrast, High Contrast Light, Dark Modern and Light Modern, failing a view that draws fewer marks than expected (no vacuous pass). Findings: fixed test-first in `packages/web` (`TrendColumns` filled with `--color-accent`, the button background, invisible in High Contrast; the sparkline's hard-coded `#4a7` was 2.9:1 on a light page: both now `--color-series-1`). Also fixed (D11, nothing pinned): the light steps of series 2-5 are darkened to 3:1 or more (`#d4551f`, `#118a60`, `#9c6f00`, `#c2417a`); the token-type series use `--color-series-1`, `-4`, `-3`, `-7`, `-2`; tool-call status colours are the themed `--color-status-success/error/interrupted/denied/unknown` (`#2f7fb0`, `#d6453d`, `#a67400`, `#7a5bb5`, `#767676`, each 3.1-4.8:1 on a light, dark and High Contrast ground, so one value serves all). The cue for series that colour alone cannot separate is a fill pattern (`chart-parts.tsx`: solid, diagonal, dots, cross, horizontal; gradients on HTML bars and legend swatches, an SVG `<pattern>` with a `data-series-fill` tile in the stacked columns): success solid, failed diagonal, interrupted dots, denied cross, unknown lines; stacked token series by position. The probe reads the cue (`background-image`, the pattern id) and the hatching of an SVG tile is judged against its tile. The Cost over time tab draws no mark in the wdio fixtures; the Playwright UI check (`npm run test:ui`) judges it. `npm run test:ui` itself now also reports these chart findings in its many scenarios (the replay and share-of-total bars pass because each is named by its row).

**Opt-in suite** (`npm run test:ui:vscode:copilot`, §7): 2 spec files:
`copilot-agent.e2e.ts` (1.4, 2.3, 2.4 with a real chat) and
`extension-rows.e2e.ts` (G7: 2.1 *Configure Tools*, 2 tests, no chat; 1.14 on
a real git folder, 4 tests, one chat).

**Support modules** (`test/ui/support/`): the `vscode-host.ts` port, page
objects `analyzer-panel.ts`, `sidebar-views.ts`, `mcp-server-list.ts`,
`keyboard.ts`, and pure helpers with vitest tests: `focus-probe`,
`panel-width`, `tree-row`, `walkthrough-state`, `webview-frame`,
`ui-fixture-env`; plus `screenshots.ts` (failure screenshots) and
`ui-fixture-stub.ts`. Fixtures and launch helpers in `scripts/ui-automation/`:
`ui-fixture.mts`, `s9-fixture.mts`, `build-vsix.mts`, `install-vsix.mts`,
`keep-extensions-service.mts`, `vscode-version.mts` (each script with a
vitest test except `build-vsix` and `vscode-version`).

**CI record** (`extension-ui` job in `ci.yml`, `continue-on-error: true`),
every push to `main` from 2026-11-04 (the job's first run) to 2026-11-10:

- 76 of 78 runs green; the job takes about 2.5-3.5 min.
- `2cc4d3f` (#121): 1.4 failed on the session list-vs-detail AI Credits
  bug (§6.8); fixed by the next merge, #122. A real failure, not a flake.
- `92aa2bb` (#160, docs only): S9's Cost over time contrast test in Dark
  Modern failed with `No option "Cost over time" in the panel`; the next
  run passed. The only flake seen: 1 in 78.

This is evidence for T15, not its result: T15 also needs the owner's hand
comparison and the gating decision.

**Gaps found by this check:**
- Fixed 2026-11-11: the CI cache key hashed only `wdio.conf.mts`, but
  `PINNED_VSCODE_VERSION` had moved to
  `scripts/ui-automation/vscode-version.mts`, so a version bump kept the
  old cache key. The key now hashes both files. TDD exception: YAML, only
  a real CI run tests it.
- `release-extension.yml` runs the integration suite and the UI check
  (`test:ui`), not this suite (planned only once the job is required, §3).

## 7. Opt-in real-Copilot suite (owner's machine only)

`npm run test:ui:vscode:copilot` covers checks 1.4, 2.3, 2.4 and 1.14 with a **real signed-in Copilot agent-mode chat**, 2.1's *Configure Tools* wording with the real picker (step 10.17 G7, `extension-rows.e2e.ts`), and since step 10.17 G4 the MCP App views in that chat (A24 §1 and A16 §1, `copilot-views.e2e.ts`). It is **not** part of `test:ui:vscode`, the `extension-ui` job or `npm test`; its specs live in `test/ui/copilot-e2e/` (outside the default spec glob) and its config, `wdio.copilot.conf.mts`, exits 0 with a message unless `COPILOT_E2E=1` and `COPILOT_E2E_USER_DATA_DIR` are set, so CI cannot pick it up. It spends real AI Credits.

**Status: green end to end on VS Code 1.146 (2026-11-11, after the R5 fixes below): 22/22 on `807b250`, every session `claude-haiku-5.5`, gate `PASS`.** First green on 1.145 (step 10.17 G3): On the owner's signed-in test profile, under xvfb, with owner decisions D5 and D6: Copilot ready after 0.7 s, 1.4, 2.3 and 2.4 passed in 27.9 s on `claude-haiku-5.5` (observed log id `claude-haiku-5.5`), gate `PASS` ([release-ui-gate.md](release-ui-gate.md) G3). It needed normal mode (see "Normal mode" below). Pure parts are unit-tested (`copilot-e2e-env.test.ts`, `profile-copy.test.ts`, `profile-seed.test.ts`, `copilot-e2e-settings.test.ts`, `copilot-readiness.test.ts`, `workbench-bridge.test.ts`, and since the 1.146 guards `pre-send-model.test.ts`, `credit-budget.test.ts`, `profile-release.test.ts`); without the env vars it still skips cleanly.

**One-time setup** (the owner):

1. `npm run build` at the repo root.
2. `COPILOT_E2E_USER_DATA_DIR=~/.cache/aica-copilot-e2e/user-data npm run test:ui:vscode:copilot:signin --workspace=packages/vscode-extension`. It opens the pinned VS Code on that throwaway dir, with `--password-store=basic` (what the suite uses, so VS Code can read the sign-in back from the copy). Sign in to GitHub and close the window. Since G3 the suite selects the model itself (`COPILOT_E2E_MODEL`, seeded into the copy), so picking it in the chat is no longer needed.

**Each run:** `COPILOT_E2E=1 COPILOT_E2E_USER_DATA_DIR=<that dir> xvfb-run -a npm run test:ui:vscode:copilot --workspace=packages/vscode-extension` (or on a display). Optional: `COPILOT_E2E_MODEL=gpt-6-luna` (default `claude-haiku-5.5`; the two cost the same, 0.10 in / 0.50 out per 1M tokens), and `COPILOT_E2E_MAX_AI_CREDITS` (default 3, owner decision D12; `0` sends no chat, so the spec files' launches and 2.1 can be checked for free).

**Spending guards (2026-11-11, VS Code 1.146, [release-ui-gate.md](release-ui-gate.md) R5).** The root cause of the 1.146 wrong-model spend: `chat.defaultToCopilotHarness` and `chat.editor.preferCopilotHarness` now default to `true`, so new chats ran in the Agent Host Copilot SDK harness, with its own model pool and without the test agent. The run's settings set both to `false` and `chat.newSession.defaultMode` to `aica-e2e` (an empty chat falls back to that mode whenever the agent list refreshes). On top, every chat goes through `sendToAgent` (`copilot-chat.ts`):

1. **Cap.** It sums what the run's chats have cost so far, from the run log that every spec file appends to (`credit-budget.mts`), and once the sum reaches `COPILOT_E2E_MAX_AI_CREDITS` the test skips unsent: "AI Credits budget exceeded: the run has spent X of COPILOT_E2E_MAX_AI_CREDITS=Y; nothing was sent". The evidence records the reason and the gate refuses the skip. The cap is checked between chats, so a run can pass it by at most one chat.
2. **Model selection.** `workbench.action.chat.newChat`, then `workbench.action.chat.open` with `mode: "aica-e2e"`, `modelSelector: { vendor: "copilot", id: COPILOT_E2E_MODEL }` and the prompt as `isPartialQuery` (in the input, not sent). On 1.146 a new chat can start on another model whatever the seeded `chat.currentLanguageModel.panel` says (seen: Copilot Fusion, GPT-6 Luna, Claude Fable 5); the release run on `5922f21` spent 16.38 AI Credits that way.
3. **Pre-send check.** It waits up to 5 s for the chat input to show the model picker (accessible name `Models, <name>`) on an exact match with Copilot's name or id for `COPILOT_E2E_MODEL`, the `Local` session target and the `aica-e2e` agent (`pre-send-model.mts`). Otherwise it drops the prompt and skips, naming what it saw ("the chat's model picker shows "Claude Fable 5", not claude-haiku-5.5, before sending; nothing was sent"), so a wrong picker, harness or agent costs 0. It sends with a plain `workbench.action.chat.open` and the query, which has no mode of its own and so leaves mode and model as read.
4. **In-flight check.** While the chat runs it reads the run's new Copilot debug logs every 250 ms. If the first `llm_request` names another model, or a Copilot CLI session appears in the run's `COPILOT_HOME` (the SDK harness), it cancels the chat (`workbench.action.chat.cancel`), records the AI Credits logged so far, stops every later chat of the run (a stop marker in the run's temp dir) and skips. A wrong model then costs its first request, not the whole chat (`in-flight-model.mts`). It prints `first logged request after N s: <model> (<debug name>)`.

The after-chat check of the logged model id (item 4 below) stays. 1.14's chat is sent from its suite's `suiteSetup`, so a refusal skips all four 1.14 tests.

**Launch between spec files (2026-11-11).** Every spec file starts its own VS Code on the same profile copy, and VS Code is single-instance per profile: if the previous one is still running, the new one hands over to it and exits, and wdio reports `session not created: Chrome instance exited` (the 1.146 release run, for the views and rows specs). The config's `onWorkerEnd`, which the launcher awaits before the next spec file, waits up to 30 s for every process with the run's `--user-data-dir` to exit, then terminates and kills what is left (`profile-release.mts`), and logs it (`profile released after N s (terminated n, killed n)`).

**Release evidence (step 10.17 G2, [release-ui-gate.md](release-ui-gate.md)).** When the run ends it writes its result as a git note on the commit it started on (`refs/notes/release-ui`: commit, dirty tree, extension and VS Code versions, requested and observed model, each test's state and skip reason, AI Credits), prints the release gate's verdict (`PASS` or `BLOCKED` with each problem) and the push command. It never pushes. Before tagging an `ext-v*` release: run it on a clean, built checkout of the release commit, check with `npm run release:evidence --workspace=packages/vscode-extension`, then `git push origin refs/notes/release-ui`. The release workflow refuses a tag whose commit has no passing note; a skipped required test blocks, whatever the reason.

**What it copies, and deletes afterwards:** only `User/` and `Local State` of that directory into a temp dir (`profile-copy.ts`; never `logs`, caches or crash dumps), refusing a target inside the source. It never reads, parses, prints or commits the sign-in; VS Code reads its own state from the copy. The source is only read.

**What it does:**

0. **Password store fixed (2026-11-11).** The owner's first real run (on `main`) skipped all three tests in 1.2 s with "no GitHub account is signed in", although the copied profile held the sign-in: the sign-in script ran VS Code with `--password-store=basic`, but the suite's `vscodeArgs` never passed it, so the suite's VS Code used the OS keyring (D-Bus is inherited under `xvfb-run`) and couldn't decrypt the secret. Both now take their arguments from `scripts/ui-automation/copilot-vscode-args.mts` (`--password-store=basic` in both, pinned by `copilot-vscode-args.test.ts`). The suite also drops wdio-vscode-service's `--disable-extensions` (the `KeepExtensionsLauncher` wrapper the main suite's uninstall launch uses), so nothing but the built-in state decides whether Copilot Chat loads, and passes `--ozone-platform=x11`: on a Wayland desktop Electron otherwise follows `WAYLAND_DISPLAY` and opens the window on the owner's screen even under `xvfb-run` (it happened during the G2 agent runs). Agents run the suite only as `env -u WAYLAND_DISPLAY xvfb-run -a -s "-screen 0 1600x1000x24" npm run test:ui:vscode:copilot`. With an empty profile, verified: Copilot Chat activates, and the wait gives up after 120 s naming the missing GitHub account and Copilot model.
0. **Normal mode (2026-11-11, G3).** The password-store fix was not enough: the owner's next run waited 120 s and still found no account and no model. wdio-vscode-service always passes `--extensionTestsPath` (its proxy), and with a tests location VS Code 1.145 keeps application storage, shared storage and so the secret store in memory (`useInMemoryStorage: !!extensionTestsLocationURI` in `out/mainImpl.js`; §6.6 saw "shared storage database at ':memory:'"), so the copied sign-in is never read. The suite now overrides that argument with `extensionTestsPath: ""` in `vscodeArgs` (VS Code reads it as unset) and serves `executeWorkbench` from a throwaway bridge extension (`scripts/ui-automation/workbench-bridge.mts`) written into the run's extensions dir, which imports the service's `proxy/index.js` and calls `run(vscode)` on start-up. Consequences, each fixed: `--shared-data-dir` keeps VS Code's shared storage in the run instead of the owner's `~/.vscode-shared`; the analyzer runs in `ExtensionMode.Development`, so it registers its test hooks there only with `AICA_TEST_HOOKS=1`, which the suite's config sets and the extension host inherits (D5); nothing picks the model, so the copy's `User/globalStorage/state.vscdb` is seeded with `chat.currentLanguageModel.panel = copilot/<model>` (`profile-seed.mts`; the owner's profile had the Auto model in the local panel, routed to GPT-6 Luna); and an empty temp folder is opened, because in an empty window Copilot writes its debug logs to `User/globalStorage/github.copilot-chat/debug-logs/`, which the analyzer does not read (a product gap for empty-window chats, reported to the owner). **Tool access (D6):** nothing is auto-approved. The analyzer's MCP tools are annotated read-only, and VS Code 1.145 asks before an MCP tool call only without `readOnlyHint`, so they need no approval; a tool that would ask stalls the chat and fails the test. The chats run in a test-only agent written into the copy, `User/prompts/aica-e2e.agent.md` with `tools: ['ai-credits-analyzer/*']` (`workbench.action.chat.open` with `mode: "aica-e2e"`), MCP discovery from other apps' configs is off (`chat.mcp.discovery.enabled`, every source), and terminal auto approve is off (`copilot-e2e-settings.mts`). The owner's `jcodemunch` server had come from discovery of `~/.copilot/mcp-config.json`.
1. Enables the built-in Copilot Chat, asks it to activate, and **waits for Copilot to be ready** (2026-11-11, owner request: VS Code is signed in, but Copilot needs time after start-up). It polls every 2 s for up to 120 s until a GitHub account is signed in (it counts accounts, nothing else), `GitHub.copilot-chat` is active and `vscode.lm.selectChatModels({ vendor: "copilot" })` returns a model, and prints `Copilot ready after <n> s`; a failed read of the signals is logged once, never counted as "not ready" (the remote body has no nested function: the TypeScript loader's helper for one doesn't exist in VS Code). Only after 120 s does it skip, with a reason naming each part that wasn't ready (recorded in the evidence). The decision is the unit-tested `copilot-readiness.mts`. It then records the sessions already in the Sessions view.
2. 1.4: a new chat in the test-only agent with a fixed prompt ("Reply with the single word: ok"). Waits (polling every 5 s, up to 4 minutes, no sleeps) for a new session with **known AI Credits**, then asserts through the MCP tools (`list_sessions`, `get_session_cost`) that it has at least one turn, AI Credits above 0, and that the status bar shows today's credits.
3. 2.3, 2.4: two more new chats that ask Copilot to call `list_log_providers`, and `list_sessions` with `provider: "claude-code"`; asserts only that the session's tool-call audit (`list_tool_calls`, kind `mcp`) holds a call to that tool. It never asserts on response text.
   **Audit race (2026-11-11):** the release run on `d666a43` read 0 MCP calls in 2.3 once (passed on three earlier runs): a session is listed as soon as its AI Credits are known, before Copilot's debug log holds the MCP call (agent mode first logs its own `manage_todo_list` / `tool_search` steps). 2.3 and 2.4 now poll the audit every 2 s for up to 90 s (`poll-until.mts`, `tool-call-audit.mts`, unit-tested) and on timeout fail naming the tools the audit did hold, of every kind. 1.4 reads only the session's credits and turn count, which are final once credits are known; no race shown, assertions unchanged.
4. **Model check:** before each message the pre-send check above; after each chat it compares the session's model id with `COPILOT_E2E_MODEL` through a normaliser (case, spaces, dots and dashes ignored; a dated suffix is fine). It prints `observed Copilot log id for <model>: <id>` every time, so the owner can add Haiku 5.5's real id to the Copilot log id register (learn-rule-register item 10, where it is only inferred). A different model (not selected, not on the plan, a fallback) **skips** the test with a message naming the model that ran; the spelling never fails a run. The release gate refuses that skip (G2): pick the model and rerun.
5. **2.1, Copilot's Configure Tools (step 10.17 G7, `specs/extension-rows.e2e.ts`).** No message is sent: it costs no AI Credits. It opens agent mode (`workbench.action.chat.open` with `mode: "agent"`) and runs `workbench.action.chat.configureTools`, the command VS Code 1.145 registers for the chat input's tools button (read from `workbench.desktop.main.js`: a quick tree whose buckets are Built-In, then one per MCP server under the server's label, listed even before its tools are read). It reads the tree's rows from the DOM (`.quick-input-widget .monaco-list-row`) and polls, reopening the picker each time because it is built on open. With `aiCreditsAnalyzer.mcp.enabled` off, no row names "AI Credits Analyzer" while the picker still lists Copilot's own tools (10 rows in the first run: so the absence is not an empty picker); with it on, a row does. Not proven: the tools under the server's row. Pure part: none (a DOM read); `ConfigureToolsPicker` is a TDD exception.
6. **1.14, a real git folder (G7).** The suite's workspace is no longer an empty folder: `scripts/ui-automation/git-folder.mts` (unit-tested) makes a real `git init` folder with `origin` = `https://github.com/aica-e2e/demo.git`, a made-up remote that is never contacted. One short chat (the same fixed prompt, the analyzer-only agent, nothing auto-approved) runs there; then: Group Sessions by Repository lists `github.com/aica-e2e/demo` holding the new session, with a known sum above 0 (read by `repository-status.mts`, unit-tested: never `0.00`, never "unknown") that is at least the session's credits; the status bar's accessible name reads "AI Credits today: N in demo, ..." with N at least the session's credits; and the choice survives a window reload. **A reload does not end the session in normal mode** (found by trying it, 2026-11-11): the bridge extension (G3) reconnects from the new extension host, whose process id differs, and the Sessions view still groups by repository without choosing again, so the persistence is tested in the real VS Code and not only through `GlobalStateSessionsGroupingStore`'s unit tests. §6.6's "a reload ends the wdio session" holds for the default suite, where the service's own test runner serves the proxy. Assertions read only the analyzer's tree data and status bar, never the model's text. First run: 0.1800 AI Credits for the one chat.

5. **MCP App views (G4, `copilot-views.e2e.ts`).** Before VS Code starts, the launcher clears the copy's earlier chats (Agent Host catalog, empty-window chats, Copilot Chat's store rows and debug logs) and seeds eight made-up Copilot sessions in two git repositories over 38 days, with known AI Credits (`chat-history-seed.mts`); `COPILOT_HOME` is an empty folder in the run. One chat in the `aica-e2e` agent asks for eight tool calls in one step (`view-prompt.mts`); each renders its view. The spec enters each view (workbench → `.webview-overlay-content > iframe.webview` → `#active-frame[title="MCP App"]`, the overlay that covers the tool call's `.mcp-app-part` placeholder), reads it, drills down and back, switches `workbench.colorTheme` through Light Modern, Dark Modern and both High Contrast themes with the probe and judge in each view, drags the chat's side bar to about 360 px and to its widest (576 px in the suite's window), and checks that the chat never gains a request. Thirteen tests, named after the A24 §1 and A16 §1 rows, all required by the release gate. Details, rows not checkable here and the view bug it found: [release-ui-gate.md](release-ui-gate.md) G4.

6. **Increment 3 views (Phase 12 A33, `copilot-increment3-views.e2e.ts`).** A second views chat, in its own spec file, asks for six calls in one step: `compare_models_for_session` and `replay_session` (U12), `get_price_changes` (U13), `get_session_audit` and `get_audit_rollup` (U4) and `list_sessions` (U5); never `get_statement` or `estimate_cost`, which the extension doesn't serve. The seeder dates each made-up session's debug log at the session's start, so the replay has Copilot prices (they start on 2026-10-01), and gives each session its own 8-character short id (U5 names its buttons by it). The spec finds each view by its kicker, so a model that calls the tools in another order still passes. It checks the views as G4 does (contents, U12's model drill-down and Back by mouse and keyboard, four themes through the probe and judge, 360 px and the widest, the footer), counts "no new chat request" with the analyzer's turn count (VS Code pins the chat's request at the top, so the DOM shows it twice near the first view), and last presses U5's Analyse on one row and records what VS Code did (`analyse-outcome.mts`, unit-tested): on VS Code 1.146 the text lands in the chat input, unsent (`staged`), so the press costs no AI Credits. Eleven tests (`A33 …`), all required by the release gate. Details: [release-ui-gate.md](release-ui-gate.md) G4, "Increment 3 rows (A33)".

**Cost:** three short prompts on a $0.10/$0.50 per million model; the agent's system prompt dominates the cost, not the prompts. Each views chat adds a fraction of an AI Credit (U5's Analyze only stages its text, so it costs nothing), and a whole 33-test run stays well inside the cap. Up to about 2 AI Credits per release run is acceptable (D8), and the run stops sending at `COPILOT_E2E_MAX_AI_CREDITS` (default 3, owner decision D12). Each spec prints what its chats spent (`AI Credits spent by the sessions of this spec`, `... by the views chat`); the release evidence records the sum.

**Owner to do once:** the sign-in step above, then the run command; expected result: 37 tests green (1.4, 2.3, 2.4, the 13 view tests of G4, the two 2.1 and four 1.14 tests of G7, the 11 Increment 3 view tests of A33 and the 4 U18 savings tests of SR21; the last 4 are written but not yet run, so the first run adds a small cost). Anything red: attach the output; a stuck chat usually means a dialog or a confirmation in the window (in normal mode nothing auto-confirms them).

## 8. Demo recordings

The demo scenes record the README GIFs and some docs stills. They are recorders, not checks: they never gate a release, and they are not in CI, `test:ui:vscode` or `npm test`. Plan: [docs-refresh-and-demo-recordings.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/docs-refresh-and-demo-recordings.md).

Commands:

- `npm run demo:record -w packages/vscode-extension`: the free scenes (E1, E3–E8, E10) with made-up data. `-- --spec test/ui/demo/<file>` records one scene.
- `npm run demo:record:copilot -w packages/vscode-extension`: the real-Copilot scenes (E2, E9). Opt-in: set `COPILOT_E2E=1` and `COPILOT_E2E_USER_DATA_DIR` (the signed-in profile from §7), and `COPILOT_E2E_MAX_AI_CREDITS`. A take costs about 0.1–0.3 AI Credits.
- `npm run demo:record -w packages/web`: the standalone app's scenes (W1–W3). Build the web package first.
- `npm run demo:gif -w packages/vscode-extension -- <master> [--trim start,duration] [--out-dir dir]`: turns a master into a GIF.
- Fake-host close-ups F1–F3 (MCP App views in the fake host): `npm run build --workspace=packages/mcp-apps && npm run demo:record --workspace=packages/mcp-apps` (one scene: append `-- f3`). Masters go to `$AICA_DEMO_MASTERS` (default `demo-masters/`); turn one into a GIF with `npm run demo:gif -w packages/vscode-extension -- <master.mp4> [--trim start,dur]`.
- Claude Desktop scenes M1–M7: `npm run demo:record:desktop -w packages/vscode-extension -- M1`. `--dry-run` launches Desktop, reports template scores and sends nothing.
  - Prerequisites: `xdotool`, Xvfb, python3 with OpenCV (`cv2`), and Claude Desktop installed.
  - The signed-in demo profile is `~/.local/share/aica-demo-desktop`; override it with `AICA_DEMO_DESKTOP_PROFILE`.
  - Sign in once on the real desktop with `XDG_CONFIG_HOME=<profile> claude-desktop`, using email sign-in.
  - Each take sends a few messages on the owner's Claude plan.
  - A take whose JSON meta has `retakeNeeded: true` showed a permission prompt: retake it. Pre-approve the tools in the profile first.
  - `AICA_DEMO_DEBUG_DIR` keeps the last frame of a failed take. That frame can show the account, so never commit it.
  - Trim each Desktop GIF to start 1 s before the view appears, at most 25 s.
  - Each take's JSON records the Desktop version. Desktop updates itself and cannot be pinned.
- Terminal scenes (N1): `npm run demo:record:terminal -w packages/vscode-extension -- N1`. `--dry-run` plays the scene without recording and saves a frame at each template wait to `AICA_DEMO_DEBUG_DIR`, to cut templates from.
  - Prerequisites: `xterm`, `xdotool`, Xvfb, `curl`, python3 with OpenCV (`cv2`), and Playwright's Chromium. Build the web package and the CLI first (`npm run build`).
  - The scene runs on its own Xvfb (1600×1000, no window manager). The browser fills the top 1600×700, and a full-width 300 px strip below it holds the two `xterm` windows (Terminal A and B), which share that rect; `xdotool` raises one at a time, so the browser stays in view (D47).
  - `npx agent-cost-analyzer` runs from an `npm pack` tarball of `packages/cli`, installed into an empty folder (D29). `HOME` is a fixture home (`terminal-home.mts` is the one place to switch it).
  - The CLI's own `xdg-open` call hits a wrapper first on the demo `PATH`. It posts the URL to the driver, which opens a throwaway Playwright Chromium (kiosk, fixed clock). The privacy probe reads that page. The browser opens or comes forward about 2 s after the terminal line, so the line stays on screen.
  - Port 5199 must be free; the driver checks first and fails with a clear message.
  - Waits poll `GET /api/health` and template-match the terminal line (`n1-start-line.png`, `n1-already-running.png`; no version in them).
  - The terminal has no DOM: review every frame.

Rules:

- **Frame.** Xvfb at 1600×1000 (`xvfb-run -s "-screen 0 1600x1000x24"`). With no window manager, `scripts/demo/fit-window.py` resizes VS Code to fill it. GIFs stay at 1:1.
- **Masters and stills.** Masters (MP4/WebM and their JSON) go to `demo-masters/`, git-ignored, or to `AICA_DEMO_MASTERS`. Stills go to `demo-masters/stills/`. Copy approved files into `docs/images/` by hand.
- **Stills the scenes produce.** `walkthrough.png` (E1), `sidebar.png` (E6), `savings.png` (E5), `allowance.png` (E7) and `mcp-agent-mode.png` (E9). See [vscode-extension-manual-checks.md](vscode-extension-manual-checks.md) §4.
- **Privacy (Claude Desktop).** A take starts recording after the prompt is sent, and the new-chat screen shows the owner's name. Review every frame before a GIF is committed.
- **Privacy.** Set `DEMO_FORBIDDEN` in the shell, never in a committed file: a comma-separated list of login and email strings (at least 3 characters each). The home path and username are always forbidden. A scene whose text contains a forbidden term fails and deletes its master.
- **GIF budget.** At most 25 s (was 20 s until 2026-11-17), 8 MB, 1:1.
- **Recording stops at the last beat.** The wdio, web and mcp-apps drivers stop ffmpeg right after the last step's pause, then run the end-state checks and the privacy probe (`scripts/demo/record-take.mts`). A failing check deletes the master. The terminal and Desktop routes already stop before their checks.
- **Time of day.** Don't record between 00:00 and 01:15 local time. The fixture's "today" sessions start 12–75 minutes before the run, so they fall on yesterday until then.
- **Where the scenes live.** `test/ui/demo/` (free, VS Code), `test/ui/demo-copilot/` (real Copilot) and `packages/web/e2e/demo/` (standalone app). The shared driver is `test/ui/demo/support/demo-driver.ts`.
