# Changelog

**Last changed:** 2026-12-18 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

All notable changes to AI Credits Analyzer, the VS Code extension, are
documented in this file. The standalone app, Agent Cost Analyzer, has its
own changelog at the repository root.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- A model its vendor retired now stays in the vendor profile with a retirement date per channel, so sessions that ran on it (for example Claude Fable 5, retired from Copilot on 2026-12-14) can be replayed again.

### Changed
- The savings report skips a cheaper model its vendor retired on the session's price channel and takes the next one still offered; when every cheaper model is retired the session is listed as not analyzed.
- Models a vendor has shut down on its own API (Claude Opus 4.8 fast mode on 2026-11-30, Gemini 4 Argon on 2026-12-15) are no longer offered as replay targets for Claude Code sessions or with API prices; GPT-5.3 Codex and GPT-5.4 nano stop being offered on 2027-04-01. Learn is unchanged.
- Cost queries no longer build the tool-call audit or findings they don't use.
- Learn's "Simulate on" picker and Vendors tab, and the replay "Replay on" and "Add model" lists, no longer offer models GitHub retired from Copilot. A Claude Code session can still be replayed on them where the vendor's own API serves them.
- The Anthropic, OpenAI and Gemini API price books now price Claude Fable 5.2 and Claude Mythos 5.2 (from 2026-11-09; their fast mode from 2026-11-09 for Fable and 2026-12-18 for Mythos), Gemini 4 Carbon (from 2026-11-10), Neon (2026-11-18) and Hydrogen (2026-11-12), and GPT-6.2 Astra and GPT-6.2 Sol (from 2026-11-17) and GPT-6.3 Astra (from 2026-12-11), their release dates. `gpt-5.5-pro`, `gpt-5.4-pro` and `gpt-5.2-pro` are priced from 2026-12-18; OpenAI publishes no cached-input price for them, so cached tokens cost the full input price. GPT-5.6 Sol has its list price from 2026-12-01, after its promotion. They end Claude Opus 4.8 fast mode on 2026-11-30, GPT-5, GPT-5 mini, GPT-5 nano and o3 on 2026-12-11, GPT-4o, GPT-4o mini, GPT-4.1 and GPT-4.1 mini on 2027-01-14, and GPT-5.1, GPT-5.3 Codex and GPT-5.4 nano on 2027-04-01, the vendors' shutdown dates: turns before then keep their price, and later turns on these models have an unknown price.
- Learn scenario 13's explanations now say the 1-hour cache is the Claude Code subscription default (5 minutes for API-key use and subagents) and show what it costs and saves; its turns and figures are unchanged.
- Learn mode's vendor assumptions now state four documented behaviors the simulation doesn't model, with their sources: OpenAI's top-level instructions and `configuration_update` effort changes on newer GPT models, Anthropic's thinking-block preservation per model, and Claude Code rebuilding the project context (CLAUDE.md, memory) after compaction. Scenario 3 notes the Claude Code difference. The Anthropic effort assumption now names the models Anthropic lists. No simulated figure changes.

### Fixed
- Session cost in chat: the "Context overhead" bar now tells its parts apart by pattern as well as color, and every part reaches 3:1 contrast on the page in light and dark themes.
- The "Replay on" and Compare models "Add model" pickers follow the selected prices. If switching prices retires the chosen model, the picker returns to Off with a note naming the model, channel and date.
- Past sessions on models GitHub removed from Copilot (Claude Fable 5, Claude Opus 5, Gemini 3.8 Flash, Gemini 4 Argon, Grok 4.6 and others) are no longer "not replayable".
- Detail sessions of VS Code Copilot Chat now stay in the session cache: the cache weighs a session by the memory it holds rather than by the size of its log files, so opening a session again no longer rebuilds it.
- Learn scenario texts now match their tables. Scenario 14 starts on the cheaper model and switches to the more capable one at turn 3, as its text says (it switched to the cheaper one before); its figures change. Other explanations were corrected where they contradicted the table: scenario 1 no longer mentions image tokens, scenarios 4, 5 and 14 no longer call a cache miss "uncached" input, scenario 5 no longer says its spike is smaller than a model switch's, scenario 10 says the tool definitions are still read, scenario 11 says its turn carries the instructions-change tag, scenario 12 compares running totals at the same turn, and scenario 16 says a thinking toggle misses the conversation cache.

## [1.2.0] - 2026-12-18

### Added
- The MCP tool `get_turn` gives a turn's usage per round, one round per model request: tokens, and AI Credits where Copilot Chat's debug log records them per request. A figure the log keeps only per turn, such as an Agent Host turn's AI Credits, is unknown with a reason, never 0. Requests the turn counts that no round shows (a helper agent's request, a subagent's calls) are listed apart, so the rounds plus them add up to the turn's own figures.

### Changed
- **Requires VS Code 1.150 or later** (was 1.146).
- The timeline under the turns table is a strip of one column per turn, its height the turn's cost (AI Credits where Copilot Chat records them), instead of a plain slider. An unknown cost is a hatched column at half height, never an empty one; a compaction turn has a cap; the current turn is ringed in the editor's focus color. The head reads "Turn 3 of 8 · 5.37 AI Credits", Previous and Next step one turn, and clicking or dragging along the strip picks a turn. It is one slider for the keyboard: Left and Right step, Home and End jump. In High Contrast the columns take the link color and the current turn the focus color.
- The panel's right column switch (Explanation, System prompt, Tools; Explanation and Vendors in Learn) is a row of tabs: the selected tab has a 2px underline in the editor's link color, arrow keys, Home and End move between tabs, and the row scrolls sideways in a narrow panel. Dense keeps the 28px row.
- Chart tooltips in the panel take the editor widget colors with a title, value rows and a muted footer, open on keyboard focus as well as hover, and close on Escape; chart gridlines use the panel border color and column tops are square.
- Dialogs in the panel follow the Ledger Dialog spec: the editor widget color as ground, a strong square edge, the widget shadow, a 20px title and 16px padding. Connect an agent and the replay summary keep their width; the others are 480px at most.
- Empty, loading and error states follow the Ledger v2 specs: an empty view shows a dashed frame with a glyph, a title and one line of help; loading skeleton rows are 28px high on the sunken ground and no longer shimmer; the progress bar slides only when the system allows motion.
- Small color changes in the panel: rules between table rows and list-box values, the faint corner marks, hover washes and the alert figure's red now use the shared Ledger roles. The list box's alternative and excluded values, the severity tags and a selected value take the Ledger palette of the theme kind, so in Dark and High Contrast themes the alternative and excluded grounds are dark (they were light gray), the list box ground without an editor color is the dark surface, and the severity tags are bright in High Contrast.
- The panel's tables, KPI tiles, config banner and payload blocks follow the Ledger design system: table headers sit on the surface with a strong underline, rows are 28px with flat hairlines and a tinted, ruled selected row, KPI values are 24px, and the turn inspector's payload blocks sit on a sunken ground in the JSON colors. Cards no longer carry blueprint corner marks.
- Tool-call status marks, chart series and the system prompt inspector's category colors now use the Ledger palette that matches the editor's theme kind (light, dark or high contrast). Succeeded marks are teal and failed marks crimson in every theme; a dark theme gets the dark status, prompt-category and green series colors, and High Contrast gets brighter series, status and category colors. The chat views' accent (chart bars and lines, links, primary buttons, the product mark) moves to the Ledger accent blue. Grounds, text, borders, buttons and focus still follow the editor. The hatching that tells stacked series and tool-call outcomes apart is drawn in the editor's background color instead of white, so it shows on the lighter dark and high-contrast marks, and the system prompt inspector's labels pick black or white for the color the cell really has.
- Copilot Chat sessions load faster when you view them again: the extension keeps each parsed session in memory, up to 500 detailed sessions and 128 MiB of log files, until its debug log folder, its rows in the session store or `agent-traces.db` change. Set `AGENT_COST_ANALYZER_SESSION_CACHE=off` in the environment VS Code starts with to read every file on every view, as before.
- The Savings view's filters (window, prices, include simulated) are kept when the panel is hidden and shown again.
- The All sessions view's date range (7, 30 or 90 days, or all time) is kept when the panel is hidden and shown again.
- A session's replay choices (the model, the price channel and Compare models) are kept when the panel is hidden and shown again, and Back returns to the choices before.
- The Dashboard's range, cost basis, list box selections and the Cost over time and Compare filters are kept when the panel is hidden and shown again, and **Back** returns to the previous Dashboard tab with them.
- The panel reopens on the view it showed when you hid it: the same session, turn, right-hand tab, Tool audit, All sessions or Dashboard tab, or Learn scenario. Before, it started in Learn every time. A new panel still starts in Learn. **Open Learn Mode** now switches a panel showing Analyze to Learn, and leaves a panel that is already in Learn as it is, and opening a session or scenario from the side bar or the Command Palette always shows that session or scenario, whatever the panel showed before. The header has a **Back** button that returns to the previous view; it is disabled at the first view, including right after the panel is shown again. There is no Forward button.
- The Dashboard's AI Credits by day chart now shows a day whose turns have no known AI Credits as a gap labeled "unknown" instead of leaving it out, and marks a partly known day with a hatched remainder on top of its bar. Its table's Note column is now Coverage ("all 2 turns known" for a complete day), and an unknown day's reason moves to a Note column.
- The All sessions view's tool-call outcomes per day chart now says how many tool calls have no time and so are not on any day, in a note under the chart and in its table. Before, they were left out without a word.
- The Dashboard's Tokens by model chart now ends a model's bar in a marker when a token type is known for only some of its turns, and its table says how many turns that type covers. A type no turn reports reads "unknown" instead of 0.
- The session header's AI Credits sparkline now draws whenever a turn has known AI Credits: known turns are line runs and an unknown turn is a dashed gap where the line breaks, and one known turn is a dot. Before, one unknown turn replaced it with "AI Credits: unavailable". Its table gains a Note column with each unknown turn's reason.
- The Compare models chart's axis now uses the shared round ticks: a top of 11.69 reaches 12 in steps of 2 where it reached 15 in steps of 5 (a narrow chart keeps fewer ticks), so bars are longer against it. A model with no total shows a dashed gap marker beside the word "unknown" and its reason, and the table gives the reason in a Note column.
- The chat views' per-turn chart (session cost), daily AI Credits chart (cost rollup) and cost per period chart (cost over time) now write "unknown" above each run of unknown turns, days or periods, and each has a "View as table" button with a table of the same figures.
- The cost per period chart in the chat view now keeps the top 12 units of its plot free for the hatched cap of a partly known period, so its bars are slightly shorter when a period is partly known, and its table says how many turns are known.
- The failed calls per day chart in the chat view now draws a day with some tool-call outcomes unknown as partly known (a hatched cap on its bar, "n of m calls known" in its table) and reads a listed day with no tool calls as 0 instead of unknown. Its table is now the chart core's, with unknown days reading "unknown" and their reason.
- The replay chart in the chat view (per-turn credits, measured and simulated) now writes "unknown" above each run of turns with no figure, with a band per line: a turn whose measured figure is unknown gets one too, not only the turns not replayed. Its "View as table" now shows the chart's table with "unknown" for a missing figure, a Note column with the reason, and the Cache column.
- The context overhead bar in the chat view (session cost) now shows a system prompt component with no token count as a hatched marker after the known segments, so the known segments are slightly shorter, and its name says how many components are unknown. It has a "View as table" button with a table of each component's count and share, and a Total row that reads as partly known when a component is unknown.
- The replay chart's direct labels, Measured and Simulated, now have a halo in the page's color, so Simulated stays legible when the hatched band of an unknown turn lies behind it.
- The Cost over time chart of one project or repository keeps room free at the top for a partly known period's hatched cap, so its columns are slightly shorter. An unknown period's dashed gap is as wide as a column, not 28 pixels, and "unknown" is written once over a run of adjacent unknown periods. Its table gains a Note column with the reason for each unknown period.
- The Cost over time running total no longer adds 0 for a period with no known cost and holds level: that period is a dashed gap labeled "unknown" where the line breaks, and every later point, and every point after a partly known period, is a hollow marker because the total is a lower bound from there on. Its table gives each total's turns known so far and the reason for an unknown period.
- The Cost over time chart of two to four projects or repositories draws each series' unknown periods as its own dashed gap, in a lane of the plot's height kept for that series and outlined in its color, instead of one band across all series, and writes "unknown" once over a run of adjacent unknown periods. Its table gains a Note column with the reason for each unknown figure.
- The Compare tab's Growth chart (cost indexed to the first period = 100) starts each line at its base period with nothing drawn before it, and draws each line's unknown periods from there as a dashed gap labeled "unknown" in a lane kept for that line, instead of one band across all lines, so no two "unknown" labels overlap. Its table gives the reason for an unknown period in a Note column, leaves a line's cells before its base period empty and has a row for the line at 100; a partly known period is a hollow marker.
- The Cost over time small multiples (five or more projects or repositories) now write "unknown" in each dashed gap, inside the plot, and draw a run of adjacent unknown periods as one gap. Their shared table gains a Note column with the reason for each unknown figure.
- The Anthropic API and Gemini API price books end Claude Sonnet 4.5 on 2026-11-30, Claude Opus 4.5 on 2027-01-22 and Gemini 4 Argon on 2026-12-15, the vendors' retirement dates: turns before then keep their price, and later turns on these models have an unknown price.
- GitHub Copilot prices follow the table GitHub publishes (checked 2026-12-18): GPT-6.3 Astra (from 2026-12-12) and Kimi K3.1 Pro (from 2026-12-15) are priced. Claude Fable 5, Gemini 3.8 Flash, Gemini 4 Argon and Grok 4.6 were retired on 2026-12-14: turns before then keep their price, and later turns on them have an unknown price. The Google vendor profile's default model is now Gemini 4 Carbon, and Gemini 4 Hydrogen has no cheaper sibling.
- Learn mode simulates Gemini's cache rules that Google now documents for Gemini 4: a tool change or a reasoning toggle misses the whole cache, and an instructions edit keeps the tool definitions cached. These turns showed "unknown" before. The caching notes and assumptions for Google, Anthropic, xAI and OpenAI follow the vendors' current docs (checked 2026-12-18).
- Gemini simulations apply two caching rules Google documents for Gemini 4. A prompt under 4,096 tokens reads nothing from the cache. A turn that adds fewer than 2,050 tokens reads the previous request without its last 2,050 tokens, so those tokens are billed again at the standard input rate. Gemini figures rise in Learn mode and in session replay and Compare models ("would have cost about"). A cache miss on a prompt below a model's minimum is no longer labeled a cache expiry; this also changes Claude Haiku 4.5 turns under its 4,096-token minimum.

### Fixed
- A period's cost now includes every turn dated in it, even from a session that started before the period, in `explain_cost_change`, `get_project_cost`, `get_repository_cost`, `compare_costs` (both periods), `estimate_cost`, observed `get_price_changes`, and the Dashboard's cost series, comparison, Project tab and variance. Before, those turns were missing and totals came out too low; the same month could differ between tools.
- Reading a log with very long lines is much faster. A record of many megabytes, such as a logged API request in a recent Claude Code session, made the reader copy the unfinished line again with every chunk it read; on a large log folder the cost tools could take over a minute and time out in an MCP client. The line is now joined once.
- A Claude Code session with a subagent run whose transcript is missing no longer loses the figures and priced cost of its first turn; only the turn that started the run is unknown.
- VS Code Agent Host sessions count the AI Credits that background subagent runs spend between turns. Such runs can keep working after a turn ends; their AI Credits are in the session's running total and in no turn, so the session's cost, the monthly allowance, the sidebar and status bar, and the cost rollup understated what Copilot billed. The session is now billed at the sum of its turns plus the amount by which its last recorded running total exceeds the turns up to that point, named "spend between turns": `get_session_cost` and `get_cost_rollup` return it as `betweenTurns`, by-model figures show it on a "Between turns" model, the panel's Dashboard and charts count it in money only, and turn counts, token figures and rankings of turns leave it out. `explain_cost_change` leaves it out too, and a replay names it in `coverage.betweenTurns`. A session's tooltip in the Sessions view names the amount and the reason, the panel's session view shows a note and a **Between turns** footer row (not a turn), and the session cost view carries the same note.
- The Savings report's unused-tools row now lists a session that loaded the tools but made no model request in its coverage line ("This session made no model request, so its tools cost nothing."). Before, such a session was left out without a word, so the row's session count could differ from what the logs show.
- The tool-call audit lists a subagent run that keeps going across turns once, with all its tool calls. A Copilot CLI background run that was still working when the next message arrived had one row per turn, each with part of its calls, and counted more than once in the number of runs (the panel's Tool audit, `get_session_audit` and `get_audit_rollup`).

## [1.0.0] - 2026-11-17

### Added
- Prices for Claude Fable 5.2, Gemini 4 Carbon and Gemini 4 Hydrogen, from the Copilot price table that GitHub publishes (checked 2026-11-16). Gemini 4 Carbon is a promotional price until 2026-12-01.
- A GitHub Copilot Chat session's turn now lists the tool calls of the subagent runs it started, after the main agent's calls, each marked with the run it belongs to, so the tool-call counts and failures include them. A run whose log is missing, unreadable or empty, a run started by another subagent, and a subagent tool that writes no log are named with the reason their tool calls are unknown, never counted as zero. A call that appears in both the main log and a run's log is counted once.
- A "Tools loaded but never used" row in the Savings tab and in the chat view now lists its tools: each with its definition tokens per request (an estimate, "about N") and "loaded in N sessions". It shows the five largest and "and N more (about X)", where X is the row's total minus the five. `get_savings_report` carries up to 20 tools and prints the first five.
- Each session in a savings row now shows its date and its own saving over the window, with the row's label ("up to", a range or Simulated), in the Savings tab and in the chat view; a session that could not be priced says "Not priced" with the reason once, and one without a start says "date unknown". `get_savings_report` carries the same two fields per shown session (no title) and prints them as `<id> (<date>, <saving>)`. The tool's Simulated rows no longer have a `rank` and are bullets, not numbers, in its text, and the chat view reads every coverage gap as "N not analysed: reason". <!-- codespell:ignore analysed -->
- Each session in a savings row shows its title first, then its id and date under it, in the Savings tab (the standalone app and the extension). The title is looked up in the browser from the session list the Dashboard loads, shown as text on one line (cut at 120 characters, in full on hover); a session without a title shows the id alone. Titles are not in the report, `get_savings_report`, the chat view or Copy.
- A session whose model has no known price channel now gets its "Tools loaded but never used" row with "Not priced" and the reason, instead of being left under Not analysed. <!-- codespell:ignore analysed -->
- The MCP tool-call audit tools tell the main agent's calls from subagents'. `get_session_audit` and `get_audit_rollup` return `byOrigin` (and `get_session_audit` the `subagentRuns` with the reason for any run that could not be read; `get_audit_rollup` `sessionsWithUnreadSubagentRuns`), `list_tool_calls` and `get_turn` mark each call's `origin`, and `list_findings` names the run behind a finding. `list_tool_calls` and `list_findings` take an `origin` filter, and `list_tool_calls` a `runId` filter; with neither, both are returned and the totals are the true totals. A subagent call's own arguments (its prompt) are not shown.
- The MCP App's tool-call audit view shows subagent runs. A session with subagent runs gets "incl. N calls from M subagent runs" under the Tool calls figure, a Calls by agent split, an All / Main agent / Subagents filter for the figures, and a Subagent runs list with each run's calls, failures and unknown outcomes. A run whose calls could not be read says why and shows Unknown, never 0; a run with a flag keeps its figures. The date-range audit adds the same sub-line and the number of sessions with unread runs, and user-canceled calls are listed apart from failures. The findings view names the subagent run behind a finding ("by subagent run Agent-Explore (turn 4)").
- The Tool audit tab and the All sessions audit show subagent tool calls. The Tool audit tab's Tool calls tile says "incl. N calls from M subagent runs" ("from K of M" when some runs could not be read), with a Calls by agent split, an Agent filter (All, Main agent, Subagents), an Agent column in the calls table, a Subagent runs table (an unread run shows its reason, never 0) and a Canceled count for calls the user stopped (not failures). The All sessions audit splits its totals into main agent and subagent runs, adds a Subagent calls column ("n/a" where the log has no subagents) and counts the sessions with unread runs. The turns table's Calls cell says how many calls came from subagent runs, the Explanation panel's subagent block gives each run its calls and failures, and a finding from a subagent call names its run.
- A run the analyzer placed by time instead of by a link to its start call (an orphan subagent log, an `explore_subagent` run matched by its time window, a Claude Code run matched by its first timestamp) now says "matched by time" in the tool-call audit: the Subagent runs table, the MCP App's runs list, and the `matchedByTime` field of `get_session_audit`'s `subagentRuns`.

### Changed
- A tools row's "and N more" shows "(about X)", the rest's tokens, only when every listed tool was loaded in every session of the row; otherwise it shows just "and N more". A tool's figure is its average over the sessions that loaded it, so the difference would misstate the rest.
- A cache-break row (idle expiry, no idle gap, model switch) now leaves a session with any break that has no price out of its amount and lists it under the row's coverage with the reason, as the failed-calls row does; the session's own saving reads "Not priced". Before, the amount counted such a session's priced breaks only.

### Fixed
- In the chat, a Claude Code session's cost view now gains a Priced cost tile beside AI Credits, as in the web app; AI Credits reads "n/a" ("Claude Code has no AI Credits") instead of "Unknown". Its Top turns table reads "n/a" in the AI Credits column. An unknown priced cost still reads "Unknown" with its reason, never $0. Copilot sessions look as before.
- The Tool audit tab's status chips (Succeeded, Failed and the rest) count only the calls the Agent filter shows. With Subagents selected, the chips no longer include the main agent's calls, so each chip matches the rows it toggles.
- A savings row's coverage line now lists each reason once, with the summed count, instead of the same reason twice with two counts (for example "13 not analysed: The log records no tool inventory for this session." where it read "5 not analysed: ... · 8 not analysed: ..."). It showed up when sessions from more than one log source shared the reason, in the Savings tab, the chat view and `get_savings_report`. <!-- codespell:ignore analysed -->
- Reading a Copilot or VS Code session store no longer fails with "database is locked" while VS Code or Copilot is writing to it. The read now waits up to 5 seconds for the other app's commit instead of failing at once; the analyzer still never writes those files.
- A session in a savings row whose VS Code Agent Host title only repeated its first prompt no longer shows "Session <id>" as its title: the row shows the id alone, as for any untitled session.
- VS Code Agent Host sessions that some VS Code Insiders builds cataloged under an `ahp-session:/` URI, instead of `copilotcli:/`, were missing everywhere: the sessions list, costs and savings. They now appear like any other Agent Host session, with their turns, AI Credits and turn text. A session cataloged under both URIs shows once.
- Savings action text now agrees with its counts: "1 session", "1 tool", "1 day", "1 break", "1 time", "1 token" and "1 minute" instead of "1 sessions" and so on.
- The extension now ships third-party license notices (`THIRD-PARTY-NOTICES.md` in the .vsix) for the npm packages it bundles, with their license texts.
- `get_savings_report`'s text answer says "1 of 1 session" and "1 session." instead of "1 of 1 sessions" and "1 sessions." in a row's coverage and in the lists of sessions not checked or left out.
- `get_savings_report`'s description now tells the model that each listed session carries its start and its own saving over the window (not per week), and that an unused-tools row lists up to 20 of its tools with estimated tokens.

## [0.14.0] - 2026-11-15

### Added
- MCP tool `get_savings_report`: the Savings tab's ranked opportunities for a model (kind, amount as a range or "up to" with its basis and price versions, coverage, session ids, fixed action text; names and reasons redacted and capped; at most 20 rows, Simulated cheaper-model rows only with `includeSimulated`), and `review_costs` starts from it.
- The savings report in the chat: `get_savings_report` shows its ranked changes as a view (a range or "up to" per week, coverage, the Simulated section, Not analysed). A row opens in place with its action text and sessions; a session opens its cost or its replay in place, with Back. It sends nothing to the chat.

### Fixed
- A saving smaller than 0.1 AI Credits (or $0.01) a week now reads "under 0.1 AI Credits per week" ("under $0.01 per week") instead of 0.0–0.0, which looked like no saving. The same goes for the amount over the window and per session; a range that starts at 0.0 but reaches 0.1 or more is unchanged.
- Copilot Chat sessions whose stored agent name was a helper's (`panel/editAgent`, `summarizeConversationHistory`) are now listed and counted. They are ordinary Chat-panel chats (the store takes the name from one request) and were left out of every view; sessions are now selected by surface (Chat panel), still leaving out the Copilot CLI, the Coding Agent and subagents.
- An Agent Host session that VS Code titled with the opening of its first prompt (some are, in the catalog and in the session's `customTitle`) now shows as untitled everywhere, so session lists, statements, exports and MCP answers such as `get_statement` no longer carry prompt text. A title you set yourself is kept.
- Replaying a local Copilot Chat session on another model now follows the main agent's requests only. The todo-list agent's and the conversation summary's requests have prompts of their own; they used to be replayed as part of the main agent's cache, which made the self-check unavailable (a helper on another vendor's model) or fail next to them. They are now left out and listed in the replay's coverage with their AI Credits (`coverage.helperRequests` in `replay_session` and `compare_models_for_session`); their cost stays in the measured figures.
- Learn's Vendors tab fits the panel's side column: one block per model instead of a six-column table, so names no longer wrap and the Misses column is no longer cut off. Sorting moves to a **Sort by** selector.

### Changed
- The chat views' **Analyse** (session picker) and **Ask about this session** buttons now read **Added to chat** after a click, with the hint "Press send in the chat to run it.", since the hosts put the message in the chat input rather than sending it.

## [0.12.0] - 2026-11-14

### Added
- **Savings view in the panel.** **Savings**, after **Dashboard** in the panel's view switch, ranks changes
  that would cost less over your GitHub Copilot sessions: tools loaded but never used, cache lost after an
  idle gap or with no idle gap, a model switched mid-session, repeated failed tool calls, and with
  **Include simulated** a cheaper model. Each row shows a range or an "up to" figure per week in AI
  Credits, its coverage, and fixed action text with **Copy text** (one line, at most 600 characters). There
  is no total, and what could not be checked is listed under **Not analysed**. Claude Code and pi savings
  are in the standalone app. The report changes no setting or file.
- **Monthly AI Credits allowance gauge.** Set `aiCreditsAnalyzer.monthlyAllowance.aiCredits` to
  your plan's monthly allowance, or run **Set Monthly AI Credits Allowance** to open it in the
  Settings editor (the command changes no setting). The status bar then shows the month to date
  against the allowance, with a warning near the limit (80 % by default, `warnAtPercent`) and when
  over. The Sessions view's first row shows the same figures with the days left. Unknown sessions
  are never counted as 0, so the figure reads "at least" when some sessions have no cost data. The
  gauge shows no notification and changes no setting.
- **Subagent line in the Sessions tooltip.** Hover a classic session to see "incl. X AI Credits from N
  subagent runs".
- **The MCP App turn detail lists subagent runs.** Opening a turn in the session cost view shows each
  run's agent, model, requests and AI Credits, or the reason they are unknown.

### Changed
- **Totals now include classic Copilot Chat subagent runs.** A classic chat that called a subagent
  (`runSubagent`, `searchSubagent`) wrote the run to its own debug log, which the analyzer left out.
  Each run's AI Credits are now added to the turn that started it, in the turns table, the session
  total, the dashboard and the MCP tools. Some totals rise. Some become unknown, with a reason: a
  run's log is missing or can't be read, a run can't be matched to a turn, or a session has more than
  200 subagent logs. A run whose log no event names is matched by time and labelled so.
- **Per-model figures, statements and price-change findings credit each run's model.** A turn that
  ran subagents on another model now counts under each model it used. Statements issued earlier may
  show a diff when re-run, because the re-run includes the runs.
- **Replay compares the main agent.** A replayed turn is compared on the main agent's own usage; the
  coverage line lists the subagent runs it left out.
- Denser panel: smaller spacing, 28px table rows, one toolbar row on the Dashboard, compact KPI tiles with the cost explanation in a footnote, a trend chart that fills its panel and one-line empty charts.
- Bar labels and code-style text now use the editor font instead of the browser's default monospace.

### Fixed
- **Opened-turn detail text contrast in VS Code Dark Modern.** The opened-turn detail in the MCP App
  view now sits on a neutral row background, so its text is readable.
- Copilot logs whose records hold the characters U+2028 or U+2029, or a lone carriage return, inside a message are no longer split and dropped, so those sessions show all their requests and costs.
- In a narrow panel the All sessions audit's tables scroll inside their panels instead of making the view wider.

## [0.10.0] - 2026-11-12

### Changed
- **The MCP server speaks the MCP 2026-07-28 protocol too.** The MCP server now also serves clients on
  the MCP 2026-07-28 protocol, alongside today's clients, and a call to a tool it doesn't have is
  answered with a protocol error instead of a tool error. Tool schemas are now advertised as JSON
  Schema 2020-12; the tools, their arguments and results are unchanged.

### Fixed
- **Keyboard focus after a drill-down loads.** In the MCP App views, when a drill-down finished
  loading, its Back button was replaced and focus was restored only after the next paint, so an
  Enter pressed in that moment did nothing. Focus now moves to the new control in the same render.

## [0.8.0] - 2026-11-12

### Added

- **Fullscreen for the cost rollup and cost-over-time views.** Where the MCP App host offers
  fullscreen, these views show a Fullscreen control and use the wider window. VS Code offers only the
  inline view, so the control does not appear in the extension.
- **MCP App price changes view (`get_price_changes`).** A timeline of when prices changed. Documented changes (from the price book: a solid diamond and rail, % per token type, sources) and observed ones (inferred from billed against priced figures: a dashed hollow diamond and rail, the "inferred" tag, a weekly billed-vs-priced table) stay apart. A rise is written in red and a fall in green (your theme's danger and success colours, drawn towards the text colour so they stay readable), each with its sign.
- **"Price changes" in the cost-change view now works.** It opens the price timeline in place for the cost change's period, filtered to the (up to three) models with the largest price effect, with a Back control that restores the cost change without a new call.
- **Tool-call audit and session picker in Copilot Chat.** `get_session_audit` and `get_audit_rollup`
  show a visual view: the failure rate over calls with a known outcome (unknown outcomes are counted
  apart), failure categories, recovery cost in tokens (not AI Credits), retried commands and calls by
  tool; the date-range version adds failed calls per day (also as a table), top failing commands and the sessions it
  left out. `list_sessions` shows a session picker whose "Analyse" button hands exactly
  "Analyse session <id>" to the chat and never a title; VS Code 1.146 puts it in the chat input for
  you to send with Enter. If the host declines or fails the message, that row shows "Ask in the chat:
  Analyse session <id>" in place of its button. The text answers are unchanged.
- **Replay view in the chat.** `compare_models_for_session` shows each model's simulated total beside the measured one; click a model to replay it turn by turn with a chart (also as a table), the self-check result and the turns not replayed, as `replay_session` shows directly. Every simulated figure says Simulated and an unknown one says Unknown.

### Changed

- **"Ask about this session" falls back to the text to type.** When the host declines or fails the
  message, the session view shows "Ask in the chat: Analyse session <id>" in place of the button,
  instead of saying the host did not accept it.

### Fixed

- **Falls are readable on VS Code Light Modern.** Its success colour (#73c991) is 2.0:1 on the
  chat's background. On a light theme, a fall in the cost-change waterfall and its key are now drawn
  in that colour mixed towards the text colour (3:1 or more), and a fall written as text in the
  replay and price changes views is mixed further (4.5:1 or more). Both stay green; dark themes are
  unchanged.

## [0.6.0] - 2026-11-11

### Changed

- **Requires VS Code 1.146 or later** (was 1.145).

### Fixed

- **Charts are readable in High Contrast and light themes.** The "AI Credits by day" columns were
  invisible in High Contrast, and several chart colours were too faint on a light background (tokens
  by model, tool-call status, the orange, aqua, yellow and magenta series). Every chart mark now
  reaches 3:1 against its background.
- **Succeeded and failed tool calls are told apart without colour.** Stacked tool-call outcomes and
  tokens by model carry a fill pattern (hatching, dots) as well as a colour, in the charts and their
  legends.
- **Copilot Chat sessions from a window with no folder open now appear.** Their debug logs are
  under Copilot Chat's `globalStorage`, which was not read, so those sessions showed no tokens or
  AI Credits. They show as "No repository".
- **MCP server: cost-over-time currency control.** With figures in two
  currencies, the control listed USD first and started on USD when the first
  week had only USD. It now lists AI Credits first, then USD, and starts on
  AI Credits.
- **MCP server: cost-change view.** In Copilot Chat, the "Not explained"
  reasons widened the view past the chat, so it scrolled sideways (a reason
  names a long setting id). The reasons now wrap.

## [0.5.0] - 2026-11-10

Pre-release (Marketplace pre-release channel) for testing the cost-analysis
views before the stable 0.6.0.

### Added

- **MCP server: cost-analysis views.** In VS Code Copilot Chat,
  `get_repository_cost`, `get_project_cost`, `compare_costs` and
  `explain_cost_change` now show interactive views:
  - cost over time by basis (billed, reported, priced and the preferred
    total) with documented and inferred price-change markers;
  - a repository comparison whose rows open the cost over time in place, with
    a Back control (a repository has no session drill-down, so the chain stops
    there);
  - a waterfall of usage, price and mix effects (a fall in your theme's
    success colour, a rise in its danger colour), a per-model table and a
    **Not explained** tile for turns with no price ("3 turns", "no price for
    these turns; not counted as 0").

  Figures that cover only some turns say "known for N of M turns", AI Credits
  and USD stay apart, and a change with no earlier figure says so. Project
  questions show why this extension has no projects instead of an empty chart.
  The text output is unchanged.

### Changed

- **MCP server:** `get_project_cost` for an unknown project id now also says
  why there are no projects in this extension.

## [0.4.0] - 2026-11-10

### Added

- **Open Session… in the Command Palette.** **AI Credits Analyzer: Open
  Session…** now shows a picker of your sessions (newest first; title, start
  time, provider, AI Credits, and the id, all searchable) and opens the one
  you choose. The Sessions view's Open is unchanged. The cost view's copy
  button copies the session title to paste into this picker.
- **MCP server: interactive cost views.** In VS Code Copilot Chat, the MCP
  tools `get_session_cost`, `get_cost_rollup` and `list_findings` now show a
  branded, interactive view next to the text result (per-turn chart, top
  turns, spend by day, model and provider with a drill-down into a session,
  filterable findings). A session's view has a **Copy title to open in
  panel** button, because VS Code doesn't let a chat view open a link; run
  **AI Credits Analyzer: Open Session…** and paste the title. The views ship in the extension
  (`dist/mcp-apps/views.html`; without that file the server runs without
  them) and add one app-only tool, `get_turn_series`, to the server's 19. The
  tools keep their names, schemas and text, so Claude Code's output is
  unchanged.
- **Cost by repository.** The Sessions view can be grouped by repository
  (the new toggle in its title bar), each group with its AI Credits. The
  status bar shows today's AI Credits for the open folder's repository,
  with every repository's total in its tooltip. The panel's Dashboard
  gains the *Cost over time* and *Compare* tabs; billing and estimates stay
  in the standalone Agent Cost Analyzer app.
- **MCP server: cost by repository.** The server now has 17 read-only tools,
  up from nine. The new ones list the repositories your Copilot sessions
  ran in, give a repository's cost over time, compare repositories, explain
  why a cost changed (usage, price or model mix), and read the bundled price
  book and its price changes. There are no projects in the extension:
  `list_projects` says they are edited in the standalone app.
- **Replay a session on another model.** In Analyze, **Replay on** shows
  what a Copilot session would have cost about on another model, beside
  what it did cost: Simulated columns in the turns table, a summary with
  coverage, a self-check on the session's own model and the assumptions,
  and **Compare models** for up to 10 models. Priced at GitHub Copilot's
  prices by default, with a switch to the vendor's API prices. Nothing is
  stored.
- **MCP server: replay.** Two more read-only tools, `replay_session` and
  `compare_models_for_session`, for 19 in all.
- **MCP server: active sessions.** `get_session_cost` and `get_cost_rollup`
  mark a session as `active` when its latest turn started in the last 15
  minutes, with `lastTurnAt`, and add a sentence saying its figures may
  still change. A running chat's log is not complete yet (the latest turn
  is undercounted), so its figures are no longer presented as final.

### Fixed

- A turn's explanation now names cache-write tokens as well as new input and
  cache reads, and reads "1 token" / "18 tokens" instead of "token(s)".

## [0.2.1] - 2026-11-06

### Changed

- Maintenance release. The simulator was checked against real Claude Code and
  Copilot Chat session logs (no mismatch in Copilot's 39 requests), and a
  flaky internal test was fixed. Nothing changes in what the extension shows.

## [0.2.0] - 2026-11-06

### Changed

- **Requires VS Code 1.145 or later** (was 1.144).

### Added

- **Vendor-aware Learn.** Learn scenarios are now simulated on a vendor and
  model you pick (Anthropic, OpenAI, Google or xAI), using that vendor's
  documented caching rules and real prices instead of illustrative numbers.
  The turns table gains a Cache column (hit, partial, miss, unknown), each turn
  has a generated note, AI Credits show their USD equivalent on hover, and an
  assumptions popover and a sources footer say what the numbers rest on. The
  Learn view lists the 17 scenarios that apply to Copilot (the Claude-only
  1-hour cache scenario is hidden), and the `/clear` and `/rewind` scenarios use
  VS Code wording. The Learn numbers differ from earlier versions: cache
  misses are no longer billed twice, and 1-hour cache writes and images follow
  Anthropic's documented rules.
- **Agent Host sessions.** Chats from VS Code's default Copilot harness
  (VS Code 1.143 and later) are listed in the Sessions view with their turns,
  tokens and AI Credits.
- **Agent Host turn text and tool calls.** Prompt and response text, the turn
  inspector, tool calls with outcomes and the system prompt for these chats
  come from the Copilot CLI's event log, read locally. A session whose log is
  missing or unreadable shows these as not available, with the reason. The Tools tab stays
  unavailable, since the log records no tool definitions.
- **Agent Host cache-write and reasoning tokens.** For chats from the default
  harness, the Cache write and Reasoning columns come from the Copilot CLI's
  per-call usage records (Copilot CLI 1.0.95 and later). They're used only
  when the records add up to the turn's token totals; otherwise both show as
  unknown, with the reason. The optional
  `github.copilot.chat.otel.dbSpanExporter.enabled` setting doesn't apply to
  these chats.
- The MCP server shows as AI Credits Analyzer, with its author, a link
  to the GitHub repo and the extension's icon, in clients that display
  them.

### Changed

- **Setup.** The two debug-logging warnings are optional when VS Code's Agent
  Host store exists, since they only affect chats run with the Local harness.
- **Sessions order.** Sessions from the classic and Agent Host stores are
  listed together, newest start first.

### Fixed

- **The setup warning banner fits a narrow panel.** At 360 px (and 320 px)
  wide, long setting ids wrap and the fix and Dismiss buttons move under the
  text, so the page no longer scrolls sideways.
- **Debug logging switched on mid-session no longer shifts usage onto the
  wrong turns.** For a Local harness chat whose debug log starts after the
  chat's first turn, the panel showed later turns' tokens, AI Credits and
  tool calls on earlier turns. Turns are now matched on the prompt text; a
  turn that can't be matched with certainty shows its usage as unknown. The
  session's total stays unknown while some turns have no usage.
- **A session's AI Credits are the same in the Sessions view, the status bar,
  the panel and the MCP tools.** For a Local harness chat whose debug log has a
  turn that Copilot Chat's session store has no record of (an interrupted or
  still-running turn), the Sessions view counted that turn's AI Credits and
  the panel and `get_session_cost` did not. The panel now lists that turn, with
  its tokens and AI Credits and a note that its text isn't recorded, and every
  view counts it. When a turn in the session store has no usage in the debug
  log, the Sessions view now shows the session's AI Credits as unknown, as
  the panel does, instead of a partial total.
- The Setup view and the first walkthrough step no longer say Copilot Chat
  debug logging is needed for token data. It matters only for Local harness
  chats; Agent Host chats (the VS Code default) need no setting.

## [0.1.0]

The first release.

### Added

- **A panel that fits the editor:** it follows your VS Code theme (light,
  dark and high contrast) and any panel width, without cutting anything
  off; pick sessions in the side bar's Sessions view and Learn scenarios
  in its Learn view.
- **Analyzer panel** for your GitHub Copilot Chat sessions, read from the
  logs on your machine: a per-turn table of uncached input, cache read and
  write, tool, vision, reasoning and output tokens, AI Credits and a
  running total; a plain-language explanation of each turn; the system
  prompt broken into its parts, which can also be opened as a read-only
  editor tab; the tools loaded and used; and a request/response inspector
  per turn. Unknown figures are shown as unknown, never as 0.
- **Learn mode** with 18 sample sessions on prompt caching, compaction,
  model switches and other events that change what a turn costs.
- **Tool audit** for a session and across sessions: outcomes, why calls
  failed and retried commands.
- **Insights dashboard** over your Copilot Chat sessions: spend by day and
  model, cache hit ratio, tool-call failures, and signals to review
  (risky commands, anomalies and behaviour changes).
- **AI-advice export**: a metadata-only bundle (never chat message text)
  to paste into a chat for advice.
- **Sessions** and **Setup** views in an Activity Bar side bar. Sessions
  are grouped by day with their AI Credits totals; Setup lists Copilot
  Chat logging settings that need changing, with Fix buttons that open
  them.
- **Status bar** item with today's AI Credits and how many of today's
  sessions have cost data.
- **Get Started walkthrough** in five steps, opened once on first run.
- **MCP server** for Copilot Chat agent mode with nine read-only tools,
  off until you turn on `aiCreditsAnalyzer.mcp.enabled`. An untrusted
  workspace's settings can't turn it on.
- Follows the VS Code color theme, including high contrast; works by
  keyboard; "View as table" for every chart; layouts for narrow panels;
  respects reduced motion.
- In Remote-SSH, WSL and Dev Container windows, installs on the remote
  side, where Copilot Chat writes its logs.
- No network requests and no telemetry.
