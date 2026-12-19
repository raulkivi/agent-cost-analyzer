# Implementation plan — Gantt

**Last changed:** 2026-12-19 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Timeline of [implementation-plan.md](implementation-plan.md) phases. Percentages are step-based: done phases 100%, minus open owner reviews or manual checks; Phase 14 is 8 of 9 steps, with 14.8's docs written and in the owner's review. Dates are first-commit to merge dates from git history (as of 2026-11-07); not-started phases have no dates and are listed below the chart. The 1.0.0 section has one bar per criterion in [implementation-plan.md](implementation-plan.md#100-release); bars not started start at a placeholder date, 2026-11-16.

```mermaid
%%{init: {
  "theme": "base",
  "themeVariables": {
    "darkMode": true,
    "background": "#0d1117",
    "textColor": "#e6edf3",
    "primaryTextColor": "#e6edf3",
    "lineColor": "#8b949e",
    "sectionBkgColor": "#161b22",
    "sectionBkgColor2": "#1c2129",
    "altSectionBkgColor": "#0d1117",
    "gridColor": "#30363d",
    "excludeBkgColor": "#161b22",
    "todayLineColor": "#f85149",
    "taskBkgColor": "#1f6feb",
    "taskBorderColor": "#58a6ff",
    "taskTextColor": "#ffffff",
    "taskTextLightColor": "#ffffff",
    "taskTextDarkColor": "#ffffff",
    "taskTextOutsideColor": "#e6edf3",
    "doneTaskBkgColor": "#238636",
    "doneTaskBorderColor": "#3fb950",
    "activeTaskBkgColor": "#9e6a03",
    "activeTaskBorderColor": "#d29922",
    "critBkgColor": "#da3633",
    "critBorderColor": "#f85149"
  }
}}%%
gantt
    title Agent Cost Analyzer — implementation phases
    dateFormat YYYY-MM-DD
    axisFormat %m-%d

    section Foundation
    0 Repo scaffolding (100%)               :done, p0, 2026-08-08, 1d
    1 Domain model (100%)                   :done, p1, 2026-08-08, 1d
    2 Learn mode (100%)                     :done, p2, 2026-08-08, 1d
    3 Analyze structural data (100%)        :done, p3, 2026-08-08, 1d
    4 main.jsonl enrichment (100%)          :done, p4, 2026-08-08, 1d
    5 Startup config check (100%)           :done, p5, 2026-08-08, 1d
    6 Analyze-only extras (100%)            :done, p6, 2026-08-08, 1d
    7 Visualization polish (100%)           :done, p7, 2026-08-08, 1d
    8 Industry design system (100%)         :done, p8, 2026-08-08, 1d

    section Log providers
    9 Providers and mitmproxy (100%)        :done, p9, 2026-08-09, 2d
    9.5 Turn inspector (100%)               :done, p95, 2026-08-10, 1d
    9.6 pi provider (100%)                  :done, p96, 2026-09-02, 1d
    9.7 Vendor pi logger (100%)             :done, p97, 2026-09-03, 1d
    9.8 pi logger sidecar (100%)            :done, p98, 2026-09-04, 1d
    9.9 Claude Code provider (100%)         :done, p99, 2026-09-09, 1d
    11 pi generated fixtures (100%) :done, p11, 2026-11-14, 1d

    section Audit and insights
    9.10 Tool-call audit and MCP (100%)     :done, p910, 2026-10-09, 1d
    9.11 Insights dashboard (100%)          :done, p911, 2026-10-12, 1d
    9.12 MCP tools v2 (100%)                :done, p912, 2026-10-12, 1d

    section VS Code extension
    10.0-10.12 Extension build (100%)      :done, p10a, 2026-10-24, 2d
    10.9/10.10 closed by owner decision (100%) :done, p10ar, 2026-11-14, 1d
    10.13-10.15 Agent Host sessions (100%)  :done, p10b, 2026-10-28, 6d
    10.16 UI automation (100%)             :done, p10c, 2026-11-04, 2d
    10.17 Release UI gate (100%)           :done, p10d, after p10c, 1d
    10.18 Copilot empty-window sessions (100%) :done, p10e, 2026-11-11, 1d
    10.19 Classic subagent AI Credits (100%) :done, p10f, 2026-11-12, 2d
    10.21 Monthly allowance gauge (100%)   :done, p10g, 2026-11-12, 2d
    10.22 Extension demo recordings (100%)  :done, p10h, 2026-11-13, 3d
    10.23 Claude Desktop demo recordings (100%) :done, p10i, 2026-11-14, 1d
    10.24 Demo recordings for 1.0 (100%)  :done, p10j, after c9, 3d

    section Simulation and replay
    13 Vendor-aware Learn simulation (100%) :done, p13, 2026-11-04, 4d
    13.8 owner review (100%)               :done, p13r, after p13, 1d
    14.0-14.7 replay core, API, mock-ups, UI (89%) :done, p14, 2026-11-07, 1d
    14.8 docs written, owner review (11%)  :active, p14r, after p14, 1d

    section MCP Apps
    12 MVP A0-A16: foundations, server, views U1-U3, packaging, review, docs, owner checks (47%) :done, p12a, 2026-11-07, 2d
    12 Increments 2 and 3 (19 of 19 tasks) :done, p12b, after p12a, 1d
    12 MCP SDK 2 migration M0-M6 (100%) :done, p12c, 2026-11-12, 1d

    section Cost
    15 Cost by repository and project (95%) :done, p15, 2026-11-05, 3d
    15.15 owner docs review (50%)         :active, p15r, after p15, 1d

    section Savings
    16 Savings report (100%, 23 of 23 tasks)     :done, p16, 2026-11-12, 3d

    section UI density
    17 Dense ledger UI (100%, 14 of 14 tasks) :done, p17, 2026-11-14, 5d

    section MCP client setup
    18 MCP client setup (96%, 22 of 23 tasks) :active, p18, 2026-11-18, 3d

    section Ledger v2
    Ledger v2 phase 0 guardrails (100%, 6 of 6 pull requests) :done, lv0, 2026-12-09, 1d
    Ledger v2 phase 1 shared UI package (100%, 7 of 7 pull requests) :done, lv1, 2026-12-09, 2d
    Ledger v2 phase 2 routes (100%, 5 of 5 tasks) :done, lv2, 2026-12-09, 3d
    Ledger v2 phase 3 feature split (100%, 10 of 10 tasks) :done, lv3, 2026-12-10, 4d
    Ledger v2 phase 4 chart core (100%, 9 of 9 tasks) :done, lv4, 2026-12-10, 5d
    Ledger v2 phase 5 design tokens (100%, 18 of 18 steps) :done, lv5, 2026-12-10, 6d
    Ledger v2 phase 6 server (100%, 18 of 18 tasks) :done, lv6, 2026-12-10, 5d
    Ledger v2 phase 7 documentation (100%, 3 of 3 tasks) :done, lv7, 2026-12-10, 3d

    section 1.0.0
    C1 Phase 10 closed (100%)                 :done, c1, 2026-11-14, 1d
    C2 Phase 11 pi generated fixtures (100%) :done, c2, 2026-11-14, 1d
    C3 Phase 14 real-data check (100%)        :done, c3, 2026-11-14, 1d
    C4 Phase 15 real-data check (100%)        :done, c4, 2026-11-14, 1d
    C5 Savings Increment 2 finished (100%)    :done, c5, 2026-11-14, 1d
    C6 U5 and U2 Added to chat (100%)         :done, c6, 2026-11-14, 1d
    C7 Desktop prompts, R4 accepted (100%)    :done, c7, 2026-11-14, 1d
    C8 npm package (100%)                     :done, c8, 2026-11-15, 1d
    C9 MA13 allowance (100%)                 :done, c9, 2026-11-15, 2d
    C10 Step 10.20 audit (100%)                :done, c10, 2026-11-15, 2d
    C11 Savings Incr. 3 (100%)                :done, c11, 2026-11-15, 2d
    C12 Release tag ruleset (100%)            :done, c12, 2026-11-14, 1d
    C13 Open VSX trusted publishing (100%)    :done, c13, 2026-11-15, 1d
    C14 User price label, 5.10 (100%)         :done, c14, 2026-11-14, 1d
    C15 Claude Code subagents (100%)          :done, c15, 2026-11-15, 3d
    C16 VS Code install read, VB1 (100%)     :done, c16, 2026-11-14, 1d
    1.0.0 both products (released 2026-11-18) :done, milestone, r100, after c1 c2 c3 c4 c5 c6 c7 c8 c9 c10 c11 c12 c13 c14 c15 c16, 0d

    section Releases
    App v0.3.0-alpha :milestone, r0, 2026-08-09, 0d
    App v0.4.0-alpha :milestone, r1, 2026-08-10, 0d
    App v0.5.0-alpha :milestone, r2, 2026-09-04, 0d
    App v0.6.0-alpha :milestone, r3, 2026-09-09, 0d
    App v0.7.0-alpha :milestone, r4, 2026-09-09, 0d
    App v0.8.0-alpha :milestone, r5, 2026-10-12, 0d
    App v0.9.0-alpha :milestone, r6, 2026-10-24, 0d
    Extension 0.1.0 :milestone, r7, 2026-11-03, 0d
    Extension 0.2.0 :milestone, r8, 2026-11-06, 0d
    Extension 0.2.1 :milestone, r9, 2026-11-06, 0d
    Extension 0.4.0, App v0.10.0 :milestone, r10, 2026-11-10, 0d
    Extension 0.5.0 pre-release :milestone, r11, 2026-11-10, 0d
    Extension 0.6.0, App v0.11.0 :milestone, r12, 2026-11-11, 0d
    Extension 0.8.0, App v0.12.0 :milestone, r13, 2026-11-12, 0d
    Extension 0.10.0, App v0.13.0 :milestone, r14, 2026-11-12, 0d
    Extension 0.12.0, App v0.14.0 :milestone, r15, 2026-11-14, 0d
    Extension 0.14.0, App v0.15.0 :milestone, r16, 2026-11-15, 0d
    App v0.16.0 on npm :milestone, r17, 2026-11-15, 0d
    Extension 1.0.0, App 1.0.0 :milestone, r18, 2026-11-18, 0d
    App 1.1.0, App 1.2.0 :milestone, r19, 2026-11-19, 0d
```

## Open items

- Release in preparation (2026-12-18): app 1.3.0 and extension 1.2.0 (stable channel), carrying Ledger v2 (the design system, the shared UI and chart packages, URLs for views, the Display panel, the Paper and High contrast themes), per-round usage in `get_turn` and US spelling in UI and tool text. The extension requires VS Code 1.150 (PR #589). Before tagging: the app dry run, the owner's real-data check (log readers and pricing changed since app 1.2.0) and the owner's real-Copilot suite on the bump's merge commit. The owner pushes the tags `app-v1.3.0` and `ext-v1.2.0`. Added 2026-12-16: Agent Host sessions also bill the AI Credits their running total holds beyond their turns (spend between turns, owner's decisions 2026-12-16); the change is in. Added 2026-12-18: the real-data check found defects in the tool audit, the savings report, subagent attribution, the line reader and the period rule of the cost tools, fixed in PRs #591 to #599; the changelogs carry the release date 2026-12-18. On `b9083220` the eight real-data suites ran one at a time: 79 of 80 tests pass, and the one failure is the read-only fingerprint of `~/.claude.json`, which a running Claude Code session rewrites (the app's own settings folder was unchanged). The owner signs off that output; the app dry run and the real-Copilot suite run on the commit to be tagged. Added 2026-12-18 (PRs #600 to #602 and #604): the release also carries the GitHub Copilot price table of 2026-12-18, Gemini 4's documented cache rules in Learn mode and in replay, Learn scenario 19 (an MCP server connecting with Claude Code tool search) and the vendors' retirement dates in the Anthropic API and Gemini API price books; their changelog lines are in the 1.3.0 and 1.2.0 sections. The commit to be tagged is the merge commit of the PR that moved those lines. Pricing changed after `b9083220`, so the real-data check runs again on that commit. Added 2026-12-19: app 1.3.0 stays on `c830066b` (dry run passed; real-data check 77 of 80, signed off by the owner); the owner pushes `app-v1.3.0` there. The real-Copilot suite was blocked there: its chart check took the bars of one series for separate series, and the Context overhead bar's parts were under 3:1 apart (fixed in PR #617, which also runs the check over the chat views in the `mcp-apps-e2e` job). Extension 1.2.0 is therefore released from a later commit, the merge commit of the PR that dated its changelog 2026-12-19, and also carries PRs #606 to #611 and #613 to #617; the real-Copilot suite ran again on that commit (`8f85cb87`) and was blocked on one test: the check, now reading `data-series`, judged the Replay chart's open diamonds by their ground-colored fill. PR #619 judges such a mark by its stroke and extends the free chart-marks spec to every chat view the two paid theme tests judge. It changes the check only, so its merge commit is the one to tag for the extension, and the suite runs once more there. That run passed on `32abe49e` (37 of 37) and its evidence note is pushed, but the release workflow refused the tag `ext-v1.2.0`: VS Code 1.151 had become stable and D9 needs `engines.vscode` `^1.151.0`. Nothing was published and the tag was deleted. PR #620 requires VS Code 1.151 and pins the UI tests to 1.151.1; its merge commit is the one to tag, after the suite passes there. App 1.3.0 was tagged on `c830066b` on 2026-12-19. The app's lines for those PRs stay under `[Unreleased]` for app 1.4.0.
- Done after app 1.3.0 (owner decision 2026-12-18): the session cache's detail tier is weighed by the estimated heap of the built sessions instead of source bytes (512 MiB standalone, 128 MiB in the extension), the Claude Code run-summary cache holds one full listing, and subagent transcript lines that are not model responses are skipped. On a large log folder a repeat all-sessions request takes a few seconds instead of about 40; a first request stays close to the MCP client's 60-second limit. Cost answers now use a cost-only read (2026-12-18): the first request takes about 24 seconds on the largest real log folder. Still open: a cost-only read for VS Code sessions, or parsing Claude Code logs off the main thread, to shorten it further; cached cost rows stay out of scope. Detail: [plans/ledger-v2/session-cache.md](plans/ledger-v2/session-cache.md) §12.
- Released 2026-11-19: app 1.1.0 (npm and GitHub, 23:27 UTC; Phase 18 Increment 1, tag `app-v1.1.0` on `39ccdac8`) and app 1.2.0 (npm, GitHub with the `.mcpb` bundle, and the MCP Registry, 23:48 UTC; Phase 18 Increments 2 and 3, tag `app-v1.2.0` on `b9d51db5`, bump PR #460). npm took a few minutes to serve each version, so the 1.2.0 MCP Registry job failed until it was rerun; PR #461 makes the job wait for npm. The extension stays at 1.0.0.
- Phase 18 (MCP client setup for the standalone app, 96%, 22 of 23 tasks): plan approved 2026-11-18 in an owner interview (D1-D12). Increment 1: `mcp config`, `mcp install`, `mcp uninstall` and `mcp status` for Claude Code, Claude Desktop, Cursor, VS Code, Codex and Gemini CLI, in its own app minor release; Increment 2: a "Connect an agent" web panel; Increment 3: MCP Registry, `.mcpb` bundle and Claude Code plugin. No npm install script. MC0 spike, MC1 (launch spec and client snippets, PR #431), MC2 (safe JSON config store, PR #432), MC19 (`mcpName`, PR #430), MC3 (client targets, PR #434), MC4 (VS Code, Codex and Gemini, PR #436), MC5 (`mcp` setup commands, PR #437), MC6 (start-up hint, PR #435) and MC7 (Linux tarball smoke, PR #439) done 2026-11-18. MC8 (real-client check, PR #440, owner sign-off 2026-11-18) and MC9 (docs and Increment 1 review, PR #441) done. MC20 (VS Code Insiders, PR #443) and MC21 (review findings R5, R6, PR #444) done 2026-11-18: Increment 1 complete, released in app 1.1.0 (tag `app-v1.1.0` on `39ccdac8`, Increment 1 only, owner 2026-11-19). Increment 2: MC10 boards approved 2026-11-19 (PR #446); MC11 (`GET /api/mcp/setup`, PR #451) and MC12 (Connect an agent panel, PR #452) done 2026-11-19. Increment 3: MC14 (MCP Registry publish, PR #448), MC15 (`.mcpb` bundle, PR #450) and MC16 (Claude Code plugin, PR #447) done 2026-11-19. MC13 (panel Playwright spec, PR #455) and MC17 (Increment 3 docs, PR #454) done 2026-11-19. Increments 2 and 3 released in app 1.2.0 on 2026-11-19 (tag `app-v1.2.0` on `b9d51db5`, bump PR #460). MC18 done 2026-11-20: the owner installed 1.2.0 through `mcp install`, the plugin, the bundle and the Registry. Next: MC22. MC22 added 2026-11-20: VS Code's MCP search reads GitHub's MCP Registry, which does not list the server; the User Guide gives a settings workaround until it is listed. GitHub's list is curated: the owner asks `partnerships@github.com` to include the server (plan §3.3). Testing is Linux only (owner 2026-11-18, D13). Plan: [mcp-client-setup.md](plans/mcp-client-setup.md).
- Phase 11 (pi provider against real pi sessions, 100%, closed by the owner 2026-11-17; C2): V13's manual capture is replaced by automated generation (owner 2026-11-14). `npm run fixtures:generate-pi` drives the owner's pi 1.5.2 with the local model through four scenarios (linear with a 310 s idle gap, compaction, `context_edit` recovery, fork; full run 7.5 minutes), redacts the sessions and their sidecar records and commits them to `packages/server/fixtures/pi-agent/generated/`; CI reads the committed files. V14 found and fixed raw `context_edit` and compaction entries in the turn inspector and marks omitted attempts; usage is unchanged. Known limitations, accepted by the owner 2026-11-17: `/fork` copies the parent's entries, so usage counts twice across both files (owner never forks); `/tree` branching cannot be scripted. Plan: [implementation-plan.md](implementation-plan.md) Phase 11, [providers/pi-provider.md](providers/pi-provider.md#generating-pi-fixtures).

- Released 2026-11-16: app 0.16.1 (npm and GitHub, 00:43 UTC) with the first `agent-cost-analyser` alias version (0.16.0, npm 00:42 UTC; https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/npm-package.md NP15, D3 amended by the owner 2026-11-15) and the npm docs worded for the published package. <!-- codespell:ignore analyser -->
- Released 2026-11-15: app 0.16.0 (npm and GitHub, 22:31 UTC), the first version on npm: `npx agent-cost-analyzer`. Published from `release-app.yml` through npm trusted publishing with SLSA v1 provenance (run 43768131439, tag `app-v0.16.0` on `2a2cf59e`); the first attempt stopped at the maintainer check before publishing (a stdin read raced `npm view`, fixed in PR #345, tag moved). It carries the npm package (C8), Savings Increment 3 V24-V26 and the MA13, 10.20 and C15 groundwork merged since 0.15.0. The placeholders `0.0.0` and `0.0.0-stage` are deprecated.
- Released 2026-11-15: extension 0.14.0 (VS Code Marketplace, Open VSX and GitHub, 02:36 UTC) and app 0.15.0 (GitHub, 02:03 UTC), tagged on `ff3638c` (PR #305; bump PR #304). They carry the Marketplace listing fixes (PR #272), the Learn Vendors tab layout fix, the pi system-prompt fix (PR #279: the app now combines both prompt sources), the mitmproxy docs slimming (PR #280: mitmproxy is an optional source), Phase 16 Increment 2 and the 1.0 work merged since (V1, V2, V2b, V3, V4, Overview accessibility, PRs #298, #299, #302, #303, #305). The real-Copilot gate passed 37 of 37. Open VSX took the release through trusted publishing, without `OVSX_PAT` (C13).
- Released 2026-11-14: extension 0.12.0 (VS Code Marketplace, Open VSX and GitHub, 15:43 UTC) and app 0.14.0 (GitHub, 14:57 UTC), tagged on `613724e` (PR #271). They carry steps 10.19 and 10.21, Phase 16 Increment 1, Phase 17 and the fixes from PRs #261, #266, #267 and #270 (`[Unreleased]` folded in, no new bump). The real-Copilot gate passed 33 of 33; the owner accepted the gauge's wdio specs in place of a live real-Copilot check.
- Step 10.19 (classic subagent AI Credits, 100%): done 2026-11-13 (SA0 to SA18, 20 of 20 tasks; exit criterion met: `npm run test:real-data` passed 10 of 10 on the owner's logs, owner sign-off 2026-11-13). Before release: the real-Copilot gate. Plan: [classic-subagent-credits-implementation.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/classic-subagent-credits-implementation.md). Step 10.20 (subagent tool calls in the audit, 100%): done 2026-11-16 (ST0 to ST15; exit criterion met: `npm run test:real-data:tool-audit` passed 12 of 12 on the owner's logs, owner sign-off 2026-11-16), 1.0 criterion C10. Plan: [subagent-tool-audit.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/subagent-tool-audit.md).
- Step 10.21 (monthly allowance gauge, 100%): done 2026-11-13 (MA0 to MA12, 14 of 14 tasks; exit criterion met, review in plan §14). Released in extension 0.12.0: the owner accepted the gauge's wdio specs (`monthly-allowance.e2e.ts`, `monthly-allowance-trust.e2e.ts`, green in CI) in place of a live real-Copilot check (2026-11-14). MA13 (standalone app) is a later increment. The Sessions row is hidden while VS Code's filter is active (plan §3.8). Plan: [monthly-allowance.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/monthly-allowance.md).
- Step 10.22 (extension demo recordings, 100%, 22 of 22 tasks): done 2026-11-14. Phase 0 (PR #255), Phase 1 code (PRs #256, #257) and docs with media; 13 owner-approved GIFs in `docs/images/demo/` (1600x1000). Open follow-ups: the release suite's monthly-allowance spec flakes between midnight and about 01:15 (plan §11); the owner's two Phase 0 findings (plan §11). Next: step 10.23 (Claude Desktop demos). Plan: [docs-refresh-and-demo-recordings.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/docs-refresh-and-demo-recordings.md).
- Step 10.23 (Claude Desktop demo recordings, 100%, 7 of 7 tasks): done 2026-11-14 (PR #262). Spike 2.0 passed route R1 (Desktop 5.11492.5 driven by `xdotool` and OpenCV template matching in Xvfb, a separate signed-in profile); `npm run demo:record:desktop -w packages/vscode-extension -- M1..M7` and `npm run demo:record -w packages/mcp-apps` (F1–F3) re-record every scene. Ten owner-approved GIFs in `docs/images/demo/` (about 16 MB, D28), embedded in the User Guide and README. Found and fixed: the replay named one model for a session that switched models (PR #261). The owner approved the retaken M6 on 2026-11-14. Plan: [docs-refresh-and-demo-recordings.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/docs-refresh-and-demo-recordings.md).
- Step 10.24 (demo recordings for the 1.0 features, 100%, 14 of 14 tasks; done 2026-11-18): approved 2026-11-16. The owner accepted the recommended option in every decision (D29-D43). Wave 1 (DR1-DR8: E5, W3, N1, F4, M8, M4 retake) started 2026-11-17 and the owner installed `xterm` (D30): DR1-DR5 done (fixtures; the E5, W3 and F4 scenes; the terminal route and N1's draft take; PRs #394, #396-#399), and the E5 take found an Agent Host title bug, fixed in PR #400; the N1, E5, W3 and F4 draft takes wait for the owner's review (DR7), and DR6 (M8, M4 retake) for the owner's signed-in Claude Desktop demo profile; waves 2 to 4 done 2026-11-17: DR9 (W4), DR10 (E8, E3), DR11 (W5) and DR12 (W2; F1 unchanged, M1 needs a paid retake), PRs #404-#406 and #408, and the W2 take found a replay summary bug, fixed in PR #407. Owner interview 2026-11-17 (D44-D51): GIFs up to 25 s (was 20 s), retakes of N1, W3, W5 and E3, the recorder stops before the end checks, DR6 adds the M1 retake, a custom marker tooltip and a W2 retake after 1.0. Owner decisions 2026-11-17 (D52-D55): the nine drafts approved, the tool-audit chips fixed before 1.0 (PR #416, W5 and E8 retaken), DR6 done the same evening (M8 scene PR #415; M8, M4 and M1 recorded, waiting for the owner's review), the version bump after DR7 and C2. Owner interview 2026-11-17 (D56-D59): M1, M4 and M8 approved (DR7 done, 11 of 14 tasks); two fixes before 1.0, then M1, M4 and M8 retaken; C2 closed. Wave 5 done 2026-11-18: DR13 re-recorded all 18 free scenes from the 1.0.0 build (N1 from the 1.0.0 tarball), the owner approved them (D64), DR8 embedded the GIFs with alt text, DR14 closed the plan. `docs/images/demo/` holds 68 MB, above D42's 60 MB; F1-F3 kept. Plan: [demo-recordings-1.0.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/demo-recordings-1.0.md).
- Phase 17 (dense ledger UI, 100%, 14 of 14 tasks): Increment 1 (P0-P7) and Increment 2 (L1-L6) done 2026-11-14; the L6 review fixed 7 findings and recorded 7 (plan §10). Exit criterion met 2026-11-14 with the owner's eyes-on review; ships in app 0.14.0 and extension 0.12.0. The Dashboard on the e2e fixture went from 2,444px to 1,467px tall at 1440x900 (`density.spec.ts`). Increment 1 (P1-P7) is the density pass in every host; Increment 2 (L1-L6) is the standalone ledger theme with light and dark modes. Plan: [dense-ledger-ui.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/dense-ledger-ui.md). Standalone stills outside `screenshots.mts` (landing page, Learn scenario, older guide images) and the VS Code panel stills are retaken with step 10.22's final takes.
- Phase 16 (savings report, 100%, 23 of 23 tasks; Increment 2 exit criterion met 2026-11-14): Increment 1 (SR0-SR17) done 2026-11-13, code and docs; SR16 review in plan §16 (5 findings fixed, 3 recorded). Exit criterion met 2026-11-14 (owner sign-off on `npm run test:real-data:savings`, PR #270). The owner approved the docs on 2026-11-14 (D13-D15 answered the same day). Increment 1 released 2026-11-14 in app 0.14.0 and extension 0.12.0. Increment 2 started 2026-11-14: SR18 boards approved (D16-D21), SR19 `get_savings_report` merged (PR #275), SR20 U18 view merged (PR #278), SR21 U18 specs done (PR #281: Playwright G5 spec, real-Copilot G4 rows written, owner runs them before tagging), SR22 review and docs done (PR #285: plan §17, 2 findings fixed, 6 recorded; the G4 seed now gives U18 a ranked row). Increment 2's exit check, `npm run test:real-data:savings` extended to `get_savings_report`, passed on the owner's logs 2026-11-14; the owner signed it off the same day; it ships in extension 0.14.0 and app 0.15.0. Plan: [savings-report.md](plans/savings-report.md).
- Phase 14: steps 14.0-14.7 built; 14.8's docs written, the owner's review open; the §13 exit check built (V3, `npm run test:real-data:replay`) and passed on the owner's logs 2026-11-14 and the owner signed it off (exit criterion met); after C15 counted Claude Code subagent runs it failed until it counted them too (PR #401), and the owner signed off the changed output again 2026-11-17; the extension guide's replay screenshots open (User Guide's done). Step table: [analyze-session-replay.md](plans/analyze-session-replay.md) §12.
- Phase 15: the exit criterion's automated check is built (V4, C4): `npm run test:real-data:cost-by-project` rebuilds each repository's and project's cost per month from the raw logs, the projects file and the price book, and passed 11 of 11 on the owner's logs 2026-11-14: Copilot classic and Agent Host (23 repositories), Claude Code and pi, 0 differences. It found and fixed statements leaving turns off (only 50 sessions per source, started near the period; a statement now says how many sessions its cap left out). Exit criterion met: the owner signed off the check's output 2026-11-14 (C4, PR #290). The owner decided 2026-11-14 to count the 4 store sessions outside the §18.2 scope (select store sessions by host type `vscode`, §15.2), implemented in a separate PR (#298). That change made the check fail 2 of 11 for VS Code until its oracle followed the same host-type rule and counted a debug-log turn the store has no row for (PR #370, 2026-11-16); 11 of 11 pass again. After C15 counted Claude Code subagent runs the check failed until its oracle counted them and both sides read one frozen copy of the logs (PR #401); the full `npm run test:real-data` passes on main and the owner signed off the changed output again 2026-11-17. Open: the owner's docs review (step 15.15); the owner's decision on Agent Host session titles that hold the first prompt's opening (they reach statements); a rerun after Phase 11. Plan: [cost-by-repository-and-project.md](plans/cost-by-repository-and-project.md) §15.1–§15.2.
- Phase 13 (vendor-aware Learn simulation, 100%): done 2026-11-14 with the owner's eyes-on review of step 13.8. Follow-up from that review, fixed 2026-11-14 for the next release: the Vendors tab shows one block per model, so it fits the narrow side column (names no longer wrap, no column scrolls off; `density.spec.ts` at 1440 and 360 px, light and dark). Calibration stays Claude Code only (owner, 2026-11-14). Plan: [vendor-aware-learn-simulation.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/vendor-aware-learn-simulation.md).
- 1.0.0 (both products, **released 2026-11-18**: extension 1.0.0 on the Marketplace and Open VSX, app 1.0.0 on npm with provenance, GitHub Releases `ext-v1.0.0` and `app-v1.0.0`; V31 done. The app tag moved to PR #426, which fixed the alias dry run; the release gate passed on the same product code; 16 of 16 criteria met; version bump V30 merged 2026-11-17, PR #423): owner decisions 2026-11-14; no target date, released when C1-C16 are met. Done: C15 (Claude Code subagent usage counted: CS0-CS16 done, owner sign-off of the real-data check 9 of 9 on 2026-11-17, PR #393), C10 (step 10.20, classic and Agent Host subagent tool calls in the audit and findings: ST0-ST15 done 2026-11-16, owner sign-off of the real-data check 12 of 12), C9 (MA13, the monthly allowance in the standalone app: MS0-MS13 done 2026-11-16, the Agent Host `ahp-session:/` reader fix PR #365, owner sign-off of the real-data check 13 of 13), C8 (the npm package: app 0.16.0 published 2026-11-15 with provenance), C11 (Savings Increment 3: owner sign-off of the real-data check 2026-11-16; V28 after 1.0), C1 (Phase 10 closed: 10.9 superseded by step 10.17, 10.10 covered by the 0.12.0 reviews), C3 (Phase 14 replay check, PR #289; owner signed off 2026-11-14, again 2026-11-17 after PR #401), C4 (Phase 15 cost-by-project check, V4 PR #290; owner signed off 2026-11-14, again 2026-11-17 after PR #401), C5 (Savings Increment 2: V5 SR22 and V6 the real-data extension, PR #285; owner signed off the check's output 2026-11-14), C6 (U5 and U2 read "Added to chat"), C7 (Claude Desktop permission prompts, risk R4 accepted), C12 (release tag ruleset 27281699, owner 2026-11-14), C13 (Open VSX trusted publishing: extension 0.14.0 published there through OIDC on 2026-11-15; the `release` environment holds no secrets), C14 (the §5.10 "your prices" label in the web UI, V2 PR #286, and in the chat views, V2b) and C16 (the right VS Code install is read, VB1 only, PR #302; the rest of `docs/plans/vscode-both-variants.md` is post-1.0). C2 (Phase 11, PR #303; owner accepted 2026-11-17 with the `/fork` and `/tree` items as known limitations). C15 (Claude Code subagent usage counted, added 2026-11-14 after V3 found the gap): plan [claude-code-subagents.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/claude-code-subagents.md) with spike CS0 done, approved (D1–D16) 2026-11-14. The four per-feature plans (npm package, MA13, step 10.20, Savings Increment 3) were approved 2026-11-14. Progress 2026-11-15: npm code and docs done (NP0-NP8, NP10, NP12, NP13; the release workflow's dry run is green); all four mock-up board sets approved (MS0, ST2, CS2, V23b); MA13 MS1-MS3, 10.20 ST0b-ST5, Savings Increment 3 V24-V26 and C15 CS0b-CS6 built; the extension's `.vsix` now ships third-party license notices (V35). Progress 2026-11-16: 10.20 ST6 and ST8-ST10 built (PRs #367, #369, #368, #372), C15 CS7 and CS8 built (PRs #366, #373); while Opus was unavailable (to 2026-11-18) the owner had Opus-planned tasks run on Sonnet. Progress 2026-11-17: 10.20 ST7, ST11-ST15 and a matched-by-time follow-up done (C10 closed); C15 CS9-CS15 done. ST15's full `npm run test:real-data` run had found the replay (C3) and cost-by-project (C4) checks failing after C15 counted Claude Code subagent runs: fixed in PR #401 (the checks read one frozen copy of the logs and count the runs) and PR #402 (the product's reads of Copilot's SQLite stores wait for a writer's commit instead of failing with "database is locked"); the full run passes on main (8 of 8 files) and the owner signed off the changed output 2026-11-17. Step 10.24 done 2026-11-18 (DR13 sweep and DR8 docs on the 1.0 build). 1.0.0 released 2026-11-18 (V31). After 1.0 (owner 2026-11-17): the Phase 14 and 15 docs reviews (D63) and the cost rollup's n/a for Claude Code rows (D61). Not in 1.0: mitmproxy tool calls (F6), threat-model §5.9. Criteria, tasks and the release procedure: [implementation-plan.md](implementation-plan.md#100-release).
- Ledger v2 (design system and architecture change, all 8 phases done; phase 5: 18 of 18 steps done; steps 11 (rename and icon), 13 (inspector category colors) and 16 (per-round usage) merged on 2026-12-11; steps 5 (host adapters map every role), 5a (Paper and High contrast themes), 6 (IBM Plex Sans and Mono), 9 (density setting) and 15 (`PromptPart` and `CompositionBar`), each approved by the owner from screenshots on 2026-12-11, merged on 2026-12-11 and 2026-12-12; step 4's color move and lint rule are merged, and its 34 stand-in properties became roles on 2026-12-12 with the owner's approval; step 8 (cost colors: rust rise, blue fall), approved by the owner on 2026-12-12, merged that day; step 7 (component styles, controls and data groups), approved by the owner on 2026-12-12, merged that day; step 10 (new component specifications: empty and loading states, dialogs, chart tooltips, session list, drawers, list box cues, header, tabs for three view switches, timeline scrubber), each change approved by the owner on 2026-12-12, merged that day; step 12 (old color names removed, five roles added, no visible change) merged on 2026-12-13): plan in [docs/plans/ledger-v2/](plans/ledger-v2/README.md); phase 0 (guardrails) started 2026-12-09 with the plan corrections (0.0), the dependency test (0.1), the behavior baselines (0.2a, 0.2b), the performance baseline script (0.3a) and its regression guard and targets (0.3b). Phase 0 exit criterion met 2026-12-09: the three kinds of test run in CI. Phase 1 (shared UI package, 7 of 7 pull requests) is done: `packages/ui-kit` holds the formatters, the three primitives, the view helpers and the contrast math, the chat views import them from it, and the only known failures left are the `Waterfall` chart (phase 4) and `theme.css` (phase 5). Phase 2 (routes, 5 of 5 tasks) is done: the standalone app has URLs, Back and a restored last view, and the extension panel reopens on its last view and has a Back button. Next: phase 3, the feature split; phases 4 (chart core) and 6 (server) run beside it.
- Ledger v2 media retake: all 28 demo GIFs and 51 doc screenshots retaken in the Ledger look and approved by the owner item by item on 2026-12-13; 20 user guide screenshots are now scripted. The US spelling cleanup of user-visible text was merged on 2026-12-14. The "unknown" label on Cost over time moved off the gap-box edge and clear of the price-change lines on 2026-12-14, and its two images were retaken that day. The scenes and images that show converted text were retaken on 2026-12-15: the GIFs M4, M5, M8, W3, E5, E6 and F4, the savings and dashboard stills, the findings still and the Claude Desktop still; two Desktop match templates were recut.

## Steps 10.22 and 10.23 detail — Demo recordings

Schedule view of the task tables in [docs-refresh-and-demo-recordings.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/docs-refresh-and-demo-recordings.md) §6. Status: owner decisions answered 2026-11-13; Phase 0 done; Phase 1 spike 1.0, tooling 1.1-1.5, scenes and stills 1.6a-1.9 done (17 of 22 tasks); final takes, owner review and docs with media 1.10-1.14 done 2026-11-14 (22 of 22 tasks; step 10.22 done). Phase 2 (step 10.23) done 2026-11-14 (7 of 7 tasks): M1–M7 and F1–F3 recorded, approved and in the docs.

```mermaid
%%{init: {
  "theme": "base",
  "themeVariables": {
    "darkMode": true,
    "background": "#0d1117",
    "textColor": "#e6edf3",
    "primaryTextColor": "#e6edf3",
    "lineColor": "#8b949e",
    "sectionBkgColor": "#161b22",
    "sectionBkgColor2": "#1c2129",
    "altSectionBkgColor": "#0d1117",
    "gridColor": "#30363d",
    "excludeBkgColor": "#161b22",
    "todayLineColor": "#f85149",
    "taskBkgColor": "#1f6feb",
    "taskBorderColor": "#58a6ff",
    "taskTextColor": "#ffffff",
    "taskTextLightColor": "#ffffff",
    "taskTextDarkColor": "#ffffff",
    "taskTextOutsideColor": "#e6edf3",
    "doneTaskBkgColor": "#238636",
    "doneTaskBorderColor": "#3fb950",
    "activeTaskBkgColor": "#9e6a03",
    "activeTaskBorderColor": "#d29922",
    "critBkgColor": "#da3633",
    "critBorderColor": "#f85149"
  }
}}%%
gantt
    title Steps 10.22 and 10.23 — Demo recordings
    dateFormat YYYY-MM-DD
    axisFormat %m-%d

    section Phase 0 text fixes
    0.1-0.3 README, UserGuide, extension docs (100%) :done, d0, 2026-11-13, 1d

    section Phase 1 tooling
    1.0 ffmpeg under Xvfb spike (100%)              :done, d10, after d0, 1d
    1.1-1.5 Pure modules, launcher, configs, helpers, GIF (100%) :done, d11, after d10, 2d

    section Phase 1 recording
    1.6a-1.9 Fixture, scenes, stills, app (100%)    :done, d16, after d11, 2d
    1.10 Final takes, owner review (100%)          :done, d110, after d16, 1d

    section Phase 1 docs
    1.11-1.14 Docs with media (100%)               :done, d111, after d110, 1d

    section Phase 2 (step 10.23)
    2.0 Desktop spike, route R1 (100%)              :done, d20, 2026-11-14, 1d
    2.2 F1-F3 fake-host close-ups (100%)            :done, d22, 2026-11-14, 1d
    2.1 Desktop driver (100%)                        :done, d21, 2026-11-14, 1d
    2.3 M1-M7 takes (100%)                           :done, d23, 2026-11-14, 1d
    2.4-2.6 Owner review, docs (100%)                :done, d24, 2026-11-14, 1d
```

## Step 10.24 detail — Demo recordings for 1.0

Schedule view of the task table in [demo-recordings-1.0.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/demo-recordings-1.0.md) §6. Status: **done** 2026-11-18 (14 of 14 tasks): approved 2026-11-16 (D29-D43); DR1-DR7 and DR9-DR12 done 2026-11-17; DR13 (sweep on the 1.0 build, approved D64), DR8 and DR14 done 2026-11-18; M1, M4 and M8 retaken after the two fixes (D57, D58; PRs #419, #420) and approved (D60); owner decisions D44-D63 2026-11-17. Dates are placeholders from 2026-11-16.

```mermaid
%%{init: {
  "theme": "base",
  "themeVariables": {
    "darkMode": true,
    "background": "#0d1117",
    "textColor": "#e6edf3",
    "primaryTextColor": "#e6edf3",
    "lineColor": "#8b949e",
    "sectionBkgColor": "#161b22",
    "sectionBkgColor2": "#1c2129",
    "altSectionBkgColor": "#0d1117",
    "gridColor": "#30363d",
    "excludeBkgColor": "#161b22",
    "todayLineColor": "#f85149",
    "taskBkgColor": "#1f6feb",
    "taskBorderColor": "#58a6ff",
    "taskTextColor": "#ffffff",
    "taskTextLightColor": "#ffffff",
    "taskTextDarkColor": "#ffffff",
    "taskTextOutsideColor": "#e6edf3",
    "doneTaskBkgColor": "#238636",
    "doneTaskBorderColor": "#3fb950",
    "activeTaskBkgColor": "#9e6a03",
    "activeTaskBorderColor": "#d29922",
    "critBkgColor": "#da3633",
    "critBorderColor": "#f85149"
  }
}}%%
gantt
    title Step 10.24 — Demo recordings for 1.0
    dateFormat YYYY-MM-DD
    axisFormat %m-%d

    section Wave 1 (after C9)
    DR1 Fixture additions (100%)              :done, d241, 2026-11-16, 1d
    DR2-DR3 E5 and W3 scenes (100%)           :done, d242, after d241, 1d
    DR4 Terminal route, N1 scene (100%)       :done, d244, after d241, 2d
    DR5 F4 fake-host scene (100%)             :done, d245, after d241, 1d
    DR6 M8, M4 and M1 live takes (100%)       :done, d246, after d245, 1d
    DR7 Owner review of wave 1 (100%)         :done, d247, after d244 d246, 1d
    DR8 Docs with media (100%)                :done, d248, after d247, 1d

    section Wave 2 (after MS8, MS13)
    DR9 W4 allowance scene (100%)             :done, d249, after d248, 1d

    section Wave 3 (after ST12, ST13)
    DR10 E8 extended, E3 retaken (100%)       :done, d2410, after d248, 1d
    DR11 W5 scene (100%)                      :done, d2411, after d2410, 1d

    section Wave 4 (after CS13)
    DR12 W2 extended, M1 check (100%)         :done, d2412, after d248, 1d

    section Wave 5 (1.0 build)
    DR13 Sweep, N1 final take, docs (100%)    :done, d2413, after d249 d2411 d2412, 1d
    DR14 Close (100%)                         :done, d2414, after d2413, 1d
```

## Phase 16 detail — Savings report

Schedule view of the task table in [savings-report.md](plans/savings-report.md) §10. Status: Increment 1 18 of 18 code and docs tasks done (SR0-SR17, 2026-11-12 to 2026-11-13); the owner approved the docs and D13-D15 on 2026-11-14; released 2026-11-14 in app 0.14.0 and extension 0.12.0. Increment 2: SR18 to SR22 done 2026-11-14 (23 of 23 tasks; SR20 PR #278, SR21 PR #281, SR22 PR #285); its exit check passed on the owner's logs and the owner signed it off (2026-11-14).

```mermaid
%%{init: {
  "theme": "base",
  "themeVariables": {
    "darkMode": true,
    "background": "#0d1117",
    "textColor": "#e6edf3",
    "primaryTextColor": "#e6edf3",
    "lineColor": "#8b949e",
    "sectionBkgColor": "#161b22",
    "sectionBkgColor2": "#1c2129",
    "altSectionBkgColor": "#0d1117",
    "gridColor": "#30363d",
    "excludeBkgColor": "#161b22",
    "todayLineColor": "#f85149",
    "taskBkgColor": "#1f6feb",
    "taskBorderColor": "#58a6ff",
    "taskTextColor": "#ffffff",
    "taskTextLightColor": "#ffffff",
    "taskTextDarkColor": "#ffffff",
    "taskTextOutsideColor": "#e6edf3",
    "doneTaskBkgColor": "#238636",
    "doneTaskBorderColor": "#3fb950",
    "activeTaskBkgColor": "#9e6a03",
    "activeTaskBorderColor": "#d29922",
    "critBkgColor": "#da3633",
    "critBorderColor": "#f85149"
  }
}}%%
gantt
    title Phase 16 — Savings report
    dateFormat YYYY-MM-DD
    axisFormat %m-%d

    section Increment 1
    SR0 Spike, medium, Sonnet (100%)                 :done, sr0, 2026-11-12, 1d
    SR1-SR9 Schemas, pricer, classifier, detectors, actions (100%) :done, sr1, 2026-11-12, 2d
    SR10 Ranker, service, wiring, high, Opus (100%)  :done, sr10, 2026-11-13, 1d
    SR11 Mock-ups and approval (100%)                :done, sr11, 2026-11-12, 1d
    SR12 Route, RPC, dispatcher (100%)               :done, sr12, 2026-11-13, 1d
    SR13 E2E fixtures (100%)                         :done, sr13, 2026-11-13, 1d
    SR14 Savings tab (100%)                          :done, sr14, 2026-11-13, 1d
    SR15 UI specs (100%)                             :done, sr15, 2026-11-13, 1d
    SR16 A11y and security review, Opus (100%)       :done, sr16, 2026-11-13, 1d
    SR17 Docs, Sonnet (100%)                         :done, sr17, after sr16, 1d

    section Increment 2
    SR18 U18 boards (100%)                           :done, sr18, 2026-11-14, 1d
    SR19 get_savings_report tool (100%)              :done, sr19, 2026-11-14, 1d
    SR20 U18 view (100%)                             :done, sr20, after sr19, 1d
    SR21 U18 specs (100%)                            :done, sr21, after sr20, 1d
    SR22 Review and docs, Opus (100%)                :done, sr22, after sr21, 1d
    Increment 2 exit, owner sign-off (100%)          :done, sr2x, after sr22, 1d
```

## Phase 17 detail — Dense ledger UI

Schedule view of the task tables in [dense-ledger-ui.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/dense-ledger-ui.md) §6. Status: Increment 1 (P0-P7) and Increment 2 (L1-L6) done 2026-11-14, 14 of 14 tasks; exit criterion met 2026-11-14 with the owner's eyes-on review.

```mermaid
%%{init: {
  "theme": "base",
  "themeVariables": {
    "darkMode": true,
    "background": "#0d1117",
    "textColor": "#e6edf3",
    "primaryTextColor": "#e6edf3",
    "lineColor": "#8b949e",
    "sectionBkgColor": "#161b22",
    "sectionBkgColor2": "#1c2129",
    "altSectionBkgColor": "#0d1117",
    "gridColor": "#30363d",
    "excludeBkgColor": "#161b22",
    "todayLineColor": "#f85149",
    "taskBkgColor": "#1f6feb",
    "taskBorderColor": "#58a6ff",
    "taskTextColor": "#ffffff",
    "taskTextLightColor": "#ffffff",
    "taskTextDarkColor": "#ffffff",
    "taskTextOutsideColor": "#e6edf3",
    "doneTaskBkgColor": "#238636",
    "doneTaskBorderColor": "#3fb950",
    "activeTaskBkgColor": "#9e6a03",
    "activeTaskBorderColor": "#d29922",
    "critBkgColor": "#da3633",
    "critBorderColor": "#f85149"
  }
}}%%
gantt
    title Phase 17 — Dense ledger UI
    dateFormat YYYY-MM-DD
    axisFormat %m-%d

    section Increment 1 density
    P0 Docs, low, Sonnet (100%)                      :done, pp0, 2026-11-14, 1d
    P1 Tokens and base density, medium, Sonnet (100%)  :done, pp1, after pp0, 1d
    P2 Toolbar row, medium, Sonnet (100%)              :done, pp2, after pp1, 1d
    P3 Session list, medium, Sonnet (100%)             :done, pp3, after pp1, 1d
    P4 KPI strip and Savings rows, low, Sonnet (100%)  :done, pp4, after pp1, 1d
    P5 Charts and empties, medium, Sonnet (100%)       :done, pp5, after pp1, 1d
    P6 Inline styles and remaining density, medium, Sonnet (100%)     :done, pp6, after pp2, 1d
    P7 density.spec.ts and changelogs, medium, Sonnet (100%) :done, pp7, after pp6, 1d

    section Increment 2 ledger theme
    L1 Theme architecture, high, Opus (100%)           :done, l1, after pp7, 2d
    L2 Colour-mode switch, medium, Sonnet (100%)       :done, l2, after l1, 1d
    L3 Ledger component rules, medium, Sonnet (100%)   :done, l3, after l1, 1d
    L4 Playwright dark and switch, medium, Sonnet (100%) :done, l4, after l2, 1d
    L5 Docs and media, medium, Sonnet (100%)           :done, l5, after l4, 1d
    L6 Review, medium, Opus (100%)                   :done, l6, after l5, 1d
```

## Phase 18 detail — MCP client setup

Schedule view of the task table in [mcp-client-setup.md](plans/mcp-client-setup.md) §10. Status: 22 of 23 tasks done. Increment 1 (MC0-MC9, MC19-MC21) done 2026-11-18, released in app 1.1.0; Increment 2 (MC10-MC13) and Increment 3 (MC14-MC17) done 2026-11-19, released in app 1.2.0 the same day; MC18, the owner's check of the 1.2.0 release, done 2026-11-20; MC22 (added 2026-11-20) gets the server into GitHub's MCP Registry, which VS Code's MCP search reads.

```mermaid
%%{init: {
  "theme": "base",
  "themeVariables": {
    "darkMode": true,
    "background": "#0d1117",
    "textColor": "#e6edf3",
    "primaryTextColor": "#e6edf3",
    "lineColor": "#8b949e",
    "sectionBkgColor": "#161b22",
    "sectionBkgColor2": "#1c2129",
    "altSectionBkgColor": "#0d1117",
    "gridColor": "#30363d",
    "excludeBkgColor": "#161b22",
    "todayLineColor": "#f85149",
    "taskBkgColor": "#1f6feb",
    "taskBorderColor": "#58a6ff",
    "taskTextColor": "#ffffff",
    "taskTextLightColor": "#ffffff",
    "taskTextDarkColor": "#ffffff",
    "taskTextOutsideColor": "#e6edf3",
    "doneTaskBkgColor": "#238636",
    "doneTaskBorderColor": "#3fb950",
    "activeTaskBkgColor": "#9e6a03",
    "activeTaskBorderColor": "#d29922",
    "critBkgColor": "#da3633",
    "critBorderColor": "#f85149"
  }
}}%%
gantt
    title Phase 18 — MCP client setup
    dateFormat YYYY-MM-DD
    axisFormat %m-%d

    section Increment 1 terminal setup
    MC0 Client facts spike, medium, Sonnet (100%)       :done, mc0, 2026-11-18, 1d
    MC1 Launch spec and snippets, low, Sonnet (100%)    :done, mc1, 2026-11-18, 1d
    MC2 Config file store, medium, Opus (100%)          :done, mc2, 2026-11-18, 1d
    MC19 mcpName, low, Haiku (100%)                     :done, mc19, 2026-11-18, 1d
    MC3 Client targets, medium, Sonnet (100%)           :done, mc3, 2026-11-18, 1d
    MC4 VS Code, Codex, Gemini, medium, Sonnet (100%)   :done, mc4, 2026-11-18, 1d
    MC5 CLI commands, medium, Sonnet (100%)             :done, mc5, 2026-11-18, 1d
    MC6 Start-up hint, low, Haiku (100%)                :done, mc6, 2026-11-18, 1d
    MC7 Linux tarball smoke, high, Opus (100%)          :done, mc7, 2026-11-18, 1d
    MC8 Real-client check, medium, owner (100%)         :done, mc8, 2026-11-18, 1d
    MC9 Docs and review, medium, Opus (100%)            :done, mc9, 2026-11-18, 1d
    MC20 VS Code Insiders, low, Sonnet (100%)           :done, mc20, 2026-11-18, 1d
    MC21 Review findings R5 R6, medium, Opus (100%)     :done, mc21, 2026-11-18, 1d

    section Increment 2 web panel
    MC10 Mock-up boards, low, Sonnet (100%)             :done, mc10, 2026-11-19, 1d
    MC11 GET /api/mcp/setup, low, Sonnet (100%)         :done, mc11, 2026-11-19, 1d
    MC12 Connect an agent panel, medium, Sonnet (100%)  :done, mc12, 2026-11-19, 1d
    MC13 Playwright spec, low, Sonnet (100%)            :done, mc13, 2026-11-19, 1d

    section Increment 3 release channels
    MC14 MCP Registry publish, medium, Sonnet (100%)    :done, mc14, 2026-11-19, 1d
    MC15 Claude Desktop bundle, medium, Sonnet (100%)   :done, mc15, 2026-11-19, 1d
    MC16 Claude Code plugin, low, Haiku (100%)          :done, mc16, 2026-11-19, 1d
    MC17 Increment 3 docs, low, Sonnet (100%)          :done, mc17, 2026-11-19, 1d
    MC18 Release install check, low, owner (100%)       :done, mc18, 2026-11-20, 1d
    MC22 GitHub MCP Registry listing, low, owner (0%)   :active, mc22, after mc18, 1d
```

## Ledger v2 detail: phase 0 guardrails

Sequencing of phase 0 in [architecture-plan.md](plans/ledger-v2/architecture-plan.md); the pull request table there holds the status.

```mermaid
%%{init: {
  "theme": "base",
  "themeVariables": {
    "darkMode": true,
    "background": "#0d1117",
    "textColor": "#e6edf3",
    "primaryTextColor": "#e6edf3",
    "lineColor": "#8b949e",
    "sectionBkgColor": "#161b22",
    "sectionBkgColor2": "#1c2129",
    "altSectionBkgColor": "#0d1117",
    "gridColor": "#30363d",
    "excludeBkgColor": "#161b22",
    "todayLineColor": "#f85149",
    "taskBkgColor": "#1f6feb",
    "taskBorderColor": "#58a6ff",
    "taskTextColor": "#ffffff",
    "taskTextLightColor": "#ffffff",
    "taskTextDarkColor": "#ffffff",
    "taskTextOutsideColor": "#e6edf3",
    "doneTaskBkgColor": "#238636",
    "doneTaskBorderColor": "#3fb950",
    "activeTaskBkgColor": "#9e6a03",
    "activeTaskBorderColor": "#d29922",
    "critBkgColor": "#da3633",
    "critBorderColor": "#f85149"
  }
}}%%
gantt
    title Ledger v2 phase 0 guardrails
    dateFormat YYYY-MM-DD
    axisFormat %m-%d

    section Phase 0 guardrails
    0.0 Plan corrections, low, Haiku (100%)                :done, lv00, 2026-12-09, 1d
    0.1 Dependency test, low, setup8 + Haiku (100%)        :done, lv01, 2026-12-09, 1d
    0.2a Baselines session views, medium, Sonnet (100%)    :done, lv02a, 2026-12-09, 1d
    0.2b Baselines dashboard and others, medium, Sonnet (100%) :done, lv02b, 2026-12-09, 1d
    0.3a Fixture and timing script, medium, setup8 + Sonnet (100%) :done, lv03a, 2026-12-09, 1d
    0.3b Budget, medium, Sonnet (100%)                     :done, lv03b, 2026-12-09, 1d
```

## Ledger v2 detail: phase 1 shared UI package

Sequencing of phase 1 in [architecture-plan.md](plans/ledger-v2/architecture-plan.md); the task table there holds the status.

```mermaid
%%{init: {
  "theme": "base",
  "themeVariables": {
    "darkMode": true,
    "background": "#0d1117",
    "textColor": "#e6edf3",
    "primaryTextColor": "#e6edf3",
    "lineColor": "#8b949e",
    "sectionBkgColor": "#161b22",
    "sectionBkgColor2": "#1c2129",
    "altSectionBkgColor": "#0d1117",
    "gridColor": "#30363d",
    "excludeBkgColor": "#161b22",
    "todayLineColor": "#f85149",
    "taskBkgColor": "#1f6feb",
    "taskBorderColor": "#58a6ff",
    "taskTextColor": "#ffffff",
    "taskTextLightColor": "#ffffff",
    "taskTextDarkColor": "#ffffff",
    "taskTextOutsideColor": "#e6edf3",
    "doneTaskBkgColor": "#238636",
    "doneTaskBorderColor": "#3fb950",
    "activeTaskBkgColor": "#9e6a03",
    "activeTaskBorderColor": "#d29922",
    "critBkgColor": "#da3633",
    "critBorderColor": "#f85149"
  }
}}%%
gantt
    title Ledger v2 phase 1 shared UI package
    dateFormat YYYY-MM-DD
    axisFormat %m-%d

    section Phase 1 shared UI package
    1.0 Known failure names one specifier, low, setup8 (100%) :done, lv10, 2026-12-09, 1d
    1.1 Scaffold ui-kit, medium, Sonnet (100%) :done, lv11, 2026-12-09, 1d
    1.2 Move formatters, low, Sonnet (100%) :done, lv12, after lv11, 1d
    1.3 Move primitives, low, Haiku (100%) :done, lv13, after lv12, 1d
    1.4 Move view helpers and contrast, low, Haiku (100%) :done, lv14, after lv13, 1d
    1.5 Chat views import ui-kit, medium, Sonnet (100%) :done, lv15, after lv14, 1d
    1.6 cli to server dependency, medium, Sonnet (100%) :done, lv16, after lv11, 1d
```

## Ledger v2 detail: phase 2 routes

Sequencing of phase 2 in [architecture-plan.md](plans/ledger-v2/architecture-plan.md); the task table there holds the status. The grammar is in [route-grammar.md](plans/ledger-v2/route-grammar.md).

```mermaid
%%{init: {
  "theme": "base",
  "themeVariables": {
    "darkMode": true,
    "background": "#0d1117",
    "textColor": "#e6edf3",
    "primaryTextColor": "#e6edf3",
    "lineColor": "#8b949e",
    "sectionBkgColor": "#161b22",
    "sectionBkgColor2": "#1c2129",
    "altSectionBkgColor": "#0d1117",
    "gridColor": "#30363d",
    "excludeBkgColor": "#161b22",
    "todayLineColor": "#f85149",
    "taskBkgColor": "#1f6feb",
    "taskBorderColor": "#58a6ff",
    "taskTextColor": "#ffffff",
    "taskTextLightColor": "#ffffff",
    "taskTextDarkColor": "#ffffff",
    "taskTextOutsideColor": "#e6edf3",
    "doneTaskBkgColor": "#238636",
    "doneTaskBorderColor": "#3fb950",
    "activeTaskBkgColor": "#9e6a03",
    "activeTaskBorderColor": "#d29922",
    "critBkgColor": "#da3633",
    "critBorderColor": "#f85149"
  }
}}%%
gantt
    title Ledger v2 phase 2 routes
    dateFormat YYYY-MM-DD
    axisFormat %m-%d

    section Phase 2 routes
    2.0 Route grammar, high, Opus (100%)                      :done, lv20, 2026-12-09, 1d
    2.1 Pure route module, low, setup8 (100%) :done, lv21, after lv20, 1d
    2.2 Shell reads and writes the route, high, Opus (100%) :done, lv22, after lv21, 1d
    2.3 VS Code webview restores the route, medium, Sonnet (100%) :done, lv23, after lv22, 1d
    2.4 Back control in the extension panel, medium, Sonnet (100%) :done, lv24, after lv23, 1d
```

## Ledger v2 detail: phase 3 feature split

Schedule view of the "Phase 3 tasks" table in [architecture-plan.md](plans/ledger-v2/architecture-plan.md). Each line gives the task, its complexity and its model.

```mermaid
%%{init: {
  "theme": "base",
  "themeVariables": {
    "darkMode": true,
    "background": "#0d1117",
    "textColor": "#e6edf3",
    "primaryTextColor": "#e6edf3",
    "lineColor": "#8b949e",
    "sectionBkgColor": "#161b22",
    "sectionBkgColor2": "#1c2129",
    "altSectionBkgColor": "#0d1117",
    "gridColor": "#30363d",
    "excludeBkgColor": "#161b22",
    "todayLineColor": "#f85149",
    "taskBkgColor": "#1f6feb",
    "taskBorderColor": "#58a6ff",
    "taskTextColor": "#ffffff",
    "taskTextLightColor": "#ffffff",
    "taskTextDarkColor": "#ffffff",
    "taskTextOutsideColor": "#e6edf3",
    "doneTaskBkgColor": "#238636",
    "doneTaskBorderColor": "#3fb950",
    "activeTaskBkgColor": "#9e6a03",
    "activeTaskBorderColor": "#d29922",
    "critBkgColor": "#da3633",
    "critBorderColor": "#f85149"
  }
}}%%
gantt
    title Ledger v2 phase 3 feature split
    dateFormat YYYY-MM-DD
    axisFormat %m-%d

    section Phase 3 feature split
    3.1 Session turns, high, Opus (100%) :done, lv31, 2026-12-10, 1d
    3.2 Session tool audit, medium, Sonnet (100%) :done, lv32, after lv31, 1d
    3.3 All-sessions rollup, medium, Sonnet (100%) :done, lv33, after lv31, 1d
    3.4 Dashboard, high, Opus (100%) :done, lv34, after lv33, 1d
    3.5 Savings, medium, Sonnet (100%) :done, lv35, after lv34, 1d
    3.6 Replay, medium, Sonnet (100%) :done, lv36, after lv32, 1d
    3.7 Inspectors, medium, Sonnet (100%) :done, lv37, after lv36, 1d
    3.8 Settings, medium, Sonnet (100%) :done, lv38, after lv35, 1d
    3.8b Learn simulation, medium, Sonnet (100%) :done, lv38b, after lv38, 1d
    3.9 Shell size check, low, setup8 (100%) :done, lv39, after lv38b, 1d
```

## Ledger v2 detail: phase 4 chart core

Schedule view of the "Phase 4 tasks" table in [architecture-plan.md](plans/ledger-v2/architecture-plan.md). Each line gives the task, its complexity and its model.

```mermaid
%%{init: {
  "theme": "base",
  "themeVariables": {
    "darkMode": true,
    "background": "#0d1117",
    "textColor": "#e6edf3",
    "primaryTextColor": "#e6edf3",
    "lineColor": "#8b949e",
    "sectionBkgColor": "#161b22",
    "sectionBkgColor2": "#1c2129",
    "altSectionBkgColor": "#0d1117",
    "gridColor": "#30363d",
    "excludeBkgColor": "#161b22",
    "todayLineColor": "#f85149",
    "taskBkgColor": "#1f6feb",
    "taskBorderColor": "#58a6ff",
    "taskTextColor": "#ffffff",
    "taskTextLightColor": "#ffffff",
    "taskTextDarkColor": "#ffffff",
    "taskTextOutsideColor": "#e6edf3",
    "doneTaskBkgColor": "#238636",
    "doneTaskBorderColor": "#3fb950",
    "activeTaskBkgColor": "#9e6a03",
    "activeTaskBorderColor": "#d29922",
    "critBkgColor": "#da3633",
    "critBorderColor": "#f85149"
  }
}}%%
gantt
    title Ledger v2 phase 4 chart core
    dateFormat YYYY-MM-DD
    axisFormat %m-%d

    section Phase 4 chart core
    4.1a Chart model and missing data, high, Opus (100%) :done, lv41a, 2026-12-10, 1d
    4.1b-1 Ticks and linear scale, low, setup8 (100%) :done, lv41b1, after lv41a, 1d
    4.1b-2 Band, labels, periods, low, setup8 (100%) :done, lv41b2, after lv41b1, 1d
    4.1c Default scale kit, low, Sonnet (100%) :done, lv41c, after lv41b2, 1d
    4.2 Renderer contract test, medium, Sonnet (100%) :done, lv42, after lv41c, 1d
    4.3a Port simple web charts, medium, Sonnet (100%) :done, lv43a, after lv42, 1d
    4.3b Port cost time chart and waterfall, high, Opus (100%) :done, lv43b, after lv43a, 1d
    4.4 Chat-view charts, medium, Sonnet (100%) :done, lv44, after lv43b, 1d
    4.5 Chat-view size test, low, Haiku (100%) :done, lv45, after lv44, 1d
```

## Ledger v2 detail: phase 6 server

Schedule view of the "Phase 6 tasks" table in [architecture-plan.md](plans/ledger-v2/architecture-plan.md). Each line gives the task, its complexity and its model.

```mermaid
%%{init: {
  "theme": "base",
  "themeVariables": {
    "darkMode": true,
    "background": "#0d1117",
    "textColor": "#e6edf3",
    "primaryTextColor": "#e6edf3",
    "lineColor": "#8b949e",
    "sectionBkgColor": "#161b22",
    "sectionBkgColor2": "#1c2129",
    "altSectionBkgColor": "#0d1117",
    "gridColor": "#30363d",
    "excludeBkgColor": "#161b22",
    "todayLineColor": "#f85149",
    "taskBkgColor": "#1f6feb",
    "taskBorderColor": "#58a6ff",
    "taskTextColor": "#ffffff",
    "taskTextLightColor": "#ffffff",
    "taskTextDarkColor": "#ffffff",
    "taskTextOutsideColor": "#e6edf3",
    "doneTaskBkgColor": "#238636",
    "doneTaskBorderColor": "#3fb950",
    "activeTaskBkgColor": "#9e6a03",
    "activeTaskBorderColor": "#d29922",
    "critBkgColor": "#da3633",
    "critBorderColor": "#f85149"
  }
}}%%
gantt
    title Ledger v2 phase 6 server
    dateFormat YYYY-MM-DD
    axisFormat %m-%d

    section Phase 6 server
    6.1a Sessions router and the pattern, high, Opus (100%) :done, lv61a, 2026-12-10, 1d
    6.1b-01 log-providers router, low, Sonnet (100%) :done, lv61b01, after lv61a, 1d
    6.1b-02 product router, low, Sonnet (100%) :done, lv61b02, after lv61a, 1d
    6.1b-03 learn router, low, Sonnet (100%) :done, lv61b03, after lv61a, 1d
    6.1b-04 audit router, low, Sonnet (100%) :done, lv61b04, after lv61a, 1d
    6.1b-05 insights router, low, Sonnet (100%) :done, lv61b05, after lv61a, 1d
    6.1b-06 allowance router, low, Sonnet (100%) :done, lv61b06, after lv61a, 1d
    6.1b-07 price-book router, low, Sonnet (100%) :done, lv61b07, after lv61a, 1d
    6.1b-08 projects router, medium, Sonnet (100%) :done, lv61b08, after lv61a, 1d
    6.1b-09 settings router, medium, Sonnet (100%) :done, lv61b09, after lv61a, 1d
    6.1b-10 estimates router, low, Sonnet (100%) :done, lv61b10, after lv61a, 1d
    6.1b-11 statements router, medium, Sonnet (100%) :done, lv61b11, after lv61a, 1d
    6.1b-12 replay router, medium, Sonnet (100%) :done, lv61b12, after lv61a, 1d
    6.1b-13 savings router, medium, Sonnet (100%) :done, lv61b13, after lv61a, 1d
    6.1b-14 cost-analysis router, medium, Sonnet (100%) :done, lv61b14, after lv61a, 1d
    6.2a Cache key and eviction, low, setup8 (100%) :done, lv62a, after lv61a, 1d
    6.2b Cache in the providers, high, Opus (100%) :done, lv62b, after lv62a, 1d
    6.3 Per-round usage, high, Opus (100%) :done, lv63, after lv62b, 1d
```

## Phase 12 detail — MCP Apps

Schedule view of the task tables in [mcp-apps.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/mcp-apps.md) §7, §7.1 and §7.2. The design, exit criterion and risks stay there; this file only sequences the work.

- Status: done (100%, 36 of 36 tasks; Increment 3 shipped 2026-11-12 in extension 0.8.0 / app 0.12.0; the MVP shipped 2026-11-10 in extension 0.4.0 / app 0.10.0; Increment 2 (A17-A24) shipped 2026-11-11 in extension 0.6.0 / app 0.11.0, A24 done through step 10.17; extension 0.5.0 pre-release published 2026-11-10; A27-A33 done 2026-11-11): A0 done 2026-11-07 (owner ran the spike in VS Code Insiders 1.146 and Claude Desktop; results in `docs/plans/mcp-apps-spike-results/`), A1-A4 done 2026-11-07 (#176), A8 done 2026-11-07 (server views group), A5 done 2026-11-07 (`packages/mcp-apps` scaffold; bundle budget 900 KB by owner decision), A6 done 2026-11-07 (theme layering: `theme-mcp-host.css`, `brand.css`, contrast tests against the fallbacks, the recorded Claude set and the resolved VS Code set), A7 done 2026-11-07 (pure view models for U1-U3 in `packages/mcp-apps/src/view-models/`), A9 done 2026-11-07 (U1 `SessionCostView` with turn drill-down and copy-command button), A10 done 2026-11-07 (U2 `CostRollupView` with in-place drill-down into U1 and a fixed-template "Ask about this session"), A11 done 2026-11-07 (U3 `FindingsView` with kind and severity filters), A13 done 2026-11-07 (build order, `dist/mcp-apps/views.html` in the `.vsix`, `scripts/mcp-server.sh` serving the build), A14 done 2026-11-07 (axe over every view state, keyboard drill-down with focus return, the no-forwarding rule as a static test over every host call site, host style variables filtered, 360px layout fixes; findings in [mcp-apps.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/mcp-apps.md) §6.1), A15 done 2026-11-07 (architecture-reference.md §4.1.1, §4.4 and §11.4, threat-model.md §6.1, implementation-plan.md, User Guide, extension guide, both CHANGELOGs), A0b boards drawn and approved by the owner 2026-11-07 ([mockups/mcp-apps/](plans/mockups/mcp-apps/README.md)); the copy-command text `AI Credits Analyzer: Open Session <id>` adopted. A16 done 2026-11-10 (owner's checks in VS Code Insiders 1.146, Claude Desktop 4.23118.0 and Claude Code pass; 12 findings fixed test-first, among them VS Code's server-prefixed tool names, notes for Unknown input parts, the ranking basis in U1/U2 with an input-tokens chart, the U3 layout, and an `active` flag for sessions with a turn in the last 15 minutes; [results](plans/mcp-apps-a16-results/README.md)). Dependencies met: step 10.13 is done and `ext-v0.1.0` shipped 2026-11-03; the Phase 14 and 15 tools the increments need are done.

- Each increment starts with mock-up boards the owner approves (A0b, A17b, A25b; plan §5.6).
- Scope (updated 2026-11-07): MVP (A0-A16: U1-U3), Increment 2 (A17-A24: cost-analysis views U9-U11), Increment 3 (A25-A33: replay, price changes, statement and estimate, audit, picker). Each increment starts after the previous one's owner checks.
- Target releases (plan §7.3): MVP in extension 0.4.0 / app 0.10.0 (shipped with the Phase 14/15 work), Increment 2 shipped 2026-11-11 in 0.6.0 / 0.11.0, Increment 3 shipped 2026-11-12 in 0.8.0 / 0.12.0. Stable extension releases use even minors; an odd minor goes to the Marketplace pre-release channel.
- Estimates, not commitments: low = 1 day, medium = 2 days, spike = 1 day. Weekends are excluded. The start date 2026-11-09 is a placeholder.
- Labels carry task ID, model and complexity. The critical path is marked red.
- A12 is dropped: the A0 spike showed both hosts refuse `vscode://` links (the button copies a command).

```mermaid
%%{init: {
  "theme": "base",
  "themeVariables": {
    "darkMode": true,
    "background": "#0d1117",
    "textColor": "#e6edf3",
    "primaryTextColor": "#e6edf3",
    "lineColor": "#8b949e",
    "sectionBkgColor": "#161b22",
    "sectionBkgColor2": "#1c2129",
    "altSectionBkgColor": "#0d1117",
    "gridColor": "#30363d",
    "excludeBkgColor": "#161b22",
    "todayLineColor": "#f85149",
    "taskBkgColor": "#1f6feb",
    "taskBorderColor": "#58a6ff",
    "taskTextColor": "#ffffff",
    "taskTextLightColor": "#ffffff",
    "taskTextDarkColor": "#ffffff",
    "taskTextOutsideColor": "#e6edf3",
    "doneTaskBkgColor": "#238636",
    "doneTaskBorderColor": "#3fb950",
    "activeTaskBkgColor": "#9e6a03",
    "activeTaskBorderColor": "#d29922",
    "critBkgColor": "#da3633",
    "critBorderColor": "#f85149"
  }
}}%%
gantt
    title Phase 12 — MCP Apps (estimates)
    dateFormat YYYY-MM-DD
    axisFormat %m-%d
    excludes weekends

    section Spike
    A0 Host spike, owner run (100%) :crit, done, a0, 2026-11-07, 1d
    A0b MVP mock-ups, approved (100%)    :done, a0b, 2026-11-07, 1d

    section Foundations
    A1 turnSeriesSchema, low, setup6 (100%)      :done, a1, 2026-11-07, 1d
    A2 injectBrand, low, setup6 (100%)           :done, a2, 2026-11-07, 1d
    A3 McpIdentity deepLinkBase, low, Haiku (100%) :done, a3, 2026-11-07, 1d
    A4 web package exports, low, Haiku (100%)    :done, a4, 2026-11-07, 1d

    section Views workspace
    A5 mcp-apps scaffold, medium, Sonnet (100%)  :done, a5, 2026-11-07, 1d
    A6 Theme layering, medium, Sonnet (100%)     :done, a6, after a5, 2d
    A7 View models, low, setup6 (100%)           :done, a7, 2026-11-07, 1d

    section Server
    A8 registerAppViews, medium, Sonnet (100%)   :done, a8, 2026-11-07, 1d

    section Views
    A9 U1 SessionCostView, medium, Sonnet (100%) :done, a9, after a0b a6 a7 a8, 2d
    A10 U2 CostRollupView, medium, Sonnet (100%) :crit, done, a10, after a9, 2d
    A11 U3 FindingsView, medium, Sonnet (100%)   :done, a11, after a0b a6 a7 a8, 2d

    section Extension and packaging
    A12 Deep link URI handler, dropped (hosts refuse vscode links) :done, a12, after a0, 1d
    A13 Packaging, medium, Sonnet (100%)         :done, a13, after a8, 2d

    section Review and release
    A14 A11y and security review, medium, Opus (100%) :crit, done, a14, after a9 a10 a11, 2d
    A15 Docs, medium, Sonnet (100%)              :crit, done, a15, after a13, 2d
    A16 Owner manual checks (100%)               :crit, done, a16, after a15, 1d

    section Increment 2 — cost analysis
    A17b Inc. 2 mock-ups and approval, medium, Sonnet + owner (100%) :done, a17b, after a16, 3d
    A17 web exports and splits, medium, Sonnet (100%) :done, a17, after a16, 2d
    A18 Cost view models, low, Sonnet (100%)      :done, a18, after a16, 1d
    A19 _meta.ui on cost tools, medium, Sonnet (100%) :done, a19, after a16, 2d
    A20 U9 CostOverTimeView, medium, Sonnet (100%) :done, a20, after a17 a17b a18 a19, 2d
    A21 U10 CostCompareView, medium, Sonnet (100%) :done, a21, after a20, 2d
    A22 U11 CostChangeView, medium, Sonnet (100%) :done, a22, after a17 a17b a18 a19, 2d
    A23 Review and docs, medium, Opus (100%)     :done, a23, after a21 a22, 2d
    A24 Checks, replaced by step 10.17 (100%)    :done, a24, after a23, 1d

    section Increment 3 — replay, prices, billing
    A25b Inc. 3 mock-ups and approval, medium, Sonnet + owner (100%) :done, a25b, after a24, 3d
    A25 View models, low, Sonnet (100%)          :done, a25, after a24, 1d
    A26 _meta.ui on remaining tools, medium, Sonnet (100%) :done, a26, after a24, 2d
    A27 U12 ReplayView, medium, Sonnet (100%) :done, a27, after a25 a25b a26, 2d
    A28 U13 PriceChangesView, medium, Sonnet (100%) :done, a28, after a25 a25b a26, 2d
    A29 U14 U15 Statement and Estimate, medium, Sonnet (100%) :done, a29, after a25 a25b a26, 2d
    A30 U4 U5 Audit and picker, medium, Sonnet (100%) :done, a30, after a25b a26, 2d
    A31 Fullscreen U2 U9, low, Haiku (100%) :done, a31, after a26, 1d
    A32 Review and docs, medium, Opus (100%) :done, a32, after a27 a28 a29 a30 a31, 2d
    A33 Checks as specs (G4 + G5), Opus (100%)   :done, a33, after a32, 1d

    section Target releases
    Ext 0.4.0 / app 0.10.0 (MVP) :milestone, m12a, after a16, 0d
    Ext 0.6.0 / app 0.11.0 (Increment 2) :milestone, m12b, after a24, 0d
    Ext 0.8.0 / app 0.12.0 (Increment 3) :milestone, m12c, after a33, 0d
```

### Critical path

MVP: A5 → A6 → A9 → A10 → A14 → A16 (all done). Increment 2: A17b (mock-ups and approval) → A20 → A21 → A23 → A24 (step 10.17). Increment 2 shipped 2026-11-11. Increment 3: A25b (mock-ups and approval) → A27/A28/A29/A30 → A32 → A33.

### Parallel lanes

- A6 and A7 run in parallel (A5 and A1 done); A13 can start any time (A8 done).
- A9 and A11 start together once A6 and A7 finish; A10 follows A9.
- Increment 2: A17, A17b, A18, A19 start together; A20 and A22 run in parallel.
- Increment 3: A25, A25b and A26 start together; A27-A31 run in parallel.

