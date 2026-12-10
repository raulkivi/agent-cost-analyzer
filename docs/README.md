# Developer documentation

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

For people building or changing Agent Cost Analyzer and the AI Credits
Analyzer extension. Users: start at the [root README](../README.md).
Contribution rules are in [CONTRIBUTING.md](../CONTRIBUTING.md); guidance
for AI coding agents is in [AGENTS.md](../AGENTS.md).

## Build and test

Needs Node.js 22 or newer. From the repo root:

```sh
npm ci
npm run dev         # API server (127.0.0.1:3001) and web app (127.0.0.1:5173)
npm test            # vitest for every workspace
npm run lint        # eslint across the repo
npm run typecheck   # tsc --noEmit for every workspace, test files included
npm run build       # type-check and build every workspace
```

Figures and dates in the app follow the system locale, on purpose. Tests
run under en-US on every machine: each package's vitest config calls
`pinTestLocale()` from [scripts/pin-test-locale.mts](../scripts/pin-test-locale.mts),
and the Playwright and wdio configs state `locale: "en-US"` (VS Code: `"en"`).
Node reads the locale once at process start, so a test that needs another
locale runs the code in a child process with `LC_ALL` set, as
`packages/server/src/services/turn-usage-sentence.locale.test.ts` does.

Extension build, test and packaging commands:
[CONTRIBUTING.md](../CONTRIBUTING.md#working-on-the-vs-code-extension).

## Repo layout

An npm workspace:

- `packages/domain`: shared zod schemas.
- `packages/server`: Express API and log providers.
- `packages/web`: Vite and React UI.
- `packages/mcp-apps`: interactive views for MCP Apps hosts.
- `packages/pi-system-prompt-logger`: optional pi extension, see its
  [README](../packages/pi-system-prompt-logger/README.md).
- `packages/vscode-extension`: the AI Credits Analyzer extension, which
  reuses the other packages.

## Documentation index

Completed plans were removed from `docs/plans/` on 2026-11-22. Links to them point to their last version at commit `5d430c72`.

- [Release guide](release.md): how to release the app, the extension or
  both: version rules, checks, tags and what each workflow publishes.
- [Session handover](session-handover.md): where the work stands, open
  decisions and next candidates.
- [Standalone app: setup and data sources](standalone-app.md): install,
  run, provider log locations, Copilot Chat settings and a tour of the app.
- [User Guide](UserGuide.md) — illustrated walkthrough of the
  standalone app's Learn mode and Analyze mode, screen by screen.
- [VS Code extension guide](vscode-extension-guide.md) — install, use
  and configure the AI Credits Analyzer extension (Copilot only).
- [Vision](vision.md) — the problem, goals, product concept (Learn vs.
  Analyze mode), data sources, and non-goals.
- [Architecture](architecture.md) — short overview: guiding constraints, one
  diagram of each type, packages, and a map to the reference and the decisions.
- [Architecture reference](architecture-reference.md) — the detailed system
  design: components, domain model, data flow, API design, tech stack, and
  project structure.
- [Implementation history](history.md) — step-by-step notes on how past
  phases were built; not kept current.
- [Decision records](decisions/README.md) — one short record per
  architecture decision of the Ledger v2 plan, with its status.
- [Implementation plan](implementation-plan.md) — phase-by-phase build
  plan with exit criteria and dependencies. Its
  [1.0.0 release](implementation-plan.md#100-release) section holds the
  1.0.0 criteria, tasks and release procedure.
- [Agentic coding explained](agentic-coding-explained.md) — reference
  document on sessions, turns, tool calls, prompt caching, and token
  accounting; the source material Learn mode's scenarios are seeded from.
- [Learn-mode scenarios](scenarios/README.md) — indexed worked examples
  for all 18 bundled scenarios, each with a per-turn token/cache table and,
  where useful, a sequence diagram or bar chart.
- [Learn scenarios fact-check](learn-scenarios-fact-check.md) — every
  scenario claim checked against Anthropic, OpenAI, Google, xAI, GitHub and
  VS Code docs, with sources, fixed slips and proposed re-models.
- [AI-assisted coding terminology](terminology.md) — alphabetical
  glossary of AI-assisted coding terms, cross-referenced with the reference
  document above.
- [Copilot Chat source investigation](copilot-chat-source-investigation.md) —
  findings from inspecting the Copilot Chat extension's own source for
  richer cache/token-usage log data than `main.jsonl` carries.
- [mitmproxy setup](mitmproxy-setup.md) — optional: how to install mitmproxy,
  trust its CA, capture LLM-provider traffic, and export it as a `.har`
  file the app's `mitmproxy` provider can read.
- [Threat model](threat-model.md) — trust boundaries, STRIDE analysis
  of the API/data-source surface, and verified mitigations (path
  traversal, SQL injection, XSS, CSRF) vs. residual risks.
- [Tool-call audit plan](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/tool-call-audit.md) — design and
  decisions for the tool-call audit (outcomes, failure classification,
  cross-session rollup, audit charts) and its read-only MCP server
  (`scripts/mcp-server.sh`; see the User Guide's "Querying the audit from
  Claude Code").
- [MCP tools v2 plan](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/mcp-tools-v2.md) — assessment of the MCP
  tools and the Phase 9.12 additions: session and cross-provider cost,
  security/anomaly/behavior findings, a one-turn drill-down, server
  instructions and output schemas.
- [MCP Apps plan](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/mcp-apps.md) — Phase 12 (done: MVP released in
  extension 0.4.0 and app 0.10.0; Increment 2 in extension 0.6.0 and app
  0.11.0 on 2026-11-11; Increment 3 in extension 0.8.0 and app 0.12.0 on
  2026-11-12; handover in
  [mcp-apps-handover.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/mcp-apps-handover.md)):
  branded, interactive views (session cost, spend rollup, findings, cost
  over time, cost comparison, cost change) that MCP Apps hosts such as VS
  Code Copilot Chat and Claude Desktop render next to the MCP tool
  results. Includes the use-case analysis, branding rules and tasks.
- [MCP SDK 2 migration plan](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/mcp-sdk-2-migration.md) — Phase 12
  follow-up (M0–M5 done 2026-11-12; M6, the release check, is the
  owner's): both MCP servers and the views moved from
  `@modelcontextprotocol/sdk` 1.x and ext-apps 1.7.5 to the split SDK 2
  packages (2.4.0) and ext-apps 2.0.4; tasks M0–M6, owner decisions
  D1–D4 and the M5 security review.
- [Analyze session replay plan](plans/analyze-session-replay.md) —
  Phase 14 (steps 14.0–14.7 built; the docs are in the owner's review):
  replay a real Claude Code or Copilot session on another model, beside
  what it really cost, with a self-check on its own model and a Compare
  models view, in both products and through MCP. See the User Guide's
  [Replaying a session on another model](UserGuide.md#replaying-a-session-on-another-model).
- [Cost by repository and project plan](plans/cost-by-repository-and-project.md) —
  Phase 15 (steps 15.0–15.15 done; the owner's review of the docs and the
  exit criterion on real data are open): attribute cost to repositories, group them into
  projects, compare them over time, split a project by vendor and model,
  versioned model prices with price-change markers, billing statements
  and estimates.
- [Insights dashboard plan](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/insights-dashboard.md) — design and
  decisions for the QlikView-style associative dashboard across every
  provider: cost and tokens, tool calls and failures, and security
  signals (risky commands, anomalies, behavior changes) that say what
  happened, when and why.
- [VS Code extension plan](plans/vscode-extension.md) — Phase 10
  (code and docs done through step 10.11; screenshots and release pending): AI Credits
  Analyzer, a separate, Copilot-only VS Code extension in
  `packages/vscode-extension` that shares code with this standalone app
  (Agent Cost Analyzer). It covers the code analysis, the test-first steps
  with their status, the product boundary, and shipping to the Marketplace
  and Open VSX.
- [VS Code extension manual checks](plans/vscode-extension-manual-checks.md) —
  record of the owner's hand checks before step 10.17 automated them, what
  each suite now covers, and the two checks that stay manual (remote
  windows, screenshots); none gates a release.
- [Classic subagent credits implementation plan](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/classic-subagent-credits-implementation.md) —
  step 10.19 (planned, owner decisions accepted 2026-11-12): tasks SA0 to
  SA17 that fold subagent runs into the totals, with UI checks, threat-model
  rows and risks.
- [Monthly allowance plan](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/monthly-allowance.md) — step 10.21
  (planned): a user-set monthly AI Credits allowance with a status-bar gauge
  and a Sessions row in the extension.
- [Docs refresh and demo recordings plan](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/docs-refresh-and-demo-recordings.md) —
  steps 10.22 and 10.23: README and User Guide updates, then GIF demos
  recorded by wdio, Playwright and Claude Desktop under Xvfb.
- [Demo recordings for the 1.0 features](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/demo-recordings-1.0.md) —
  proposal (owner review): which 1.0 features extend an existing demo
  scene, which get a new recording (npx quick start, the app's allowance
  gauge, savings in the chat), which scenes are stale, and their fixtures.
- [Savings report plan](plans/savings-report.md) — Phase 16: a
  ranked list of what to change to spend less, with estimated savings.
  Increment 1 (the Savings tab in both products) is built; Increment 2 (an
  MCP tool and view) is planned.
- [Classic subagent credits plan](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/classic-subagent-credits.md) —
  step 10.19's design: counting the AI Credits that classic Copilot Chat subagents
  log to sibling files next to `main.jsonl`, with measured impact, format
  facts, options and open questions.
- [Claude Code subagents plan](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/claude-code-subagents.md) — 1.0
  criterion C15 (approved 2026-11-14): counting the usage in Claude Code's
  `subagents/` transcripts in every total, with the CS0 spike's findings,
  owner decisions and a real-data check.
- [npm package plan](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/npm-package.md) — 1.0 criterion C8 (approved
  2026-11-14): the standalone app on npm as `agent-cost-analyzer`, trusted
  publishing, and the owner's placeholder publish (NP0).
- [MCP client setup plan](plans/mcp-client-setup.md) — Phase 18
  (approved 2026-11-18): `agent-cost-analyzer mcp install` for six MCP
  clients, a "Connect an agent" web panel, the MCP Registry, a `.mcpb`
  bundle and a Claude Code plugin.
- [Monthly allowance in the standalone app](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/monthly-allowance-standalone.md) —
  1.0 criterion C9, step 10.21's MA13 (approved 2026-11-14).
- [Subagent tool-audit plan](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/subagent-tool-audit.md) — 1.0 criterion
  C10, step 10.20 (approved 2026-11-14): classic subagent tool calls in the
  audit and security findings.
- [Savings Increment 3 plan](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/savings-increment-3.md) — 1.0 criterion
  C11 (approved 2026-11-14): pi, per-tool tokens, per-session figures and
  titles.
- [Automated pre-release UI gate](plans/release-ui-gate.md) —
  step 10.17 (planned): no hand checklist gates a release; wdio for VS
  Code and Copilot, Playwright for web.
- [VS Code UI automation plan](plans/vscode-ui-automation.md) —
  step 10.16 (merged): automating the manual
  checks that need a real VS Code window with `wdio-vscode-service` under
  xvfb. §8: demo recording commands, privacy rules and the GIF budget.
- [Ledger v2 plans](plans/ledger-v2/): design system and architecture change, phases 0 to 7 (not a product phase).
- [pi-system-prompt-logger](../packages/pi-system-prompt-logger/README.md) —
  optional Pi coding-agent extension, vendored in this repo, that captures
  pi's assembled system prompt to a JSONL sidecar log so Analyze mode's
  system prompt inspector shows the exact prompt pi sent (pi's own saved copy omits other extensions' additions). `npm run configure`
  offers to build and install it for you; see that README for manual
  install steps or to change the install location.

- [Implementation plan status (Gantt)](implementation-plan-gantt.md): current
  phase status, percentages and open items.
- [Contributing](../CONTRIBUTING.md): how to propose and test a change.
