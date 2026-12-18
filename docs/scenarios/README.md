# Learn-mode scenarios

**Last changed:** 2026-12-18 · **Source:** [github.com/raulkivi/agent-cost-analyzer](https://github.com/raulkivi/agent-cost-analyzer)

An index of the worked-example docs behind Learn mode's 19 scenarios. Each doc
is extracted from a section of
[agentic-coding-explained.md](../agentic-coding-explained.md) and expands it
into a concrete, turn-by-turn example.

The docs teach each vendor's own default cache lifetime (Anthropic's is 5
minutes). In the app, the Claude Code harness uses the 1-hour lifetime Claude
Code itself requests, as its logs show
([learn-calibration-findings.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/learn-calibration-findings.md)); the
TTL scenarios (9 and 14) use a longer break there so the lesson still
happens. Copilot keeps Anthropic's 5-minute default for Claude models.

The prose explains the mechanism; the numbers are in the generated tables.
The tables and the token chart are **generated** by the Learn simulator, which
replays the scenario's script (`packages/server/fixtures/learn-scripts/`) on
Claude Sonnet 5.5 with the real per-token prices in GitHub's Copilot price
table (`packages/server/fixtures/vendor-profiles/`). Run
`npm run scenarios:docs` to regenerate them; a test fails when a doc drifts
from the simulator. In the running app you can replay the same scenario on
other vendors' models.

| # | Scenario | What it shows |
|---|---|---|
| 1 | [Cache Basics: An 8-Turn Session](01-cache-basics-8-turn-session.md) | Baseline example: how every token type (cache write/read, uncached, tool, vision, reasoning, output) shows up turn by turn, and how the cache read/write shape emerges as a session grows. |
| 2 | [The Subagent's Own Session](02-subagent-own-session.md) | The subagent spawned in Scenario 1's turn 2, from the inside — its own isolated context/cache, invisible to and not repaid by the parent. |
| 3 | [Context Compaction Mid-Session](03-context-compaction.md) | What happens to tokens, cache, and AI Credits when a session's history is compacted into a condensed summary partway through. |
| 4 | [Model Switch Mid-Session](04-model-switch.md) | Why switching models mid-session breaks the prompt cache — caches are scoped per model, so the new model starts cold. |
| 5 | [MCP Tool Change Mid-Session](05-mcp-tool-change.md) | How enabling/disabling an MCP server mid-session changes the tool-definitions block sent every turn, and its cache impact. |
| 6 | [Claude Code's /clear](06-clear.md) | `/clear` drops the *visible* history for the next message but doesn't delete anything from disk — what that means for cache and tokens. |
| 7 | [/rewind (or Editing a Previous Turn)](07-rewind.md) | Rolling a session back to an earlier turn and continuing from there, discarding (and often reverting) everything after that point. |
| 8 | [Session Forking](08-session-forking.md) | Branching a new, independent session from a shared history point while the original session keeps going too. |
| 9 | [Cache TTL: A 5+ Minute Smoke Break](09-cache-ttl-smoke-break.md) | A 10-turn session in the style of Scenario 1 that shows a cache expiring mid-session after a 5+ minute idle gap, and the cost of rebuilding it. |
| 10 | [Editing Custom Instructions Mid-Session](10-instructions-edit.md) | Editing `copilot-instructions.md`/`AGENTS.md` mid-session breaks the cache from the system prompt onward — the instructions sit right after the tool definitions, at the front of the prefix. |
| 11 | [A New File Type Silently Changes the Prompt](11-silent-instructions-pullin.md) | A path-scoped `.instructions.md` file (`applyTo` glob) silently entering or leaving the prompt as different files get touched turn to turn. |
| 12 | [Exploring Inline vs. Isolating in a Subagent](12-inline-exploration-bloat.md) | Contrasts Scenario 1/2's isolated-subagent exploration against doing the same investigation inline in the parent session — the token/AI Credits cost of bloating the parent's own cache. |
| 13 | [Cache TTL: Surviving a Break with the 1-Hour Breakpoint](13-cache-ttl-1-hour-breakpoint.md) | Claude Code only: follows the shape of Scenario 9 with an 8-minute break, but with the 1-hour cache that Claude Code requests by default on a subscription (its write costs 2x base input on Anthropic models) instead of the 5-minute one that API-key use and subagents get. |
| 14 | [Cascading Triggers: A Model Switch Followed by a Cache-Expiry](14-cascading-model-switch-then-ttl-lapse.md) | What happens when two invalidation triggers stack — a model switch (Scenario 4) followed a few turns later by that new model's own TTL lapsing. |
| 15 | [An Image Attachment Invalidates the Cache](15-image-attachment-invalidation.md) | An image appearing in the conversation invalidates the cache purely by changing the request shape, independent of any explicit setup change. |
| 16 | [Toggling Extended Thinking Mid-Session](16-reasoning-budget-toggle.md) | Flipping the reasoning/thinking-budget setting mid-task invalidates the cache the same way an image attachment does on Anthropic models, for the same underlying reason. |
| 17 | [Forking Twice: A Nested Branch from Within a Branch](17-session-forking-multi-branch.md) | Extends Scenario 8: a forked branch can itself fork again, making its own fork point a shared trunk for the next branch. |
| 18 | [A Subagent Running a Cheaper Model](18-subagent-cheaper-model.md) | Extends Scenario 2: a subagent doing narrow, well-scoped work on a cheaper model than its parent, and the AI Credits saved by that split. |
| 19 | [MCP Tool Change with Tool Search (Claude Code)](19-mcp-tool-search.md) | Claude Code only: with tool search on (the default), a server that connects mid-session keeps the cache, where Scenario 5's upfront-loaded tools miss it. |

For all 19 scenarios combined into a single document (every table and
chart, one after another), see
[all-scenarios.md](all-scenarios.md).

Each scenario doc ends with a **Sources** list naming the vendor docs behind
its claims. The full fact-check (verdicts, fixed slips and proposed
re-models) is in
[learn-scenarios-fact-check.md](../learn-scenarios-fact-check.md).

See also: [User Guide](../UserGuide.md#learn-mode) for how these scenarios
appear in the running app, and
[agentic-coding-explained.md](../agentic-coding-explained.md) for the prose
reference material they're extracted from.
