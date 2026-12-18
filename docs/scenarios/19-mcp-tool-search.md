# Scenario 19: MCP Server Connects Mid-Session with Tool Search

**Last changed:** 2026-12-18 · **Source:** [github.com/raulkivi/agent-cost-analyzer](https://github.com/raulkivi/agent-cost-analyzer)

> Extracted from [docs/agentic-coding-explained.md](../agentic-coding-explained.md#12-how-changing-mcp-tools-mid-session-affects-tokens-cache-and-ai-credits), Section 12.

[Scenario 5](05-mcp-tool-change.md) shows an MCP server change that misses
the whole cache because the tool definitions load upfront. This scenario
replays the same session in Claude Code with **tool search** on, which is the
default on supported models. The Learn app lists it only under the Claude Code
harness.

With tool search, MCP tools are deferred and discovered on demand
([Claude Code: MCP](https://code.claude.com/docs/en/mcp.md#scale-with-mcp-tool-search)).
That changes what a mid-session connection does:

- **Tool list kept**: Claude Code keeps the tool list from the conversation's
  first request for the whole conversation, so a server connecting or
  disconnecting mid-session doesn't disturb anything already cached.
- **Deferred definitions**: a server that finishes connecting after the first
  request supplies its tools as deferred definitions that Claude loads on demand.
- **Cache read, not rebuilt**: the turn that announces the new server reads the
  whole previous cache, where Scenario 5's same turn writes it all again.
- **The cost moves to the turn that uses the tools**: loading a definition adds
  its tokens to that turn as a tool result, which the cache then extends like any other new content.

This example connects the MCP server at turn 3 and uses its tool at turn 4,
with the same prefix, model and turn sizes as Scenario 5. Turn 4 differs in one
way: it also loads the new definitions through tool search.

<!-- scenarios:generated:start -->
Simulated on Claude Sonnet 5.5 (and its cheaper sibling where a scenario switches models) with the real per-token prices in GitHub's Copilot price table, checked 2026-11-04. The figures come from the Learn simulator, not from a live session. Tool and Vision tokens are part of the input columns, not added to them.

| Turn | What happens | Cache write | Cache read | Cache size after | Uncached input | Tool (in input) | Vision (in input) | Reasoning | Output text | **Turn total** | **Turn AI Credits** |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | Normal first turn: writes the static prefix, including the tool list as it stands at this first request, plus this turn's own content. | 3500 | 0 | 3500 | 0 | 0 | 0 | 150 | 150 | **3800** | **1.18** |
| 2 | Normal turn that reuses and extends the cache. | 450 | 3500 | 3950 | 0 | 100 | 0 | 120 | 180 | **4250** | **0.45** |
| 3 | Tool search is on, so the server's tools arrive as deferred definitions and the tool list from the first request stays as it was. Nothing before the new message changes, so the whole cache is read. The MCP Tool Change scenario shows the same change when tools load upfront. | 330 | 3950 | 4280 | 0 | 0 | 0 | 200 | 220 | **4700** | **0.54** |
| 4 | Claude loads the new definitions on demand, which adds tokens to this turn as tool results, and then calls the tool. Only this new content is written to the cache; the rest of the prompt is still read. | 1030 | 4280 | 5310 | 0 | 700 | 0 | 130 | 160 | **5600** | **0.59** |
| 5 | The cache continues building normally. The loaded definitions are now part of the conversation, so no further disruption follows. | 230 | 5310 | 5540 | 0 | 0 | 0 | 70 | 100 | **5710** | **0.28** |

Session total: **3.04 AI Credits** (≈ $0.0304); most expensive turn: **turn 1** (1.18 AI Credits).

Running totals by token type:

| Cumulative through turn | What happens | Cache write | Cache read | Uncached input | Tool (in input) | Vision (in input) | Reasoning | Output text | **Session total** | **Running AI Credits** |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | Normal first turn: writes the static prefix, including the tool list as it stands at this first request, plus this turn's own content. | 3500 | 0 | 0 | 0 | 0 | 150 | 150 | **3800** | **1.18** |
| 2 | Normal turn that reuses and extends the cache. | 3950 | 3500 | 0 | 100 | 0 | 270 | 330 | **8050** | **1.62** |
| 3 | Tool search is on, so the server's tools arrive as deferred definitions and the tool list from the first request stays as it was. Nothing before the new message changes, so the whole cache is read. The MCP Tool Change scenario shows the same change when tools load upfront. | 4280 | 7450 | 0 | 100 | 0 | 470 | 550 | **12750** | **2.16** |
| 4 | Claude loads the new definitions on demand, which adds tokens to this turn as tool results, and then calls the tool. Only this new content is written to the cache; the rest of the prompt is still read. | 5310 | 11730 | 0 | 800 | 0 | 600 | 710 | **18350** | **2.75** |
| 5 | The cache continues building normally. The loaded definitions are now part of the conversation, so no further disruption follows. | 5540 | 17040 | 0 | 800 | 0 | 670 | 810 | **24060** | **3.04** |

```mermaid
xychart-beta
    title "Tokens per turn by type (simulated)"
    x-axis [Turn1, Turn2, Turn3, Turn4, Turn5]
    y-axis "Tokens" 0 --> 6000
    bar "Cache write" [3500, 450, 330, 1030, 230]
    bar "Cache read" [0, 3500, 3950, 4280, 5310]
    bar "Uncached input" [0, 0, 0, 0, 0]
    bar "Tool" [0, 100, 0, 700, 0]
    bar "Vision" [0, 0, 0, 0, 0]
    bar "Reasoning" [150, 120, 200, 130, 70]
    bar "Output text" [150, 180, 220, 160, 100]
```
<!-- scenarios:generated:end -->

**Caveats:**

- [Claude Code: connecting or removing an MCP server](https://code.claude.com/docs/en/prompt-caching#connecting-or-removing-an-mcp-server) (checked 2026-12-18): when tools load upfront, because tool search is off or unavailable, adding a definition invalidates the cache, and so does removing one on purpose. That is Scenario 5.

**Sources** (checked 2026-12-18):

- [Claude Code: connecting or removing an MCP server](https://code.claude.com/docs/en/prompt-caching#connecting-or-removing-an-mcp-server): with tools deferred, the tool list from the first request is kept for the whole conversation, and a server that connects later supplies deferred definitions loaded on demand
- [Claude Code: MCP](https://code.claude.com/docs/en/mcp.md#scale-with-mcp-tool-search): "Tool search is enabled by default: MCP tools are deferred and discovered on demand."
