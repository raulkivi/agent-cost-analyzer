# Architecture overview: Agent Cost Analyzer and AI Credits Analyzer

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

This is the short overview. The detail lives in [architecture-reference.md](architecture-reference.md), whose section numbers are used below. Status lives in the [Gantt chart](implementation-plan-gantt.md), not here.

## What the system is

- Agent Cost Analyzer is a local, read-only app that shows what agentic coding sessions cost: prompt caching, token accounting and turn-by-turn usage.
- It reads the logs of GitHub Copilot Chat in VS Code, Claude Code, pi and mitmproxy captures, and it ships a Learn mode with bundled scenarios.
- One Node.js server normalizes every source into the same domain shape and serves it to the React app, the MCP App views, the MCP server and the VS Code extension.
- AI Credits Analyzer is the Copilot-only VS Code extension built on the same server and domain packages.
- See [vision.md](vision.md) for scope and non-goals.

## Guiding constraints

The numbers match [section 2 of the reference](architecture-reference.md#2-guiding-constraints-carried-from-the-vision), which holds the full text.

1. Local-only and offline-first: only local sources are read, and nothing is fetched from a network.
2. A local server is required, because a browser cannot read local files.
3. Visualization is decoupled from data loading.
4. Learn and Analyze modes share one visual language and one data shape.
5. Parsing of `main.jsonl` is defensive and tolerant of version changes.
6. Unknown is shown as unavailable, never as zero or a fabricated figure.
7. Single developer, single machine; the app writes only its own settings folder, except the explicit `mcp install` command.
8. Rich `main.jsonl` content is opt-in, so "no usage found" is the expected default case.
9. The app checks its own prerequisites at startup and on demand.
10. A retention window of at least 200 logged sessions is recommended.
11. Development follows TDD and module design follows SOLID.
12. Analyze ingestion is provider-extensible without changing the session API.

## Diagrams

Each diagram type the repo requires is shown once here. The reference holds the others.

### System context

![System summary](diagrams/1-system-summary.drawio.svg)

The browser tab and the MCP client reach the Express API and the MCP stdio server on `127.0.0.1` with no authentication. Both read the same local files (VS Code, Claude Code, pi and mitmproxy data) and write only the app's own `settings.json`. The one trust boundary is the user's machine, and the chat model off the machine sees only redacted, truncated tool results (constraints 1 and 7). The diagram is kept in [threat-model.md](threat-model.md).

### Runtime components

![High-level system overview](diagrams/3-high-level-system-overview.drawio.svg)

The browser talks only to the local HTTP server, which normalizes Learn scenarios and Analyze sessions into the same domain shape. A log-provider registry selects the VS Code, mitmproxy or pi-agent provider, and a config-check service reads the VS Code settings at startup and on demand (constraints 2, 3 and 9). The diagram shows the dev shape; the npm package serves the API and the built app from one loopback origin. See [section 3](architecture-reference.md#3-high-level-system-overview).

### Packages and dependencies (container and component)

![Packages and their dependencies](diagrams/4-0-packages-and-dependencies.drawio.svg)

Arrows point from a package to what it depends on at build time. `domain` depends on nothing, and `ui-kit` and `charts-core` depend on `domain` only. `web` and `mcp-apps` render through `ui-kit` and `charts-core`, `server` owns the providers and the API, and `vscode-extension` and `cli` wrap `server`. The one dashed arrow is a known failure, `mcp-apps` to `web`, judged by `scripts/package-boundaries.test.mjs` (constraint 11). See [section 4.0](architecture-reference.md#40-packages-and-their-dependencies).

### Session listing through the VS Code provider (sequence)

![VS Code provider flow](diagrams/6-2-2-vs-code-provider-flow.drawio.svg)

The frontend calls `GET /api/sessions`, the server asks the VS Code provider, and the provider reads the SQLite store on every call. A per-file session cache serves a hit and rebuilds on a miss by streaming `main.jsonl` through the jsonl adapter and `session-enricher`. Missing usage is returned as unavailable with a reason (constraints 5, 6 and 8). The other flows (mitmproxy, pi, Claude Code, the startup check, replay) are in [section 6](architecture-reference.md#6-data-flow).

### Turn inspector (domain model)

![Turn inspector usage per round](diagrams/5-turn-inspector-round-usage.drawio.svg)

A `TurnInspectorDetail` owns ordered `Round`s, each with an optional `RoundUsage` made of `TokenCount` figures. Usage that no round shows is kept apart with a reason, and totals say how many rounds they cover. Every figure is a `known` or `unknown` union, never a default zero (constraint 6). This is one slice of the model; the full types are in [section 5](architecture-reference.md#5-domain-model).

### Provider-neutral ingestion (data flow)

![Provider-neutral ingestion](diagrams/6-2-1-provider-neutral-ingestion.drawio.svg)

Four local sources (VS Code, mitmproxy, pi and Claude Code) pass through the session cache into one provider each, and a vendor decoder registry handles mitmproxy exchanges. All providers end in the same normalized session records, which `session-enricher`, the stable session API and the shared Analyze UI consume (constraints 3 and 12). See [section 6.2.1](architecture-reference.md#621-provider-neutral-ingestion).

## Engineering practices

- Every module is built test-first: a failing test against its public contract, then the minimum code, then a refactor ([11.4](architecture-reference.md#114-testing-test-driven)).
- Extractors, decoders and providers have fixtures and contract tests, including unknown-vendor and missing-usage cases.
- Test files are type-checked with the production code, and `npm run typecheck` covers every workspace.
- Module boundaries follow SOLID ([11.5](architecture-reference.md#115-code-quality-solid)):
  - A new log source or vendor is added through a registry, never by changing API or UI control flow.
  - Any `LogProvider` can replace another without changing the enricher, the API or the UI.
  - `server` and `web` share `domain` types and schemas and never depend on each other.
- Package edges are checked by `scripts/package-boundaries.test.mjs`, and this overview is checked by `scripts/architecture-overview.test.mjs`.

## Keeping the documents current

- `AGENTS.md` requires the system context, container/component, sequence, domain model and data-flow diagrams to stay current; they live in the reference, and this overview embeds one of each.
- A change to a module boundary, an API contract or a constraint updates the reference and, when it changes one line here, this overview too.
- Why a design was chosen goes into a [decision record](decisions/README.md), not into this file.

## Packages

Each package is one workspace under `packages/`. "May depend on" is what `scripts/package-boundaries.test.mjs` allows.

| Package | Responsibility | May depend on |
|---|---|---|
| `domain` | Shared types, zod schemas and pure rules | nothing |
| `ui-kit` | Formatters, primitives and view helpers shared by `web` and `mcp-apps` | `domain` |
| `charts-core` | Chart models, the missing-data model and table data, with no React and no styles | `domain` |
| `web` | The React single-page app | `domain`, `ui-kit`, `charts-core` |
| `mcp-apps` | The MCP App chat views, built to one `views.html` | `domain`, `ui-kit`, `charts-core` |
| `server` | Local API, log providers, services and the MCP server | `domain` |
| `vscode-extension` | The AI Credits Analyzer extension host | `domain`, `server` |
| `cli` | The npm package `agent-cost-analyzer`; bundles `server` at build time | `server` |
| `cli-alias` | npm alias package for `cli` | `cli` |
| `pi-system-prompt-logger` | Vendored pi extension that logs the system prompt to a sidecar file | nothing |

## Where to find the detail

| Topic | Reference section |
|---|---|
| Purpose and scope | [1](architecture-reference.md#1-purpose--scope) |
| High-level system overview and the npm package entry | [3](architecture-reference.md#3-high-level-system-overview) |
| Component breakdown: packages | [4.0](architecture-reference.md#40-packages-and-their-dependencies) |
| Local server (providers, services, routers) | [4.1](architecture-reference.md#41-local-server-backend) |
| Frontend, view state and feature folders | [4.2](architecture-reference.md#42-frontend-spa) |
| Shared domain package | [4.3](architecture-reference.md#43-shared-domainschema-package) |
| MCP App views | [4.4](architecture-reference.md#44-mcp-app-views-package-packagesmcp-apps-phase-12) |
| UI kit and chart core | [4.5](architecture-reference.md#45-ui-kit-package-packagesui-kit-ledger-v2-phase-1), [4.6](architecture-reference.md#46-chart-core-package-packagescharts-core-ledger-v2-phase-4) |
| Domain model | [5](architecture-reference.md#5-domain-model) |
| Data flow: Learn mode, Analyze mode and each provider | [6](architecture-reference.md#6-data-flow) |
| Session cache | [6.2.7](architecture-reference.md#627-session-cache-ledger-v2-task-62b) |
| Startup configuration check | [6.3](architecture-reference.md#63-startup-configuration-check) |
| Cost by repository and project, replay, savings report | [6.4](architecture-reference.md#64-cost-by-repository-and-project-phase-15), [6.5](architecture-reference.md#65-session-replay-phase-14), [6.6](architecture-reference.md#66-savings-report-phase-16) |
| Parsing `main.jsonl` | [7](architecture-reference.md#7-mainjsonl-parsing-strategy) |
| API design | [8](architecture-reference.md#8-api-design) |
| Technology stack and project structure | [9](architecture-reference.md#9-technology-stack), [10](architecture-reference.md#10-proposed-project-structure) |
| Performance, security, graceful degradation | [11.1](architecture-reference.md#111-performance), [11.2](architecture-reference.md#112-security), [11.3](architecture-reference.md#113-graceful-degradation) |
| Testing guardrails (TDD) and code quality (SOLID) | [11.4](architecture-reference.md#114-testing-test-driven), [11.5](architecture-reference.md#115-code-quality-solid) |
| Dependency management | [11.6](architecture-reference.md#116-dependency-management) |
| VS Code extension | [12](architecture-reference.md#12-vs-code-extension-ai-credits-analyzer-phase-10) |
| Open architecture decisions | [13](architecture-reference.md#13-open-architecture-decisions) |
| Step-by-step notes on how past phases were built (not kept current) | [history.md](history.md) |

## Decisions

Each record states the context, the decision and its consequences. The [index](decisions/README.md) lists them in the same order.

| Number | Decision | Outcome | Status |
|---|---|---|---|
| [0001](decisions/0001-hash-routes-for-navigation.md) | Hash routes for navigation | Navigation uses hash routes from a pure route model; the route decides what the shell shows. | Accepted (partly implemented) |
| [0002](decisions/0002-state-in-feature-hooks-and-the-route.md) | State in feature hooks and the route | Each feature keeps its state in React hooks; the route is the only shared state. | Accepted (implemented) |
| [0003](decisions/0003-shared-ui-kit-package.md) | Shared UI kit package | `packages/ui-kit` holds the formatters, primitives, view helpers and contrast math for `web` and `mcp-apps`. | Accepted (partly implemented) |
| [0004](decisions/0004-charts-core-package.md) | Charts core package | `packages/charts-core` computes scales, layout, the missing-data model and table data; renderers stay thin. | Accepted (partly implemented) |
| [0005](decisions/0005-hatched-gap-for-missing-data.md) | Hatched gap for missing data | A period or turn with no known figure is a hatched gap labeled "unknown", never zero. | Accepted (partly implemented) |
| [0006](decisions/0006-measure-then-cache-parsed-sessions.md) | Measure first, then cache parsed sessions | Measure first; cache parsed sessions by path, size and modified time only if a budget is missed. | Accepted (partly implemented) |
| [0007](decisions/0007-router-per-feature-on-the-server.md) | One router per feature on the server | Each server feature is one transport-neutral router; `ApiService` stays the facade. | Accepted (implemented) |
| [0008](decisions/0008-short-overview-with-decision-records.md) | Short overview with decision records | A short overview plus one decision record per decision replaces the single long document. | Accepted (partly implemented) |
| [0009](decisions/0009-ledger-design-tokens.md) | Ledger design tokens | Apply the planned Ledger token migration instead of redesigning the styles. | Accepted (partly implemented) |
| [0010](decisions/0010-architecture-overview-and-reference.md) | Architecture overview and reference | `architecture.md` is the overview, `architecture-reference.md` the detail, and history goes to `history.md`. | Accepted (partly implemented) |
| [0011](decisions/0011-locale-numbers-and-analyse-label.md) | Locale-following numbers and the "Analyse" label | Figures follow the system locale and tests pin one; the chat views' "Analyse" button keeps its spelling. | Accepted (no code change) | <!-- codespell:ignore analyse -->
