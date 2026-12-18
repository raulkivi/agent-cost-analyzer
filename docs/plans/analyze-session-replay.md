# Phase 14: Replay a real Analyze session on another model

**Last changed:** 2026-12-18 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

**Status: built (8 of 9 steps); the owner's review is open.** Steps
14.0–14.7 are done (2026-11-07) and shipped from extension 0.4.0 and app
0.10.0; step 14.8's docs are written. Open: the owner's review of the docs,
the extension guide's replay screenshots (the User Guide's are done). The
§13 exit check passed on the owner's logs and the owner signed it off on
2026-11-14; after C15 counted Claude Code subagent runs it passed again (PR
#401) and the owner signed off the changed output on 2026-11-17. The owner decided D1, D2, D4, D5
and D7 on 2026-11-07; D3, D6 and D8 take the recommendation, open for the
owner to revisit (§11).

The question this answers: **"What would this real session have cost on
another model?"** It reuses Phase 13's simulator
([vendor-aware-learn-simulation.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/vendor-aware-learn-simulation.md),
decision D18 there) on the token shape of a session the user really ran.
The measured figures always stay next to the replay, and the replay is
labelled **Simulated** (implementation-plan.md, Phase 14).

## Contents

1. Context
2. Goals and non-goals
3. What the user sees
4. How a replay works
5. What each provider gives
6. Assumptions a replay makes
7. Pricing and currency
8. Architecture (SOLID)
9. API, RPC and MCP
10. Testing, privacy, risks
11. Decisions
12. Implementation steps (TDD, each with an exit criterion)
13. Exit criterion

## 1. Context

- **Phase 13** built a simulator that, given a `ScenarioScript` (per step:
  idle gap, new tokens by kind, output, events), a vendor profile and a
  model, decides each request's cache read, write and miss from that
  vendor's documented rules and prices it from the profile (USD per million
  tokens; AI Credits = USD × 100). It runs Learn mode's 18 scripts.
- **Step 13.5a** already turns real logs into scripts: `scriptFromCapture`
  (`services/learn-simulation/calibration/replay.ts`) takes one request
  series (gap, uncached, cache read, cache write, output) and derives each
  step's new tokens. Over 15,320 real Claude Code requests the simulator
  agreed with the recorded cache reads in 99.8% of requests
  ([learn-calibration-findings.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/learn-calibration-findings.md)).
  Phase 14 is that path, made general, run on any Analyze session, with the
  target model chosen by the user.
- **Phase 15** priced turns from a dated price book and left "estimate on
  another model" to this phase (its decision D17).

## 2. Goals and non-goals

**Goals**

- G1. For one Analyze session, replay it on a chosen model (any model a
  vendor profile documents caching for) and show per turn and in total what
  it would have cost, beside what it did cost.
- G2. Compare one session across several models at once (as Learn's
  Vendors tab does for a scenario).
- G3. Say plainly what a replay can't know (§6) and how much of the session
  it covers; never invent a figure for a turn whose tokens are unknown.
- G4. A self-check: replaying a session on **its own model** must reproduce
  the measured cache reads within Phase 13's tolerance (D12 there: hit/miss
  exact, read within 5%). It is the evidence the replay of other models
  rests on, shown in the UI as "Replay matches the log on <model>: 98% of
  requests".

**Non-goals**

- Predicting how a different model would have *behaved*: more or fewer
  turns, longer or shorter answers, different tool calls. The replay keeps
  the session's shape; only caching and prices change (§6).
- Re-tokenising text for another vendor's tokenizer (no content is read;
  §6 A2).
- Live prices: the vendor profiles' and price book's sourced prices only.
- Writing anything: a replay is computed on request and never stored.

## 3. What the user sees

In Analyze mode, with a session open (the standalone app and the
extension, D5):

- A **Replay on** model picker beside the session title, the same
  component as Learn's `VendorPicker` (vendors with undocumented caching
  listed, disabled, with the reason, Phase 13 D1). A model its vendor
  retired on the price channel the replay is priced in (Claude Fable 5 on
  Copilot, Gemini 4 Argon on Google's API, say) is not listed there, nor in
  Compare models' Add model list, except the session's own model. The
  channel is the selected prices (Copilot prices, API prices) or else the
  session's: switching the prices re-filters both lists. If the switch
  retires the chosen model, the picker returns to "Off (measured only)" and
  a note beside it names the model, channel and date; the server's refusal
  reason shows for a request that still gets through.
- Choosing a model adds **Simulated** columns to the turns table next to
  the measured ones: cache outcome, cache read, AI Credits (and USD on
  hover). Measured columns stay as they are; the simulated ones carry a
  "Simulated" header badge and a dashed cell style, readable in every theme.
- A **summary card**: measured total, simulated total, the difference, the
  coverage ("38 of 40 turns replayed; 2 had no token data"), the self-check
  result, and the assumptions (§6) behind a disclosure, with sources.
- A **Compare models** view (D4): the session's total on its own model and
  on each vendor's default model plus any the user adds, as a table with a
  bar per model; unknowns as "unknown", never 0.

Mock-ups are drawn and approved before UI code starts (as Phase 15's step
15.8), following the Industry design system and the VS Code themes.

## 4. How a replay works

1. **Request trace.** The provider's log, reduced to one record per LLM
   request in the session's main chain: time, model, uncached input, cache
   read, cache write (and 1-hour writes), output, reasoning. No text. A
   Copilot or Claude Code "turn" is several requests (`Turn.usage.roundsCount`),
   so a per-turn sum isn't enough: cache reads happen between requests.
2. **Script.** `RequestTraceScripter` turns the trace into a
   `ScenarioScript`, generalising `scriptFromCapture`:
   - new tokens per request = this input − previous input − previous output;
   - a **shrinking prompt** (negative delta) becomes a `compaction` event
     with the new prompt as its summary, or `clear` when the turn's
     `triggeredEvent` says so (13.5a skipped these 17 sessions; replay
     can't);
   - a **model change** becomes `model-switch`;
   - 1-hour cache writes become `extended-ttl`;
   - sub-agent (sidechain) requests are left out of the main chain and
     reported as not replayed (D6).
3. **Simulate.** `simulateScenario(script, { profile, modelId, harness })`
   as in Learn, with the session's harness (`claude-code`, `vscode-local`,
   `copilot-agent-host`) so harness cache defaults apply (Phase 13's 1-hour
   Claude Code decision).
4. **Align.** Simulated requests are summed back into the session's turns,
   so each turn row has its measured and simulated figures side by side.
5. **Self-check.** The same script on the session's own model, compared
   request by request with the trace (G4).

## 5. What each provider gives

| Provider | Per-request trace | Cache write | Gaps | Replayable |
|---|---|---|---|---|
| Claude Code | Yes, every assistant message's `usage` (13.5a extractor) | Yes, incl. 1-hour | Yes | Fully |
| Copilot, Agent Host | Yes, the Copilot CLI event log's usage records (10.15) | Usually | Yes | Fully |
| Copilot, local harness | Yes, `main.jsonl` request spans (13.5a extractor) | Only with `agent-traces.db` | Yes | Yes; cache writes inferred when absent (§6 A4) |
| pi | Yes, per assistant message | Yes | Yes | Yes (pi has no real capture yet: Phase 11) |
| mitmproxy | Yes, one exchange per request | Per vendor decoder | Yes | Yes, for decoded exchanges |

A session (or request) with unknown input or output tokens can't be
replayed; it's counted in the coverage with its reason (constraint 6).

## 6. Assumptions a replay makes

Each is shown with the replay, worded for a person, with its confidence.

- **A1. Same conversation.** The other model is given the same prompts and
  answers with the same number of output and reasoning tokens. (It wouldn't:
  it's the comparison's main caveat.)
- **A2. Same token counts.** The session's token counts are kept as they
  are, though another vendor's tokenizer would count the same text
  differently (no content is read to re-count it, and no vendor publishes a
  conversion we could cite). D3's option (b) adds a per-vendor factor where one is
  documented.
- **A3. Cold start.** The first request reads nothing from cache, though in
  reality other sessions may have left the tools and system prompt warm
  (13.5a's cross-session finding).
- **A4. Inferred cache writes.** Where the log records no writes (Copilot
  local without `agent-traces.db`), writes are what the rules say they'd be.
- **A5. Same harness.** The session's harness (tool definitions, cache
  breakpoints, lifetime defaults) is kept; only the model and its vendor's
  rules change.

## 7. Pricing and currency

Phase 13's profiles price from GitHub's Copilot price table (USD per
million tokens, shown as AI Credits). Phase 15's price book adds dated API
prices. A Claude Code user pays API or subscription prices, not Copilot's.
D2 decides which price a replay uses: the **channel
the session used** (Copilot sessions at Copilot prices, Claude Code and
API sessions at the vendor's API price from the price book, as of the
session's date), with the other one available as a switch.

## 8. Architecture (SOLID)

New code goes in `packages/server/src/services/session-replay/`:

- `RequestTrace` (domain schema): numbers only, per request.
- `RequestTraceSource` port, one adapter per provider, built from the two
  13.5a extractors (moved out of `calibration/`, which then uses them),
  plus pi, Agent Host and mitmproxy. Providers already read these files;
  the adapters reuse their readers (ISP: a narrow `readRequestTrace(id)`).
- `RequestTraceScripter` (pure): trace → `ScenarioScript`, with the events
  of §4.2. Replaces `scriptFromCapture`.
- `ReplayAligner` (pure): simulated requests → turns, with coverage.
- `SessionReplayService`: trace source + scripter + simulator + aligner +
  self-check, behind `ApiService`. Depends on ports only (DIP), so tests
  pass fakes.
- Domain `SessionReplay`: per-turn measured and simulated figures, totals,
  coverage, self-check, assumptions with sources, the model and price basis.

No change to the simulator's rules: a replay that disagrees with a log is
fixed in the rules or an assumption, as in 13.5a, never by special-casing.

## 9. API, RPC and MCP

- `GET /api/sessions/:id/replay?model&pricing&provider` → `SessionReplay`.
- `GET /api/sessions/:id/replay/compare?models&pricing&provider` → the
  session's total on each model, with coverage.
- Webview RPC methods with the same names, in the extension (D5).
- MCP (D7): `replay_session` (one model) and `compare_models_for_session`,
  read-only, with output schemas, in a new `replay` tool group; and Phase
  15's `estimate_cost` gains an optional `model` (its D17), estimating at
  that model's simulated cost per active day.

## 10. Testing, privacy, risks

- **TDD**, per architecture-reference.md §11.4: the scripter and aligner pure and
  property-tested (totals conserved, unknowns never 0); golden replays of
  the 13.5a fixtures; the self-check over every calibration fixture must
  pass at D12's tolerance (the phase's main evidence).
- **Usage scenarios** (as Phase 15 §12.4): replay a fixture session on two
  models in the standalone app (Playwright) and in the extension (wdio).
- **Privacy**: traces hold numbers only; nothing is written; the MCP tools
  return no text and redact paths as Phase 15's do.
- **Limits** (threat-model.md §4, step 14.0): `model`/`models` must be a
  vendor profile's model ids (400 otherwise), at most 10 models per compare,
  and a trace over 20,000 requests is refused with a reason. Tests for each
  come with the step that adds the route, RPC method or tool.
- **Risks**: the main one is over-trust. A replay can look precise while A1
  and A2 dominate the error. Mitigations: the Simulated label, the
  assumptions shown by default the first time, the self-check result, and
  wording that says "would have cost about".

## 11. Decisions

The owner answered D1, D2, D4, D5 and D7 on 2026-11-07, each with the
recommended option. D3, D6 and D8 weren't asked: they take the
recommendation and stay open for the owner to revisit.

| # | Question | Options considered | Decided |
|---|---|---|---|
| D1 | Which providers first? | (a) Claude Code and Copilot (both harnesses); (b) all five | **(a)** (owner, 2026-11-07): both are calibrated (13.5a); pi waits for Phase 11's real capture, mitmproxy follows |
| D2 | Price basis | (a) the session's own channel (Copilot or API, as of its date); (b) Copilot price table always; (c) API prices always | **(a)**, with a switch to the other (owner, 2026-11-07) |
| D3 | Tokenizer differences | (a) keep counts, state the assumption; (b) a sourced per-vendor factor; (c) show a ± range | **(a)** now; (b) only where a vendor documents a ratio (recommendation; owner may revisit) |
| D4 | Views | (a) Replay on one model, in the turns table; (b) plus Compare models | **(b)** (owner, 2026-11-07) |
| D5 | Products | (a) standalone first; (b) both at once | **(b)** (owner, 2026-11-07) |
| D6 | Sub-agents | (a) main chain only, sub-agents counted as not replayed; (b) replay each sub-agent chain separately | **(a)** first; (b) later (recommendation; owner may revisit) |
| D7 | MCP | (a) none yet; (b) `replay_session` and `compare_models_for_session`; (c) (b) plus `estimate_cost` with `model` | **(c)** (owner, 2026-11-07): closes Phase 15's D17 |
| D8 | Self-check visibility | (a) shown in the summary card; (b) only in tests | **(a)** (recommendation; owner may revisit) |

## 12. Implementation steps (TDD, each with an exit criterion)

| Step | Work | Exit criterion |
|---|---|---|
| 14.0 | Decisions D1–D8 (§11, recorded 2026-11-07); threat-model rows for the new read routes, RPC methods and MCP tools | Threat model updated. Done 2026-11-07: §4 and §6 rows and the §9 bullet, marked "plan" |
| 14.1 | Domain `RequestTrace` and `SessionReplay` schemas | Schema tests pass. Done 2026-11-07: `request-trace.ts` (strict records, numbers only; indexes, times and turns never go back; 1-hour writes within all writes; untraced turns with reasons) and `session-replay.ts` (always `simulated: true`; a turn is replayed or has a reason; unknown totals null, never 0, with the difference null too; coverage and the self-check bounded; at most 10 compared models); 18 tests |
| 14.2 | `RequestTraceSource` for Claude Code and Copilot (local and Agent Host), the 13.5a extractors moved and reused | Each provider's fixture gives the expected trace; calibration tests unchanged. Done 2026-11-07, see the note below |
| 14.3 | `RequestTraceScripter` with compaction, clear, model switch and 1-hour events; replaces `scriptFromCapture` | Property tests; the 17 shrinking-prompt sessions' shapes replay without error; calibration still 99.8%. Done 2026-11-07, see the note below |
| 14.4 | `ReplayAligner`, `SessionReplayService`, self-check, pricing per D2 | Golden replays of the fixtures; self-check passes at D12 on every calibration fixture. Done 2026-11-07, see the note below |
| 14.5 | API routes, RPC, MCP tools (per D7) | Route, RPC and MCP tests (schemas, read-only, redaction). Done 2026-11-07, see the note below |
| 14.6 | Mock-ups (Replay on, Simulated columns, summary card, Compare models) in both products' themes | Owner approves the boards. Done 2026-11-07: drawn and approved by the owner, see the note below |
| 14.7 | UI in the standalone app and the extension (per D4, D5) | Component, axe and keyboard tests; UI check in three VS Code themes; usage scenarios pass in `web-e2e` and `extension-ui`. Done 2026-11-07, see the note below |
| 14.8 | Docs: architecture-reference.md, User Guide, extension guide, vision | Owner reviews. Written 2026-11-07, see the note below; the owner's review open |

### 12.1 Step notes

**14.2 (done 2026-11-07).** Request traces for Claude Code and both Copilot
harnesses.

- **Port.** `RequestTraceReader` is an optional `LogProvider` capability
  (`canReadRequestTrace`, ISP), implemented by `ClaudeCodeLogProvider` and
  `VscodeLogProvider` (classic store first, then Agent Host through an
  optional `CopilotSessionSource.readRequestTrace`). pi and mitmproxy don't
  implement it (D1).
- **Same turns as the session.** Each trace reuses its provider's own turn
  building: Claude Code's active branch, turn grouping and rounds;
  the local harness's debug-log alignment to the store
  (`alignLogTurnsToStore`, store rows plus placed log turns); Agent Host's
  `segmentCopilotTurns`, as the turn inspector. A test per provider checks
  the trace's turns against `readSession`'s.
- **Builders** (pure, tested over the providers' fixtures):
  `buildClaudeCodeRequestTrace`, `buildLocalRequestTrace`
  (`data-sources/jsonl/`), `buildAgentHostRequestTrace`
  (`services/session-enricher/`).
  - A turn is traced whole or not at all, and an untraced turn keeps its
    reason: no usage, no request, not in the debug log, a log turn that
    can't be placed, or a turn the matcher couldn't place.
  - Times are kept in order, and a model change is a `model-switch` event.
  - Sub-agent calls are left out of the main chain (D6).
- **Domain change.** `TraceRequest.cacheWrite` is nullable. Copilot's local
  harness records no writes without `agent-traces.db`, and Agent Host flags
  unreliable writes (`cacheDetailsReported: false`). Then the writes stay in
  `uncachedInput` and step 14.3 infers them (A4), rather than a made-up 0.
- **Deviation from the plan.** The 13.5a calibration extractors are not
  moved. They read whole files across branches and store 5-minute and
  1-hour writes separately, while a trace follows the session's active
  branch and turns with the 1-hour writes inside all writes. Reusing them
  would have changed calibration; the traces reuse the providers' readers
  instead, and calibration is unchanged (its 25 tests pass).

**14.3 (done 2026-11-07).** `scriptFromRequestTrace` (and the injectable
`RequestTraceScripter`) in `services/session-replay/request-trace-scripter.ts`.

- **Rules.** Input = uncached + read + write (a null write is already in the
  uncached input, A4); carried output = output − reasoning (reasoning is
  billed, never carried). New tokens = this input − previous input −
  previous carried output. A `clear` event goes on its own request; a shrink
  or a `compaction` event puts `compaction {summaryTokens}` on the request
  before (the simulator applies it after that request). The static prefix is
  the smallest prompt the messages were ever reset to (never more than the
  first prompt), split half tools, half system as 13.5a did. A model change
  is read from the model id (first model primary, any other cheaper);
  `extended-ttl` starts on the first request with 1-hour writes.
- **Tests.** 23: examples for each rule and fast-check properties (the
  script parses; simulated, it never throws and every request's input is
  the trace's exactly; no shrink gives no compaction or clear; gaps
  round-trip). Calibration replays its captures through the scripter
  (`traceFromCapture`); `scriptFromCapture` is gone and `calibration.test.ts`
  is unchanged, with the same two known disagreements, so 13.5a's 99.8% holds.
- **The 17 shrinking-prompt sessions** are on the owner's machine, not in the
  repo. They were checked here against this machine's own real Claude Code
  logs instead (numbers only, nothing committed), which found three provider
  bugs, fixed in this step with the owner's go-ahead (2026-11-07):
  - a compaction's `compact_boundary` has `parentUuid: null`, so the branch,
    and with it Analyze and the trace, stopped at the latest compaction; the
    walk now follows `logicalParentUuid`, and the first request after the
    boundary carries a `compaction` event (the turn `triggeredEvent:
    "compaction"`);
  - `<synthetic>` assistant lines (all-zero usage) became fake requests and
    model switches; they are left out;
  - `isMeta` user lines opened a turn, splitting one response into two
    identical requests; they no longer do.

  After the fixes, a real 484-request session with a compaction replays
  without error on three models, every simulated input equals the log's,
  and on its own model the cache read is within 5% on 480 of 483 requests.
- **Open after 14.3.** A `/clear` inside a Claude Code file still starts the
  branch after it (no link back), and a file that begins with a compaction
  records no `compaction` event: both are recorded, not fixed. (The model-id
  mapping and model-switch pricing it also listed were settled in 14.4.)

**14.4 (done 2026-11-07).** `SessionReplayService` in
`services/session-replay/`, composing pure parts over narrow ports (DIP):

- **`ReplayModelResolver`.** A log's model id (`claude-opus-5-5`, a date
  suffix, `[1m]`, `copilot/`) resolves to a vendor profile's model through
  Phase 15's shared `candidateModelIds`; no near match is guessed, and a
  model whose caching is undocumented is refused (Phase 13 D1). A model the
  vendor retired stays in its profile (`ModelPrice.retirements`, one entry
  per channel), so `resolve` still finds it as a session's own model and its
  replay and self-check work for turns before and after the retirement.
  `resolveTarget` refuses it as a target once it is retired on the replay's
  price channel, with the date, unless it is one of the session's own models;
  the date comes from the service's injected clock. A retirement on a
  vendor's API channel is marked from the API price books, and an announced
  future date takes effect on that date.
- **Model switches.** On a target model the whole session runs on that one
  model (`withoutModelSwitches`, A1/A5). The self-check keeps them: the
  simulator's new `cheaperModelId` option runs the "cheaper" role on the
  session's own second model. With three or more models, or a second model
  in another profile, the self-check is null (the roles can't hold them).
- **Pricing (D2), `ReplayPricer`.** Through Phase 15's `CostPricer` at each
  request's date, list prices only (a contract applies to real use).
  "Session channel" keeps a Copilot session on Copilot (AI Credits) and moves
  any other channel to the target vendor's API (USD). An unknown channel is
  `pricing.channel: null` with its reason, and nothing simulated is priced
  (constraint 6; the domain schema gained the reason). The simulator now
  reports 1-hour writes as `extendedCacheWrite`, so they are priced at the
  1-hour rate (no rule changed, no Learn golden moved).
- **Measured figures** are the session's preferred figure per turn, as
  `get_session_cost` gives it, converted to the replay's currency at the one
  documented rate (1 AI Credit = $0.01).
- **`alignReplay`.** Requests are summed into the session's turns; a turn
  with any unknown request is not replayed, with the reason. Totals compare
  like with like: both are over the same turns (replayed, with known measured
  and simulated cost), and the coverage gives the rest with reasons.
- **Self-check (G4, D8), `replaySelfCheck`.** Calibration's own check: the
  first request is not compared (A3), the outcome must match and the read be
  within 5%. Through the service, every calibration capture gives exactly
  calibration's result: three pass, and the two known disagreements
  (`claude-code-39e87ae3` request 14, `claude-code-2e4ad1d9` request 20,
  explained in `calibration.test.ts`) still disagree there, so "passes on
  every calibration fixture" holds except where calibration itself records a
  disagreement. Harness cache defaults (on for replays, off in calibration)
  change no capture's result.
- **Compare.** Any model no profile lists refuses the whole comparison; more
  than 10 models (the session's own included) is a validation error for
  14.5's 400. The measured total is the own-model replay's.
- **Limits.** A trace over 20,000 requests is not replayed. The longest real
  traces seen are 484 requests (this machine) and 52 (the calibration
  captures); a synthetic 20,000-request trace scripts and simulates in about
  0.15 s, so the cap stays as a bound, not a cost problem.
- **Goldens.** Eight replays over the Claude Code, Copilot local and Agent
  Host fixtures, each on its own model and two others (Haiku 5.5, GPT-6.1
  Sol), in `__golden__/`. The fixtures predate the price book, so the golden
  test shifts every time by one offset into 2026-10-21 (gaps and order
  unchanged, so caching is the same). The hand-written fixtures' tiny prompts
  (one under Sonnet 5's 1,024-token minimum) make some own-model self-checks
  fail, which is the rules being right about fixtures that aren't real logs;
  the real Copilot local log passes 3 of 3.

**14.5 (done 2026-11-07).** One wiring, `composition/create-session-replay.ts`,
in all four places (the standalone app and its MCP server, the extension
and its MCP server).

- **HTTP.** `GET /api/sessions/:id/replay?model&pricing&provider` and
  `/replay/compare?models&pricing&provider`, through `ApiService`'s
  `getSessionReplay` and `compareSessionReplay`. The query parsers
  (`services/session-replay/replay-query-params.ts`, model ids of at most
  100 characters, 1 to 10 models, the pricing enum) give HTTP, RPC and MCP
  the same messages. An unknown model or too many models is a 400; an
  unknown session, or one that can't be replayed (a provider with no
  traces, an empty trace, more than 20,000 requests), is a 404 with the
  reason: the shared error set has no 422, and this matches the system-prompt
  route's 404 for a session that lacks the artifact. GET only; no paths in
  any body; the loopback host guard applies (`app.replay.test.ts`).
- **RPC.** `getSessionReplay` and `compareSessionReplay` in `domain/rpc.ts`
  with strict params and, a first for the RPC table, result schemas
  (`apiMethodResultSchemas`) the web client parses answers with
  (`web/src/api-client/replay.ts`); the extension's dispatcher routes them
  to the same ApiService methods.
- **MCP (D7).** A `replay` tool group with `replay_session` and
  `compare_models_for_session` (read-only, domain output schemas, errors as
  tool errors with the reason), in both servers: 21 tools in the standalone
  server, 19 in the extension's. `estimate_cost` takes an optional `model`:
  the project's sessions in the window (at most 200) are replayed on it and
  each turn's priced figure is replaced by its simulated cost, then the
  unchanged estimate rules apply (D16, D18); the answer carries a
  `simulation` block (coverage, self-check counts, assumptions) and is
  priced as of each session's dates on its own channel (D2), not today.
  `GET /api/estimates` doesn't take `model` yet (only MCP was asked for, D7).
- **Tests.** Route, RPC, dispatcher, web client and MCP tests, and
  `mcp/security.test.ts` now runs its read-only and no-path/no-credential
  checks over the replay tools and `estimate_cost` with a model.

**14.6 (done 2026-11-07: drawn, and approved by the owner with no change
requests).** Five boards on a
Design canvas, **https://claude.ai/artifact/Qv3dWr3J3RybfDsAzTKUxM**
(private until the owner shares it from the page's Share menu; reviewers
comment on the canvas), with versioned copies in
[mockups/session-replay/](mockups/session-replay/) (`.dc.html` files
rendered by the canvas, not standalone pages). All numbers are sample data;
model ids are the vendor profiles' own.

| Board | File | Shows |
|---|---|---|
| 1 | `Main.dc.html` | Analyze with a Claude Code session open: the Replay on picker (vendors grouped; Moonshot AI and Microsoft disabled, caching undocumented), a summary strip (measured, simulated, difference, coverage, self-check, price line), the turns table with a dashed **Simulated** column group (cache outcome as word and icon, cache read, cost), a turn not replayed with its reason, and the selected turn's simulated note in the Explanation tab. Tweaks: replay off or on, the selected turn |
| 2 | `Summary.dc.html` | The replay summary panel: totals over the same turns, the price channel and date with a switch, coverage with reasons, the self-check sentence and its rule, the assumptions A1–A5 with confidence (A4 greyed when unused). Tweaks: self-check passed or failed, API or Copilot prices |
| 3 | `Compare.dc.html` | Compare models: a ranked table and one-hue bars (the session's own model hatched and outlined, a measured reference line, an unknown total as "unknown" with its reason), Add model with the 10-model cap, the pricing note (another vendor's model moves to that vendor's API) |
| 4 | `States.dc.html` | The picker open, loading with Cancel, not replayable (a pi session; over 20,000 requests), no price channel, no price on that date, a request error with Retry, no self-check (three models; no vendor profile) |
| 5 | `VsCode.dc.html` | The extension's panel at a compact width with a Copilot session: Replay on, the summary line, the price switch, the turns table with the Simulated group behind Columns, and Compare models with inline bars. Tweaks: Dark Modern, Light Modern, High Contrast; replay or compare view |

**14.7 (done 2026-11-07).** Replay on and Compare models in the Analyze view
of both products (one web UI; the extension's webview runs it over RPC),
behind a new product feature `sessionReplay` (on wherever `ApiService` has a
replay service: always in the standalone app, with the bundled price book in
the extension), following the approved boards.

- **Components** (`packages/web/src/components/replay/`): `ReplayOnPicker`
  (Learn's `VendorPicker`, now with optional label, id, placeholder, excluded
  and marked models, and an "Off (measured only)" first choice; disabled
  with the server's reason for pi and mitmproxy, D1), `ReplaySummaryStrip`,
  `ReplaySummaryPanel` (a dialog; the assumptions open the first time a
  viewer opens it, `replayAssumptionsSeen` in view-state storage),
  `ReplayTurnNote` in the Explanation tab, `ReplayStatus` (loading after
  300 ms with Cancel, not replayable, errors), one `SimulatedBadge`, and
  `CompareModelsView` with `charts/ReplayCompareBars.tsx`.
- **Turns table**: a "Simulated · <model>" group of three columns
  (`replayCache`, `replayCacheRead`, `replayCost`) with dashed cells in every
  theme (High Contrast: contrastBorder, no fill); the simulated cost can't be
  hidden and stays visible at narrow width; a turn not replayed shows its
  reason across the group.
- **State**: `use-session-replay`, `use-analyze-replay` (model, pricing,
  panel and compare per session, reset on a new session; one pricing value
  for the strip, the panel and compare), `use-replay-comparison`.
- **Transports keep the API's message**: `ApiRequestError` carries the status
  and the server's text, so a 404's "can't be replayed" reason and a 400's
  message reach the view.
- **Tests**: component, App, axe (all four theme fixtures) and keyboard tests;
  the extension's UI check has three replay scenarios and passes 405 of 405
  checks in Dark Modern, Light Modern and High Contrast at every width (it
  found `.table-scroll` needed `position: relative` for a screen-reader-only
  header at 600 px). Usage scenario R1 in `web-e2e`
  (`e2e/specs/r1-replay-on-two-models.spec.ts`: a Claude Code fixture
  session replayed on two models, every figure equal to the API's, the
  summary's focus handling, Compare models, axe) passes; R1 in
  `extension-ui` (`test/ui/specs/r1-replay.e2e.ts`: two models, Compare
  models, WCAG AA in three themes) typechecks and first runs in CI (the
  VS Code download is blocked in this environment).
- **Open**: axe in R1 leaves out the session list, which has two violations
  unrelated to replay (each card's accessible name is its title alone, and
  the advice checkbox is under 24 px).

**14.8 (written 2026-11-07; the owner's review open).**

- **architecture-reference.md**: §4.1 and §4.2 module rows for every Phase 14 module,
  §5's `RequestTrace`, `SessionReplay`, `SessionReplayComparison` and
  `ProductFeatures.sessionReplay`, a new §6.5 "Session replay (Phase 14)"
  (the data flow, the rules a maintainer needs, provider coverage, the open
  gaps), the §6.4 product table row, the §8 routes, RPC methods and MCP
  counts (21 and 19 tools), and one line each in §11.2, §11.4 and §12.
  §6.5's diagram is a text block (the other §6 sections' draw.io SVGs
  weren't made here).
- **vision.md**: replay in §3.2's Analyze capabilities with its caveat (A1)
  and the self-check, the extension's feature list, and §2's non-goals.
- **User Guide**: "Replaying a session on another model" (Replay on, the
  Simulated columns, the strip, the Replay summary, Compare models, which
  sessions can be replayed, the messages, never stored), the MCP table, the
  Estimate panel's pointer to `estimate_cost` with `model`, charts as tables,
  narrow windows and keyboard use. **The extension guide**: the same, shorter,
  with AI Credits at Copilot's prices by default and the compact panel.
  The READMEs and the extension's CHANGELOG list the feature.
- **Corrections found while writing**: sub-agent requests are left out of the
  main chain; only an Agent Host turn with nothing but sub-agent calls shows
  in coverage, with its reason, so §4's "reported as not replayed" holds for
  those turns only (D6). The strip's line for a missing self-check is neutral
  because `selfCheck: null` carries no reason.
- Screenshots: the User Guide has three replay shots (strip, summary,
  Compare models; `packages/web/e2e/support/screenshots.mts`). §6.5's
  diagram is draw.io. **Open**: the extension guide's replay shots (they
  need a real VS Code, `npm run screenshots` in the extension).

## 13. Exit criterion

For a real Claude Code session and a real Copilot session on the owner's
machine: replayed on their own model, the self-check matches the log at
Phase 13's D12 tolerance; replayed on two other models, the Analyze view
shows measured and Simulated figures side by side with coverage and
assumptions, the Compare models view ranks the models, and MCP gives the
same totals as the UI.

**Checked by an automated test (owner decision 2026-11-14, a 1.0
criterion, C3 in [implementation-plan.md](../implementation-plan.md#100-release)):**

- A `REAL_DATA` test over the owner's logs, skipped unless `REAL_DATA=1`
  and part of `npm run test:real-data`, as `savings-exit.real.test.mts`.
- Its oracle reads the raw Claude Code and Copilot logs and the bundled
  price book, with no code from the request-trace builders, the replay
  service or the pricer, and rebuilds each session's measured totals.
- It asserts the self-check against that oracle at D12's tolerance,
  measured and Simulated figures with coverage and assumptions side by
  side, the compare ranking, and equal totals from the UI's API and the
  MCP tools.
- The owner signs off its output; the test alone does not mark the
  criterion met.

**The check (built 2026-11-14, task V3): `npm run test:real-data:replay`**,
also part of `npm run test:real-data`
(`packages/server/scripts/replay-exit.real.test.mts`, oracle
`replay-oracle.mts` with unit tests). It samples the newest sessions of each
provider with a request trace (Claude Code, Copilot's local harness, Agent
Host; 10 each by default, `REAL_DATA_REPLAY_SAMPLE`), replays each on its
own model and two others, and compares with the oracle. The oracle reads the
raw logs (Claude Code JSONL, `main.jsonl`, the Copilot CLI's
`events.jsonl`) and the bundled price book, and recomputes per session:

- the turns, the main agent's requests per turn, the turns left out (no
  request, incomplete counts, helpers only), the subagent runs left out (Claude
  Code's from the `subagents/` folder, with their tokens) and Copilot local's
  helper agents' requests;
- each turn's logged cache read, the read the own-model replay must
  reproduce (the first request left out, A3) and the recorded D12 outcome;
- each turn's measured cost: Claude Code priced from the API price book,
  Copilot's local harness billed AI Credits from `main.jsonl`.

It asserts: coverage lists exactly the oracle's turns left out, each with a
reason, and the oracle's request count; the subagent runs of Copilot local and
Claude Code equal `coverage.subagentRuns` (Claude Code's also in tokens, and
absent where the oracle finds no run), and Copilot local's helper agents' requests and their AI Credits
equal `coverage.helperRequests`; measured cache reads are exact and measured costs
within 1e-9; a self-check that passes is confirmed turn by turn (reads
within 5%, same outcome), and at least one Claude Code and one Copilot
session pass; every replay is labelled Simulated with A1-A3 and A5 (A4 never
on Claude Code, exactly where Agent Host writes are unknown), unknown totals
null, never 0; Compare models ranks as the single replays do; the MCP tools,
the standalone API and (for Copilot) the extension's API give identical
answers; no answer holds the home path or a prompt's opening words; no
setting or log changes.

**Copilot local's chain is the main agent's (owner decision 2026-11-14,
from the first run's finding).** `buildLocalRequestTrace` keeps only the
requests of `debugName` `panel/editAgent`, by the rule SR6's cache-break
trace uses (`MAIN_AGENT_DEBUG_NAME`). The helper agents' requests (the
todo-list agent `backgroundTodoAgent` on `gpt-4o-mini`, the conversation
summariser, the language-model wrapper, retries and any span without an
agent name) each have a prompt of their own, so they aren't part of the main
agent's cache: the replay leaves them out and lists them as
`coverage.helperRequests` (count and AI Credits, unknown with a reason when
one isn't recorded), in a comparison too. Their cost stays in the measured
figures, so on a session with helpers the measured total includes requests
no replay simulates; the coverage line says so. A turn with helper
requests only is not replayed, with that reason. Before the change, a
helper on another vendor's model made the self-check null (7 of the 10
sampled sessions), and the requests on either side of a helper's were
compared across two prompts (all 6 such requests missed D12 in the 12
single-model sessions among the 40 newest).

**Run on the owner's machine, 2026-11-14, after the change (all 11
assertions pass); the owner signed it off on 2026-11-14 (exit criterion met):**

| Provider | Sessions | Turns | Requests | Self-checks passed | Requests matching |
|---|---|---|---|---|---|
| Claude Code | 10 | 105 | 797 | 7 of 10 | 784 of 787 (99.6%) |
| Copilot local | 10 | 65 | 1,084 | 1 of 10 (0 null) | 1,053 of 1,074 (98.0%) |
| Agent Host | 10 | 25 | 78 | 9 of 9 (1 null) | 63 of 63 (100%) |

Before the change, Copilot local read 1 of 3 (7 null), 197 of 204 (96.6%).

- Coverage: 30 sessions compared turn by turn, 3 turns left out with
  reasons, request counts equal; Copilot local's 43 helper-agent requests
  in 8 sessions and 3
  subagent runs in 2 sessions equal the oracle's; 192 measured turn reads
  exact; 167 turn costs and 10 session totals equal to the oracle (largest
  relative difference 5.2e-16).
- 90 replays and 30 comparisons; 200 MCP and API answer pairs identical;
  440 answers free of home paths and prompts; 550 fingerprints unchanged.
- Every passing self-check agreed with the oracle turn by turn: 178 of 188
  single-model turns within tolerance, every disagreement in a session
  whose self-check failed.

**What still keeps Copilot local's self-checks from passing** (reported,
not asserted): over the 28 single-model sessions among the 40 newest, 52
of 2,899 compared requests miss D12 (98.2% match). 35 of them follow a
shrinking prompt (25 between two main-agent requests, 10 after a helper's
request, 9 of those a summary's), 7 more read nothing in the log (a cache
that expired) and 10 follow an unchanged or growing prompt. A per-session pass needs every request to match, so one
compaction the scripter reads differently fails the session.

**Claude Code subagent transcripts (C15, as built).**
The transcripts (`<session>/subagents/*.jsonl`) are not replayed. The replay covers
the main agent only. The session cost counts the runs
([claude-code-subagents.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/claude-code-subagents.md)), the measured side uses the main
agent's own usage including its own 1-hour cache writes, and
`coverage.subagentRuns` gives the runs' count, tokens and priced cost. The
real-data check asserts that count and those tokens against an oracle
(`scripts/claude-subagent-runs-oracle.mts`, unit-tested) that places each run by
the rules of [claude-code-subagents.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/claude-code-subagents.md) §5.4 and §6. Its Claude Code
view holds a copy of each session's `subagents/` folder: the product refuses a
symlinked folder, so a view of symlinks alone made every `Agent` call read as a
missing run. Agent Host sub-agent calls are left out the same way; only a turn
with nothing else shows in coverage (§12.1, the 14.8 note).
