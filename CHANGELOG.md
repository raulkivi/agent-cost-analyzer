# Changelog

**Last changed:** 2026-12-18 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Learn: scenarios 13 and 19, which apply to Claude Code only, show a "Claude Code" tag on their row in the scenario list and in the open scenario's header.
- A model its vendor retired now stays in the vendor profile with a retirement date per channel, so sessions that ran on it (for example Claude Fable 5, retired from Copilot on 2026-12-14) can be replayed again.

### Changed
- The savings report skips a cheaper model its vendor retired on the session's price channel and takes the next one still offered; when every cheaper model is retired the session is listed as not analyzed.
- Models a vendor has shut down on its own API (Claude Opus 4.8 fast mode on 2026-11-30, Gemini 4 Argon on 2026-12-15) are no longer offered as replay targets for Claude Code sessions or with API prices; GPT-5.3 Codex and GPT-5.4 nano stop being offered on 2027-04-01. Learn is unchanged.
- Cost answers over many sessions (`get_project_cost`, `get_repository_cost`, `get_cost_rollup`, compare, statements, estimates, the cost charts) read only what cost needs: no tool-call audit or findings, and Claude Code and pi reuse the sessions the listing just built. A first call over a large Claude Code log folder takes less than half as long, repeat calls about a third, and the cache holds far less memory. Outputs are unchanged.
- Learn's "Simulate on" picker and Vendors tab, and the replay "Replay on" and "Add model" lists, no longer offer models GitHub retired from Copilot. A Claude Code session can still be replayed on them where the vendor's own API serves them.
- The Anthropic, OpenAI and Gemini API price books now price Claude Fable 5.2 and Claude Mythos 5.2 (from 2026-11-09; their fast mode from 2026-11-09 for Fable and 2026-12-18 for Mythos), Gemini 4 Carbon (from 2026-11-10), Neon (2026-11-18) and Hydrogen (2026-11-12), and GPT-6.2 Astra and GPT-6.2 Sol (from 2026-11-17) and GPT-6.3 Astra (from 2026-12-11), their release dates. `gpt-5.5-pro`, `gpt-5.4-pro` and `gpt-5.2-pro` are priced from 2026-12-18; OpenAI publishes no cached-input price for them, so cached tokens cost the full input price. GPT-5.6 Sol has its list price from 2026-12-01, after its promotion. They end Claude Opus 4.8 fast mode on 2026-11-30, GPT-5, GPT-5 mini, GPT-5 nano and o3 on 2026-12-11, GPT-4o, GPT-4o mini, GPT-4.1 and GPT-4.1 mini on 2027-01-14, and GPT-5.1, GPT-5.3 Codex and GPT-5.4 nano on 2027-04-01, the vendors' shutdown dates: turns before then keep their price, and later turns on these models have an unknown price.
- Learn scenario 13's explanations now say the 1-hour cache is the Claude Code subscription default (5 minutes for API-key use and subagents) and show what it costs and saves; its turns and figures are unchanged.
- Learn mode's vendor assumptions now state four documented behaviors the simulation doesn't model, with their sources: OpenAI's top-level instructions and `configuration_update` effort changes on newer GPT models, Anthropic's thinking-block preservation per model, and Claude Code rebuilding the project context (CLAUDE.md, memory) after compaction. Scenario 3 notes the Claude Code difference. The Anthropic effort assumption now names the models Anthropic lists. No simulated figure changes.

### Fixed
- Session cost in chat: the "Context overhead" bar now tells its parts apart by pattern as well as color, and every part reaches 3:1 contrast on the page in light and dark themes.
- The "Replay on" and Compare models "Add model" pickers follow the selected prices. If switching prices retires the chosen model, the picker returns to Off with a note naming the model, channel and date.
- Past sessions on models GitHub removed from Copilot (Claude Fable 5, Claude Opus 5, Gemini 3.8 Flash, Gemini 4 Argon, Grok 4.6 and others) are no longer "not replayable".
- Requests over all sessions (the MCP tools `get_project_cost`, `get_repository_cost` and `get_cost_rollup`, and the Dashboard) no longer rebuild most sessions on every call. The session cache now weighs a detail session by the memory it holds rather than by the size of its log files, so large Claude Code folders and VS Code Copilot Chat detail sessions stay cached; a repeat call over a large log folder is about ten times faster.
- A first all-sessions request over a large Claude Code folder no longer reads subagent transcripts twice: the run-summary cache now holds one full listing (10,000 files, 400,000 lines) and never evicts what the current listing read. Subagent transcript lines that are not model responses are no longer parsed once the run's start and id are known.
- Learn scenario texts now match their tables. Scenario 14 starts on the cheaper model and switches to the more capable one at turn 3, as its text says (it switched to the cheaper one before); its figures change. Other explanations were corrected where they contradicted the table: scenario 1 no longer mentions image tokens, scenarios 4, 5 and 14 no longer call a cache miss "uncached" input, scenario 5 no longer says its spike is smaller than a model switch's, scenario 10 says the tool definitions are still read, scenario 11 says its turn carries the instructions-change tag, scenario 12 compares running totals at the same turn, and scenario 16 says a thinking toggle misses the conversation cache.

## [1.3.0] - 2026-12-18

### Added
- The session and scenario lists take the Ledger design: the current row has a tinted ground and a 2px accent rule on its left edge, the heading is the small uppercase label, and Comfortable density gives the rows more room. A session whose cost is unknown now says "cost unknown" in its row. Dense rows keep their height.
- The standalone app's header has a Display button that opens a panel with a Density setting, Dense or Comfortable. Dense is the default and the layout as it was. Comfortable makes table rows 36px, controls 32px and body text 15px for easier reading and touch, and the choice is kept in the browser and applied before the page first paints. The VS Code extension and the MCP views do not offer it.
- The standalone app's views have URLs. Mode, log source, the open session or scenario, the view (Turns, Tool audit, All sessions, the Dashboard and its tab, the Projects editor), the selected turn, the right panel's tab and an open inspector are in the address (`#/analyze/session/<id>/turn/3`). The browser's Back and Forward step through the views, a reload keeps the view, and an address can be bookmarked or shared. Opening the app with no address in the hash returns to the last view. An address that names another log source switches to it. A session that no longer exists opens that source's session list with a notice, and a turn past the end opens the first turn. The Savings tab's filters (window, provider, prices, include simulated) are in the address too (`#/analyze/dashboard/savings?days=7&only=claude-code`), so a reload or a link keeps them. The Dashboard's range, cost basis, list box selections, each tab's filters and the Billing tab's project and month are in the address too (`#/analyze/dashboard/compare?range=7&f.project=portal`), so a reload or a link opens the same figures; changing the range starts over on Overview with nothing selected. So is the All sessions date range (`#/analyze/rollup?range=all`). So are the replay choices of a session: the model, the price channel and Compare models (`#/analyze/session/<id>?replay=<model>&channel=api&compare=1`). A replay model that no vendor profile offers, or on a log source that cannot be replayed, opens with Replay off and the choices dropped from the address. The VS Code extension's panel also reopens on its last view and has a Back button (see its changelog).
- The MCP tool `get_turn` and the turn detail API (`GET /api/sessions/:id/turns/:turnIndex`) give a turn's usage per round, one round per model request: tokens, AI Credits where the log records them per request, and pi's own cost. A figure the log keeps only per turn, such as a VS Code Agent Host turn's AI Credits, is unknown with a reason, never 0. Model calls the turn counts that no round shows (a Copilot helper agent's request, a subagent's calls, pi's tool-result usage) are listed apart, so the rounds plus them add up to the turn's own figures. The totals say how many rounds know each figure.
- The app's turn inspector shows the selected round's usage below the round switch: token counts (uncached input, cache write, cache read, reasoning, output) and AI Credits where the log records them per request. A figure the log keeps only per turn reads "unknown" with its reason, never 0; a round from a source without per-round usage reads "per-round usage unknown". There is no priced cost per round, and the calls outside the rounds are not shown.
- The standalone app's theme setting offers Paper (a white, cool-gray light theme) and High contrast (white text on black, white borders, a yellow focus ring and dashed or dotted series lines) beside Auto, Light and Dark. Auto now chooses High contrast when the operating system asks for more contrast (`prefers-contrast: more`), and follows that setting and the color scheme as they change. A choice stored before keeps working. The setting is still absent in the VS Code panel and the MCP Apps views, where the host sets the colors.
- Learn mode has a nineteenth scenario, "MCP Tool Change with Tool Search (Claude Code)", listed under the Claude Code harness only. With tool search on, the default on supported models, a server that connects mid-session keeps the cache; scenario 5 shows the same change missing it when tools load upfront.

### Changed
- UI text and MCP tool text now use US spelling throughout (for example "Not analyzed", "Behavior change", "Analyze"); field names in tool output are unchanged.
- The timeline under the turns table is a strip of one column per turn instead of a plain slider, in the standalone app and the VS Code panel. Each column's height is the turn's cost on one basis for the whole session (AI Credits where the log has them, else the cost the log reports, else the priced cost), so the most expensive turns stand out; the most expensive one fills the 32px strip and any known cost above zero is at least 2px. A turn whose cost is unknown is a hatched column at half height, never an empty one, and a compaction turn has a 4px cap in the text color. The head reads "Turn 3 of 8 · 5.37 AI Credits" (or the reported or priced cost in dollars), the current turn is ringed, and Previous and Next buttons step one turn. Click or drag along the strip to pick a turn; it stays one slider for the keyboard (Left and Right step, Home and End jump) and screen readers hear the turn and its cost or "cost unknown". In a long session every turn still fits: the columns lose their 2px gaps, and below one pixel a turn, neighbors share a column showing the highest cost among them. The block is about 41px taller in Dense (60px to 102px) and 49px in Comfortable (64px to 113px).
- The standalone app's header shows the product glyph (three rising bars on a rounded accent square) instead of an empty frame beside the name, in every color mode, and the glyph sits 8px from the name. In Comfortable density the header takes the spec's spacing: 8px above and below, 24px at the sides, 16px between controls. The server's status and version ("Server: ok · v1.0.0") moved from the header into the Display panel, as a muted last line under Density; the header now shows a warning tag (with a triangle mark) only when the server is not ok or did not answer, such as "Server unreachable".
- Dashboard list boxes show each value's state with more than color: a selected value has a filled square mark, an alternative one a hollow square, and an excluded value's label is struck through. Possible values have no mark but keep its space, so labels line up. Row grounds, text colors and heights are unchanged. Each row also carries its state as a text description for screen readers, not only a hover title.
- The right-hand pane's view switch (Explanation, System prompt, Tools; Explanation and Vendors in Learn) is now a row of tabs with a 2px underline on the selected one, in the pane and in the turn details drawers. Arrow keys, Home and End move between the tabs, the selected tab is the one Tab stop, and the row scrolls sideways in a narrow panel instead of wrapping. Dense keeps the 28px row; Comfortable makes it 36px.
- Analyze's view switch (Turns, Tool audit, All sessions, Dashboard, and Savings in the VS Code extension) is now a row of tabs with a 2px underline on the selected one, in the standalone app and the VS Code webview. Arrow keys, Home and End move focus along the row and Enter or Space opens the view, so a keyboard sweep does not load data; links and the browser's Back and Forward work as before. Narrow windows still use the View select.
- The Dashboard's view switch (Overview, Cost over time, Compare, Project, Billing, and Savings in the standalone app) is now a row of tabs with a 2px underline on the selected one. Arrow keys, Home and End move focus along the row and Enter or Space selects, so a keyboard sweep loads nothing; Back, Forward and links to a view work as before. Below 700px of Dashboard width the views are still the View select, and the period, cost basis and other settings stay segmented controls.
- Side drawers follow the Ledger v2 Drawer look: 420px wide (full width below 720px) on the overlay ground with a strong edge, a fixed head and a scrolling body. This covers the turn details at the medium layout and a Compare row's details in a narrow panel. They are not modal: there is no backdrop and no focus trap, and the page behind stays usable, so you can still click another turn or another row's Details with a drawer open. Escape closes a drawer and focus returns to the control that opened it. The inline details drawer in narrow panels and the Columns dropdown are unchanged.
- Empty, loading and error states follow the Ledger v2 specs, in the standalone app and the VS Code webview. An empty view shows a dashed frame with a 24px glyph, a title and one line of help. Loading skeleton rows are 28px high (36px in Comfortable) on the sunken ground and no longer shimmer, and the progress bar slides only when the system allows motion. The error keeps its alert, icon and text and takes the danger colors.
- The standalone app's data components follow the Ledger design system: table headers sit on the surface with a strong underline and the 0.08em overline, rows are 28px (36px in Comfortable) with flat hairlines and a tinted, ruled selected row, KPI tiles are 24px figures on the surface (28px in Comfortable), the allowance meter is a 6px track whose near-the-limit fill is the text color and whose over fill is the danger red, the config banner is an accent-tinted box, and the turn inspector's payload blocks sit on the sunken ground in the JSON colors. In-app cards no longer carry blueprint corner marks; only the MCP Apps chat views keep them on their outer frame.
- Buttons, text fields, selects, segmented controls and tags follow the Ledger v2 specs: buttons are 28px high with a strong square edge, disabled buttons are muted with a dashed edge instead of faded, fields sit on the sunken ground with a strong edge and a text-colored hover edge, tags are 12px with the text color on every tint, and the status tag's dot is round. The VS Code webview and the MCP Apps views take the same rules.
- Dialogs follow the Ledger v2 Dialog spec: an overlay ground with a strong edge and the overlay shadow, a 20px title, 16px padding and square corners on every dialog, standard dialogs 480px wide at most, and a backdrop from the scrim color. Connect an agent (760px) and the replay summary (720px) keep their width; the allowance and billing dialogs are the standard width. The VS Code panel takes the same rules.
- The standalone app's Color theme select moved from the header into the Display panel, above Density; each setting has a visible label. The header shows one Display button. The panel stays open while you change a setting, and Escape closes it and returns focus to the button.
- Cost colors follow the Ledger palette. Waterfall increases are rust and decreases blue, in the standalone app (light `#e34948` to `#b86b52`, `#1c5cab` to `#1f4e85`; dark `#e34948` to `#dc6443`, `#3987e5` to `#9cc8f0`) and in the VS Code extension's four themes. Invalid form fields and the Projects summary box take the danger red instead of the cost-increase color. In the MCP Apps views, price rises, replay increases and their money figures are rust text and falls are blue text, instead of text mixed from the host's danger and success colors; the cost change waterfall's bars are rust for a rise and blue for a fall, instead of the host's red and green; a failed estimate uses the danger text color.
- The system prompt inspector shows a Composition by size bar above its panels: one segment and one filter chip per category, sized by the part's estimated tokens (from text length, labeled as estimates) with each share to one decimal. Selecting a segment or chip shows only that category's parts and dims the other segments; All parts clears it. Each part now has a heading with its name, its literal tag and its size, a colored rail in the margin, and a Collapse button when it has subparts; text after a part's subparts is labeled "continued after its subparts". The description panel gains a breadcrumb, the tag and the size. The text formats are Readable, Raw and Icicle: Readable replaces Pretty and sets each instruction as a paragraph with the tag as a label, not re-indented tags; Raw shows the exact text with the opening and closing tags in bold; Icicle is unchanged.
- The standalone app now uses IBM Plex Sans for text and figures and IBM Plex Mono for identifiers and code, in place of Commit Mono everywhere. Figures keep a fixed width in columns and KPI tiles, headings are semibold, and the smallest labels (10px) are now 11px. The fonts ship with the app; no network request is made for them.
- Chart tooltips follow the Ledger ChartTooltip spec: an overlay ground with a strong edge and shadow, a title row, value rows and a muted footer (coverage, unit, sources). The cost-over-time plot, the price-change tags and the tool-outcome columns open them on keyboard focus as well as hover, and Escape closes them. Chart gridlines use the border color, the baseline the strong border, the selected band the accent tint, and column tops are square instead of rounded 4px. Bar thickness is unchanged.
- The design is now called Ledger in the documents (formerly Industry). The VS Code extension's icon moves to the Ledger accent fill, `#4b607c`, from the Industry slate `#5980a6`.
- Small color changes in the standalone app, from moving the last hard-coded colors onto the design roles: rules between table rows and between list-box values are now the hairline border color (stronger than before; a bright gray in High contrast); the faint decorative corner marks and the small values beside bars are now the muted text color; the dimmed page behind a dialog is the scrim role (darker in Dark, a cooler black in Light); the alert figure's red is the danger text color (`#a6352d` in Light, `#f0907a` in Dark); hover washes on chart columns, bar rows and savings rows are one shade (6%) instead of three (5% to 6%); a hovered session row takes the accent tint. The VS Code panel and the MCP views follow where they show these parts, and the list box, selection and severity colors there take the Ledger palette of the theme kind.
- The system prompt inspector colors each part by its category (Identity and policy, How to work, Tools, Response style, Your additions, Skills, Memory, Agents, Workspace context, Other) instead of by order of appearance, so the same kind of part has the same color in every prompt. A tag the table does not list is Other, and a nested part keeps its top-level part's color at every depth instead of a lighter shade. The text pane is no longer tinted; the menu swatches and the icicle carry the color. In the VS Code extension the colors follow the editor's theme kind (see the next entry).
- The standalone app's colors move to the Ledger palette: hairlines and borders are flat grays, succeeded marks are teal and failed marks crimson, and the dark theme's accent shades, rust and sunken panels shift slightly.
- The VS Code extension and the MCP Apps chat views now take the Ledger colors for each host theme. In the extension, tool-call status marks, chart series and the system prompt inspector's category colors use the Ledger light, dark or high-contrast palette to match the editor's theme kind: succeeded marks are teal and failed marks crimson in every theme, a dark theme gets the dark status, prompt-category and green series colors, and High Contrast gets brighter series, status and category colors. Grounds, text, borders, buttons and focus still follow the editor, and the hatching of stacked series and tool-call outcomes takes the editor's background color instead of white. In the MCP Apps views the accent (chart bars and lines, links, kickers, primary buttons, checked segments, the product mark) moves from the Industry slate blue to the Ledger accent blue in light and dark.
- The Dashboard's AI Credits by day chart now shows a day whose turns have no known AI Credits as a gap labeled "unknown" instead of leaving it out, and marks a partly known day with a hatched remainder on top of its bar. Its table's Note column is now Coverage ("all 2 turns known" for a complete day), and an unknown day's reason moves to a Note column.
- The All sessions view's tool-call outcomes per day chart now says how many tool calls have no time and so are not on any day, in a note under the chart and in its table. Before, they were left out without a word.
- The Compare tab's Where the money went chart now has a table with one Share of total column. Before, its table had a column for every group that read "unknown" in every row but the group's own.
- The Tokens by model chart now ends a model's bar in a marker when a token type is known for only some of its turns, and its table says how many turns that type covers. A type no turn reports reads "unknown" instead of 0.
- The session header's AI Credits sparkline now draws whenever a turn has known AI Credits: known turns are line runs and an unknown turn is a dashed gap where the line breaks, and one known turn is a dot. Before, one unknown turn replaced it with "AI Credits: unavailable". Its table gains a Note column with each unknown turn's reason.
- The Compare models chart's axis now uses the shared round ticks: a top of 11.69 reaches 12 in steps of 2 where it reached 15 in steps of 5 (a narrow chart keeps fewer ticks), so bars are longer against it. A model with no total shows a dashed gap marker beside the word "unknown" and its reason, and the table gives the reason in a Note column.
- The Cost over time chart of one project or repository keeps room free at the top for a partly known period's hatched cap, so its columns are slightly shorter. An unknown period's dashed gap is as wide as a column, not 28 pixels, and "unknown" is written once over a run of adjacent unknown periods. Its table gains a Note column with the reason for each unknown period.
- The Cost over time running total no longer adds 0 for a period with no known cost and holds level: that period is a dashed gap labeled "unknown" where the line breaks, and every later point, and every point after a partly known period, is a hollow marker because the total is a lower bound from there on. Its table gives each total's turns known so far and the reason for an unknown period.
- The Cost over time chart of two to four projects or repositories draws each series' unknown periods as its own dashed gap, in a lane of the plot's height kept for that series and outlined in its color, instead of one band across all series, and writes "unknown" once over a run of adjacent unknown periods. Its table gains a Note column with the reason for each unknown figure.
- The Compare tab's Growth chart (cost indexed to the first period = 100) starts each line at its base period with nothing drawn before it, and draws each line's unknown periods from there as a dashed gap labeled "unknown" in a lane kept for that line, instead of one band across all lines, so no two "unknown" labels overlap. Its table gives the reason for an unknown period in a Note column, leaves a line's cells before its base period empty and has a row for the line at 100; a partly known period is a hollow marker.
- The Cost over time small multiples (five or more projects or repositories) now write "unknown" in each dashed gap, inside the plot, and draw a run of adjacent unknown periods as one gap. Their shared table gains a Note column with the reason for each unknown figure.
- The Compare tab's share chart and the Project tab's cost by vendor, by model and tokens by type charts show a group, vendor, model or token type with no known figure as a gap reading "unknown" instead of a 0 bar. A partly known one ends in a marker and its table says how many turns are known.
- The chat views' per-turn chart (session cost), daily AI Credits chart (cost rollup) and cost per period chart (cost over time) now write "unknown" above each run of unknown turns, days or periods, and each has a "View as table" button with a table of the same figures.
- The cost per period chart in the chat view now keeps the top 12 units of its plot free for the hatched cap of a partly known period, so its bars are slightly shorter when a period is partly known, and its table says how many turns are known.
- The failed calls per day chart in the chat view now draws a day with some tool-call outcomes unknown as partly known (a hatched cap on its bar, "n of m calls known" in its table) and reads a listed day with no tool calls as 0 instead of unknown. Its table is now the chart core's, with unknown days reading "unknown" and their reason.
- The replay chart in the chat view (per-turn credits, measured and simulated) now writes "unknown" above each run of turns with no figure, with a band per line: a turn whose measured figure is unknown gets one too, not only the turns not replayed. Its "View as table" now shows the chart's table with "unknown" for a missing figure, a Note column with the reason, and the Cache column.
- The context overhead bar in the chat view (session cost) now shows a system prompt component with no token count as a hatched marker after the known segments, so the known segments are slightly shorter, and its name says how many components are unknown. It has a "View as table" button with a table of each component's count and share, and a Total row that reads as partly known when a component is unknown.
- The replay chart's direct labels, Measured and Simulated, now have a halo in the page's color, so Simulated stays legible when the hatched band of an unknown turn lies behind it.
- The Anthropic API and Gemini API price books end Claude Sonnet 4.5 on 2026-11-30, Claude Opus 4.5 on 2027-01-22 and Gemini 4 Argon on 2026-12-15, the vendors' retirement dates: turns before then keep their price, and later turns on these models have an unknown price.
- GitHub Copilot prices follow the table GitHub publishes (checked 2026-12-18): GPT-6.3 Astra (from 2026-12-12) and Kimi K3.1 Pro (from 2026-12-15) are priced. Claude Fable 5, Gemini 3.8 Flash, Gemini 4 Argon and Grok 4.6 were retired on 2026-12-14: turns before then keep their price, and later turns on them have an unknown price. The Google vendor profile's default model is now Gemini 4 Carbon, and Gemini 4 Hydrogen has no cheaper sibling.
- Learn mode simulates Gemini's cache rules that Google now documents for Gemini 4: a tool change or a reasoning toggle misses the whole cache, and an instructions edit keeps the tool definitions cached. These turns showed "unknown" before. The caching notes and assumptions for Google, Anthropic, xAI and OpenAI follow the vendors' current docs (checked 2026-12-18).
- Gemini simulations apply two caching rules Google documents for Gemini 4. A prompt under 4,096 tokens reads nothing from the cache. A turn that adds fewer than 2,050 tokens reads the previous request without its last 2,050 tokens, so those tokens are billed again at the standard input rate. Gemini figures rise in Learn mode, in session replay and Compare models ("would have cost about"), and in cost estimates on a Gemini model. A cache miss on a prompt below a model's minimum is no longer labeled a cache expiry; this also changes Claude Haiku 4.5 turns under its 4,096-token minimum.

### Fixed
- A period's cost now includes every turn dated in it, even from a session that started before the period, in `explain_cost_change`, `get_project_cost`, `get_repository_cost`, `compare_costs` (both periods), `estimate_cost`, observed `get_price_changes`, and the Dashboard's cost series, comparison, Project tab and variance. Before, those turns were missing and totals came out too low; the same month could differ between tools.
- Reading a log with very long lines is much faster. A record of many megabytes, such as a logged API request in a recent Claude Code session, made the reader copy the unfinished line again with every chunk it read; on a large log folder the cost tools could take over a minute and time out in an MCP client. The line is now joined once.
- A Claude Code session with a subagent run whose transcript is missing no longer loses the figures and priced cost of its first turn; only the turn that started the run is unknown.
- VS Code Agent Host sessions count the AI Credits that background subagent runs spend between turns. Such runs can keep working after a turn ends; their AI Credits are in the session's running total and in no turn, so the session's cost, the monthly allowance, the repository and project costs, the cost rollup and statements understated what Copilot billed. The session is now billed at the sum of its turns plus the amount by which its last recorded running total exceeds the turns up to that point, named "spend between turns": `get_session_cost` and `get_cost_rollup` return it as `betweenTurns`, by-model figures show it on a "Between turns" model, the Dashboard and charts count it in money only, and turn counts, token figures and rankings of turns leave it out. `estimate_cost` and `explain_cost_change` leave it out too, and the estimate says how much. A statement re-run for a period with such sessions can now differ from the one issued before. The session view explains the gap: a note with the amount and the reason, and a **Between turns** footer row that makes the AI Credits column add up to the session total (it is not a turn); the MCP App's session cost view carries the same note.
- The Savings report's unused-tools row now lists a session that loaded the tools but made no model request in its coverage line ("This session made no model request, so its tools cost nothing."). Before, such a session was left out without a word, so the row's session count could differ from what the logs show.
- The tool-call audit lists a subagent run that keeps going across turns once, with all its tool calls. A Copilot CLI background run that was still working when the next message arrived had one row per turn, each with part of its calls, and counted more than once in the number of runs (the app's Tool audit, `get_session_audit` and `get_audit_rollup`).
- The tab rows in the VS Code panel no longer show a small scroll control at their right end. The selected and hovered tab's underline is now the full 2px, where the row had clipped it to 1px.
- The Compare tab's Where the money went bars show a pattern per project again (solid, hatch, dots and so on) beside its color, in the bars and the legend swatches. The Ledger chart-core port had drawn them all solid. A project keeps its pattern when others are filtered out.
- A Savings row's coverage line no longer shows a stray `;` after a full stop ("...can't be found.;"). The reason's own full stop is dropped before the separator, in the standalone app, the VS Code panel and the MCP Apps view.
- Savings row titles start at the same left edge in every row. Before, the rank column took a share of the spare width that depended on the width of the row's amount, so titles sat up to 14px apart.
- The "unknown" label of a gap box in the Cost over time chart no longer touches the box's border: it sits inside the box with a margin, or beside it when the box is narrower than the word. Beside the box it takes the left side when a price-change line would cross it on the right.

### Changed
- Claude Code, pi, mitmproxy and VS Code Copilot Chat sessions load faster when you view them again: the app keeps each parsed session in memory until its log file, or another file it reads (a Claude Code subagents folder, the pi system prompt log, a Copilot Chat debug log folder or `agent-traces.db`), changes. Copilot Chat sessions also build again when their rows in the session store change. The dashboard no longer searches every log file to find each session. Set `AGENT_COST_ANALYZER_SESSION_CACHE=off` to read every file on every view, as before.
- GitHub Copilot costs for Gemini 4 Argon and Gemini 4 Carbon use the list price from 2026-12-01, when GitHub's promotion ended: $4.00 input, $0.20 cached input and $20.00 output per 1M tokens, double the promotional price. Turns before that day keep the promotional price. Claude Opus 4.8 (fast mode) left GitHub's price table on 2026-12-01; its turns before then keep their price, and later turns have an unknown price (checked 2026-12-12).

## [1.2.0] - 2026-11-19

### Added
- The MCP server is listed in the official MCP Registry as `io.github.raulkivi/agent-cost-analyzer`.
- A Claude Code plugin in this repository registers the MCP server: `/plugin marketplace add raulkivi/agent-cost-analyzer`, then `/plugin install agent-cost-analyzer@agent-cost-analyzer`.
- The standalone app's header has a Connect an agent button: a dialog that shows how to register the MCP server with each client, with copy buttons. It changes nothing on its own.
- Each app release attaches a Claude Desktop bundle (`agent-cost-analyzer-<version>.mcpb`) that installs the MCP server when opened.

## [1.1.0] - 2026-11-19

### Added
- `agent-cost-analyzer mcp install`, `uninstall`, `status` and `config` register the MCP server with Claude Code, Claude Desktop, Cursor, VS Code, VS Code Insiders, Codex and Gemini CLI. `install` and `uninstall` show each step first and ask before applying (`--dry-run` stops after the plan, `--yes` skips the question); `status` reads without writing; `config` prints the command, JSON or TOML to paste yourself.
- The app prints how to register its MCP server (`npx agent-cost-analyzer mcp install`) when it starts in a terminal.

## [1.0.0] - 2026-11-17

### Added
- Prices for Claude Fable 5.2, Gemini 4 Carbon and Gemini 4 Hydrogen, from the Copilot price table that GitHub publishes (checked 2026-11-16). Gemini 4 Carbon is a promotional price until 2026-12-01.
- A GitHub Copilot Chat session's turn now lists the tool calls of the subagent runs it started, after the main agent's calls, each marked with the run it belongs to, so the tool-call counts and failures include them. A run whose log is missing, unreadable or empty, a run started by another subagent, and a subagent tool that writes no log are named with the reason their tool calls are unknown, never counted as zero. A call that appears in both the main log and a run's log is counted once.
- The standalone app's header, in Analyze mode, shows a monthly AI Credits allowance gauge: the month's total of the allowance, with a meter and the level in words ("near limit", "over"; "at least" when some sessions have no cost data; "unknown" never reads as 0). Click or Enter opens a details dialog (period, coverage, split by harness, what is not counted); Change allowance opens a settings dialog with Remove allowance. The extension does not show it.
- The savings report now lists unused tools for pi sessions: each tool a pi session declared and never ran, with its definition tokens per request (an estimate) and the requests it was declared for, including a tool pi dropped or added mid-session. pi on a local model has no price, so its rows say "Not priced" with the reason and rank last; their tokens and requests are shown, never a made-up dollar figure. A branch of a forked pi file counts the requests it shares with an earlier branch once. Sessions without a system message in the file (only the logger's record) stay under Not analysed. <!-- codespell:ignore analysed -->
- MCP tool `get_monthly_allowance` in the standalone server: the AI Credits used so far this billing period against the monthly allowance set in the app, the same answer as the app's header. Read-only, no arguments; a lower bound says "at least", and unknown is never 0. The extension's MCP server does not have it.
- Any session whose model has no known price channel, not only pi, now gets its unused-tools row with "Not priced" and the reason, instead of being left under Not analysed. <!-- codespell:ignore analysed -->
- The MCP tool-call audit tools tell the main agent's calls from subagents'. `get_session_audit` and `get_audit_rollup` return `byOrigin` (and `get_session_audit` the `subagentRuns` with the reason for any run that could not be read; `get_audit_rollup` `sessionsWithUnreadSubagentRuns`), `list_tool_calls` and `get_turn` mark each call's `origin`, and `list_findings` names the run behind a finding. `list_tool_calls` and `list_findings` take an `origin` filter, and `list_tool_calls` a `runId` filter; with neither, both are returned and the totals are the true totals. A subagent call's own arguments (its prompt) are not shown.
- The MCP App's tool-call audit view shows subagent runs. A session with subagent runs gets "incl. N calls from M subagent runs" under the Tool calls figure, a Calls by agent split, an All / Main agent / Subagents filter for the figures, and a Subagent runs list with each run's calls, failures and unknown outcomes. A run whose calls could not be read says why and shows Unknown, never 0; a run with a flag keeps its figures. The date-range audit adds the same sub-line and the number of sessions with unread runs, and user-canceled calls are listed apart from failures. The findings view names the subagent run behind a finding ("by subagent run Agent-Explore (turn 4)").
- Claude Code sessions now report their subagent runs beside the totals. `get_session_cost` and the Sessions list show the number of runs with their tokens and priced cost, since Claude Code records no AI Credits; an unknown figure keeps its reason, never 0. A session replay (`replay_session`, `compare_models_for_session`) covers the main agent only and its coverage lists the runs it left out with their tokens and cost; the measured cost keeps them. The savings report reads the main agent only and each row says "N subagent runs not analyzed".
- A Claude Code session's turn now lists the tool calls of the subagent runs it started, after the main agent's calls, each marked with the run it belongs to, so the tool audit and the security findings include them. A run whose transcript is missing, not a regular file, unreadable, or nested beyond the read depth is named with the reason its tool calls are unknown, never counted as zero. A call a fork copied from its parent is counted once.
- The Tool audit tab and the All sessions audit show subagent tool calls. The Tool audit tab's Tool calls tile says "incl. N calls from M subagent runs" ("from K of M" when some runs could not be read), with a Calls by agent split, an Agent filter (All, Main agent, Subagents), an Agent column in the calls table, a Subagent runs table (an unread run shows its reason, never 0) and a Canceled count for calls the user stopped (not failures). The All sessions audit splits its totals into main agent and subagent runs, adds a Subagent calls column ("n/a" where the log has no subagents) and counts the sessions with unread runs. The turns table's Calls cell says how many calls came from subagent runs, the Explanation panel's subagent block gives each run its calls and failures, and a finding from a subagent call names its run.
- A run the analyzer placed by time instead of by a link to its start call (an orphan subagent log, an `explore_subagent` run matched by its time window, a Claude Code run matched by its first timestamp) now says "matched by time" in the tool-call audit: the Subagent runs table, the MCP App's runs list, and the `matchedByTime` field of `get_session_audit`'s `subagentRuns`.
- A Claude Code session's subagent runs now show in the web app and the MCP App's session cost view as tokens and a priced cost, never an AI Credits figure. The turns table marks the turn with a fork glyph (tooltip "incl. 2.04M tokens, $0.38 priced, from 2 subagent runs"), the Explanation panel lists each run's model, requests, tokens and priced cost beside the main agent's and the turn's, and the narrow layout's KPI tiles read "AI Credits n/a" with a Priced cost tile that carries the runs' sub-line. A run that could not be read shows dashes and its reason, and no total adds only what is known.

### Changed
- A tools row's "and N more" shows "(about X)", the rest's tokens, only when every listed tool was loaded in every session of the row; otherwise it shows just "and N more". A tool's figure is its average over the sessions that loaded it, so the difference would misstate the rest.
- A cache-break row (idle expiry, no idle gap, model switch) now leaves a session with any break that has no price out of its amount and lists it under the row's coverage with the reason, as the failed-calls row does; the session's own saving reads "Not priced". Before, the amount counted such a session's priced breaks only.
- The MCP tool descriptions and server instructions now explain Claude Code subagent runs: a turn's tokens include them, `get_session_cost`'s `subagents` gives tokens and priced cost, replay leaves them out, and an unread or unplaced run is unknown, never 0

### Fixed
- The date labels under the "Tool-call outcomes per day" chart (All sessions) no longer run into each other: the chart skips labels where they would touch. Every bar keeps its name and tooltip.
- The Dashboard's Compare tab and the list box legend spell "colors" in US English, like the rest of the app ("Colors follow the project", and the legend's accessible name "List box colors").
- The standalone app's dark and High contrast themes draw the hatching of patterned series and tool-call outcomes in the page's background color instead of white, so the stripes reach 3:1 on every bar (white was 2.6:1 on the dark failed-call pink). Light and Paper are unchanged.
- In the MCP Apps views, a dark host that sends no theme variables draws series 5 (and the response-style category), the agents category and JSON punctuation in lighter steps, so they reach 3:1 (4.5:1 for the text) on the assumed surface. Claude and VS Code are unchanged.
- A savings row's coverage line now lists each reason once, with the summed count, instead of the same reason twice with two counts (for example "13 not analysed: The log records no tool inventory for this session." where it read "5 not analysed: ... · 8 not analysed: ..."). It showed up when sessions from more than one log source shared the reason, in the Savings tab, the chat view and `get_savings_report`. <!-- codespell:ignore analysed -->
- In the chat, a Claude Code session's cost view now gains a Priced cost tile beside AI Credits, as in the web app; AI Credits reads "n/a" ("Claude Code has no AI Credits") instead of "Unknown". Its Top turns table reads "n/a" in the AI Credits column. An unknown priced cost still reads "Unknown" with its reason, never $0. Copilot sessions look as before.
- The Tool audit tab's status chips (Succeeded, Failed and the rest) count only the calls the Agent filter shows. With Subagents selected, the chips no longer include the main agent's calls, so each chip matches the rows it toggles.
- The replay summary of a Claude Code session with subagent runs now gives the runs' priced cost and tokens ("Their priced cost is $9.20 for 31.4M tokens.") instead of "Their cost is unknown: AI Credits are GitHub Copilot's own billing unit". A Copilot session keeps its AI Credits sentence. If the priced cost itself is unknown, the sentence says so with the reason, never 0.
- Reading a Copilot or VS Code session store no longer fails with "database is locked" while VS Code or Copilot is writing to it. The read now waits up to 5 seconds for the other app's commit instead of failing at once; the analyzer still never writes those files.
- A session in a savings row whose VS Code Agent Host title only repeated its first prompt no longer shows "Session <id>" as its title: the row shows the id alone, as for any untitled session.
- A Claude Code session with a subagent transcript that no turn could be matched to no longer fails to load in clients that validate the answer: the turn that carries that session-level unknown keeps the main agent's own figures beside it, and the shared turn-usage schema now accepts that shape.
- Claude Code subagent runs are now counted in a session's tokens and cost. Each run is added to the turn whose `Agent` call started it, priced on its own model, and the turn keeps the main agent's own figures beside it. The Sessions list and the session detail read the same runs, so they agree. A run that is missing, unreadable or cannot be placed makes its turn (or, for a folder that cannot be read, the session) unknown with the reason, never lower. Runs of a branch you rewound are not counted, and a run held by another session's folder is counted there only. Claude Code sessions without subagents are unchanged.
- VS Code Agent Host sessions that some VS Code Insiders builds cataloged under an `ahp-session:/` URI, instead of `copilotcli:/`, were missing everywhere: the sessions list, costs, savings and the monthly allowance. They now appear like any other Agent Host session, with their turns, AI Credits and turn text. A session cataloged under both URIs shows once.
- The chat's savings view names pi "pi" in a currency list's heading and in the list of sessions it could not check, instead of its provider id "pi-agent".
- `get_savings_report`'s text answer says "1 of 1 session" and "1 session." instead of "1 of 1 sessions" and "1 sessions." in a row's coverage and in the lists of sessions not checked or left out.
- `get_savings_report`'s description now tells the model that each listed session carries its start and its own saving over the window (not per week), and that an unused-tools row lists up to 20 of its tools with estimated tokens.

### Known limitations
- pi: a session forked with `/fork` starts a new session file that repeats the parent's earlier turns, so a total over both files counts those turns twice.

## [0.16.1] - 2026-11-16

### Added
- The npm package `agent-cost-analyser` (British spelling) is now a working alias of `agent-cost-analyzer`: `npx agent-cost-analyser` runs the same app, with the same options and the `mcp` command. It has one dependency, the real package, and no install scripts, and is published through the same release workflow with provenance. <!-- codespell:ignore analyser -->

## [0.16.0] - 2026-11-15

### Added
- A "Tools loaded but never used" row now lists its tools: each with its definition tokens per request (an estimate, "about N"), averaged over the sessions that loaded it, and "loaded in N sessions". The Savings tab and the chat view show the five largest and "and N more (about X)", where X is the row's total minus the five. `get_savings_report` carries up to 20 tools (`tools`, `toolsTotal`) and prints the first five. Under an exact `mcp__<server>__` group a tool shows its tool part; under an inferred `mcp_` group, its whole name.
- Each session in a savings row now shows its date and its own saving over the window, with the row's label ("up to", a range or Simulated), in the Savings tab and in the chat view; a session that could not be priced says "Not priced" with the reason once, and one without a start says "date unknown". `get_savings_report` carries the same two fields per shown session (no title) and prints them as `<id> (<date>, <saving>)`. The tool's Simulated rows no longer have a `rank` and are bullets, not numbers, in its text, and the chat view reads every coverage gap as "N not analysed: reason". <!-- codespell:ignore analysed -->
- Each session in a savings row shows its title first, then its id and date under it, in the Savings tab (the standalone app and the extension). The title is looked up in the browser from the session list the Dashboard loads, shown as text on one line (cut at 120 characters, in full on hover); a session without a title shows the id alone. Titles are not in the report, `get_savings_report`, the chat view or Copy.
- The npm package `agent-cost-analyzer`, from app 0.16.0: `npx agent-cost-analyzer` starts the app on http://127.0.0.1:5199 and opens your browser, with no clone. A running instance is reused, and a busy port moves to the next free one; `--port <n>` takes one port only, `--no-open` skips the browser, `--help` and `--version` do what they say. It needs Node.js 22.18 or newer and has no dependencies and no install scripts. It is published from the release workflow through npm trusted publishing, with a provenance attestation.
- `agent-cost-analyzer mcp` runs the read-only MCP server over stdio from the same package, with the interactive views included. Register it with `npx -y --prefer-offline agent-cost-analyzer mcp`, or install it globally for offline use.

### Fixed
- Savings action text now agrees with its counts: "1 session", "1 tool", "1 day", "1 break", "1 time", "1 token" and "1 minute" instead of "1 sessions" and so on, in every change's wording.

## [0.15.0] - 2026-11-15

### Added
- The chat views label figures priced from a price version you added "your prices", as the app does: cost over time and project cost, compare, cost change, the statement, the estimate and the savings rows. Billed and reported figures never carry it. The VS Code extension reads only the bundled price book, so its views never show the label.
- Figures priced from a price version you added (`channels.priceVersions` in `projects.json`) are labelled "your prices" in the app, with the version ids in the label's name and tooltip: the Dashboard's Cost tile, Cost over time, Compare, the Project tab, statement lines and the estimate, and the Savings rows. Billed and reported figures never carry it.
- MCP tool `get_savings_report`: the Savings tab's ranked opportunities for a model (kind, amount as a range or "up to" with its basis and price versions, coverage, session ids, fixed action text; names and reasons redacted and capped; at most 20 rows, Simulated cheaper-model rows only with `includeSimulated`), and `review_costs` starts from it.
- The savings report in the chat: `get_savings_report` shows its ranked changes as a view (a range or "up to" per week, coverage, the Simulated section, Not analysed). A row opens in place with its action text and sessions; a session opens its cost or its replay in place, with Back. It sends nothing to the chat.

### Fixed
- A saving smaller than 0.1 AI Credits (or $0.01) a week now reads "under 0.1 AI Credits per week" ("under $0.01 per week") instead of 0.0–0.0, which looked like no saving. The same goes for the amount over the window and per session; a range that starts at 0.0 but reaches 0.1 or more is unchanged.
- Copilot Chat sessions whose stored agent name was a helper's (`panel/editAgent`, `summarizeConversationHistory`) are now listed and counted. They are ordinary Chat-panel chats (the store takes the name from one request) and were left out of every view; sessions are now selected by surface (Chat panel), still leaving out the Copilot CLI, the Coding Agent and subagents.
- An Agent Host session that VS Code titled with the opening of its first prompt (some are, in the catalog and in the session's `customTitle`) now shows as untitled everywhere, so session lists, statements, exports and MCP answers such as `get_statement` no longer carry prompt text. A title you set yourself is kept.
- The standalone app reads a VS Code install only when its folder has a `User` folder inside. A leftover `~/.config/Code` holding only an "Azure Accounts" folder is no longer picked over a real install, and no longer shows an empty session list.
- Replaying a local Copilot Chat session on another model now follows the main agent's requests only. The todo-list agent's and the conversation summary's requests have prompts of their own; they used to be replayed as part of the main agent's cache, which made the self-check unavailable (a helper on another vendor's model) or fail next to them. They are now left out and listed in the replay's coverage with their AI Credits (`coverage.helperRequests` in `replay_session` and `compare_models_for_session`); their cost stays in the measured figures.
- The standalone app's Overview passes the axe accessibility check: the AI Credits by day columns' names match their visible labels, and the session links in Most expensive sessions are 24px targets.
- A billing statement now covers every turn of its period: it read only the 50 latest sessions per source that started within a day of the period, so a busy month or a session started before the month left turns off the statement without saying so. It now reads up to 500 sessions per source, and when a source has more it says how many sessions were not read (in the Billing tab, `get_statement` and the CSV and Markdown exports), never a silently smaller statement.
- pi sessions' system prompt now matches what pi sent when the `pi-system-prompt-logger` extension is installed (exact text and size; pi's own sections as the breakdown, the extensions' additions as their own part), and says so when it is incomplete.
- pi sessions: the turn inspector marks a response or tool result that pi later left out of the model's context ("omitted from later context") or replaced ("replaced in later context"). pi 1.5.2 does this itself when it recovers from a truncated or overflowing response (`context_edit`). Its tokens still count, as pi billed them. The inspector also no longer shows these entries, or a compaction between two rounds, as raw JSON: a compaction shows its summary text.
- Learn's Vendors tab fits its column: one block per model (name, per-turn strip, labelled figures) instead of a six-column table, so model names stay on one line and nothing scrolls sideways. Sorting moves to a **Sort by** selector.

### Changed
- The chat views' **Analyse** (session picker) and **Ask about this session** buttons now read **Added to chat** after a click, with the hint "Press send in the chat to run it.", since the hosts put the message in the chat input rather than sending it.

## [0.14.0] - 2026-11-14

### Added
- **Savings tab.** A ranked list of changes that would cost less: tools loaded but never used, cache lost
  after an idle gap or with no idle gap, a model switched mid-session, repeated failed tool calls. Each row
  shows a range or an "up to" figure per week, its coverage and the fixed action text with Copy (one line,
  at most 600 characters); one list per currency (AI Credits, US dollars), never converted, and no total,
  because the opportunities overlap. Rows carry "estimate", "inferred" or "Not priced" where they apply.
  A Simulated section holds replays on a cheaper model, apart and unranked and off until "Include
  simulated" is ticked, and "Not analysed" lists what could not be checked and why. Pick the last 7, 30
  or 90 days. In the app it follows Billing on the Dashboard; in the extension it follows Dashboard in the
  panel (GitHub Copilot sessions only). The report changes no setting or file. "Open in Analyze" on
  another provider's session switches the selected provider, as the Provider select does. API:
  `GET /api/savings`. See the User Guide's "The savings report".
- **A subagent marker, block and tile line in the panel.** The turns table marks AI Credits that
  include subagent runs, the Explanation tab lists the runs with turn totals, and the session tile says
  "incl. X from N subagent runs". The MCP App turn detail lists the runs too.
- Light and dark colour themes with an Auto/Light/Dark switch in the header; Auto follows the OS setting.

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
- Savings action text now writes numbers with thousands separators ("5,400 tokens").
- New look: monospace interface and numbers (Commit Mono), serif explanations (Source Serif 4), square hairline panels; Barlow is no longer bundled.
- Denser layout: smaller spacing and type, 28px table rows, one toolbar row on the Dashboard, compact session and scenario lists that fill the column, 80px KPI tiles with the cost explanation in a footnote, a trend chart that fills its panel, one-line empty charts and a collapsed Learn sources list. The Dashboard is about 40% shorter.
- The server status and version moved into the header.

### Fixed
- **Opened-turn detail text contrast in VS Code Dark Modern.** The opened-turn detail in the MCP App
  view now sits on a neutral row background, so its text is readable.
- Log records holding the characters U+2028 or U+2029, or a lone carriage return, inside a message are no longer split and dropped: the readers for Claude Code logs, VS Code Copilot debug and event logs, pi sessions, the turn inspector and pi system-prompt sidecars split records at line feeds only, so those sessions' requests, costs and savings figures are complete (found by the savings real-data check; one Claude Code session had lost a third of its requests).
- The MCP server (insights, cost analyses, prices, `estimate_cost`, `get_statement`) now follows `AGENT_COST_ANALYZER_NOW` like the web app; it used the real date before, which only differed when the clock is fixed (tests and demos).
- `compare_models_for_session` and the Replay view no longer label a session that switched models (e.g. Sonnet, then Opus) as measured on its first model alone: the result lists `measuredModels` in order, flags the first-model entry `isMixedSessionModel` instead of `isMeasuredModel`, the view says "measured on A, then B" and makes no own-model check; `replay_session`'s `selfCheck` gains `models`, and the self-check line (in the Replay view and the web app) names every model it ran.
- On a narrow screen the All sessions audit's tables scroll inside their panels instead of making the page wider.

## [0.13.0] - 2026-11-12

### Changed
- **The MCP server speaks the MCP 2026-07-28 protocol too.** The MCP server now also serves clients on
  the MCP 2026-07-28 protocol, alongside today's clients, and a call to a tool it doesn't have is
  answered with a protocol error instead of a tool error. Tool schemas are now advertised as JSON
  Schema 2020-12; the tools, their arguments and results are unchanged.

### Fixed
- **Keyboard focus after a drill-down loads.** In the MCP App views, when a drill-down finished
  loading, its Back button was replaced and focus was restored only after the next paint, so an
  Enter pressed in that moment did nothing. Focus now moves to the new control in the same render.

## [0.12.0] - 2026-11-12
### Added
- **Fullscreen for the cost rollup and cost-over-time views.** In MCP App hosts that offer fullscreen
  (Claude Desktop), the cost rollup (`get_cost_rollup`) and cost-over-time views (`get_repository_cost`,
  `get_project_cost`) show a Fullscreen control. In fullscreen the charts and tables use the wider
  window. VS Code offers only the inline view, so the control does not appear there.
- **MCP App price changes view (`get_price_changes`).** A timeline of when prices changed. Documented changes (from the price book: a solid diamond and rail, % per token type, sources) and observed ones (inferred from billed against priced figures: a dashed hollow diamond and rail, the "inferred" tag, a weekly billed-vs-priced table) stay apart. A rise is written in red and a fall in green (the host's danger and success colours, drawn towards the text colour so they stay readable), each with its sign.
- **"Price changes" in the cost-change view now works.** It opens the price timeline in place for the cost change's period, filtered to the (up to three) models with the largest price effect, with a Back control that restores the cost change without a new call.
- **MCP App billing views (`get_statement`, `estimate_cost`; standalone app only, the extension has none).**
  `get_statement` shows a project's statement per currency with its totals, coverage, turns of unknown
  cost and, for an issued period, how a re-run today differs from the issued copy; `estimate_cost`
  shows the p50 to p90 range tagged "estimate", labelled "Simulated" on another model, or the reason
  when there is too little history. Both are read-only.
- **Tool-call audit and session picker in the chat (MCP Apps).** `get_session_audit` and
  `get_audit_rollup` show a visual view: the failure rate over calls with a known outcome (calls with
  an unknown outcome are counted apart, never as success or failure), failure categories, the tokens
  spent recovering from failures (tokens, not AI Credits), retried commands and calls by tool; the
  date-range version adds failed calls per day (also as a table), top failing commands and the sessions, and names the
  sessions left out because their tool calls are not recorded. `list_sessions` shows a session picker
  whose "Analyse" button sends exactly "Analyse session <id>" to the chat and never a title. If the
  host declines or fails the message, that row shows "Ask in the chat: Analyse session <id>" in place
  of its button. The text answers are unchanged.
- **Replay view in the chat.** `compare_models_for_session` shows each model's simulated total beside the measured one; click a model to replay it turn by turn with a chart (also as a table), the self-check result and the turns not replayed, as `replay_session` shows directly. Every simulated figure says Simulated and an unknown one says Unknown.

### Changed
- **"Ask about this session" falls back to the text to type.** When the host declines or fails the
  message, the session view shows "Ask in the chat: Analyse session <id>" in place of the button,
  instead of saying the host did not accept it.

### Fixed
- **Falls are readable where a light host's success colour is pale.** On a light theme, a fall in
  the cost-change waterfall and its key are now drawn in the host's success colour mixed towards the
  text colour (3:1 or more), and a fall written as text in the replay and price changes views is
  mixed further (4.5:1 or more). Both stay green; dark themes are unchanged. Found in VS Code Light
  Modern (#73c991, 2.0:1 on its background).

## [0.11.0] - 2026-11-11
### Fixed
- **Charts are readable in High Contrast and light themes.** The "AI Credits by day" columns were
  invisible in High Contrast, and several chart colours were too faint on a light background (tokens
  by model, tool-call status, the orange, aqua, yellow and magenta series). Every chart mark now
  reaches 3:1 against its background.
- **Succeeded and failed tool calls are told apart without colour.** Stacked tool-call outcomes and
  tokens by model carry a fill pattern (hatching, dots) as well as a colour, in the charts and their
  legends.
- Copilot Chat sessions from a window with no folder open now appear. Their debug logs are
  under Copilot Chat's `globalStorage`, which was not read, so those sessions showed no tokens or
  AI Credits. They show as "No repository".
- MCP App cost-change view (`explain_cost_change`): the "Not explained" reasons no longer widen
  the view past the chat, so nothing scrolls sideways; a long unbroken word in a reason (a
  setting id) now wraps.

### Added
- Interactive views for the cost-analysis MCP tools in MCP Apps hosts:
  - `get_repository_cost` and `get_project_cost` show cost over time by basis
    (billed, reported, priced and the preferred total) with documented and
    inferred price-change markers; for a project also vendor then model,
    tokens by type, and top sessions that open the session view in place. A
    repository has no session drill-down.
  - `compare_costs` shows a comparison table whose rows open the cost-over-time
    view in place, with a Back control at each level (comparison, cost over
    time, session cost).
  - `explain_cost_change` shows a waterfall of usage, price and mix effects (a
    rise in the host's danger colour, a fall in its success colour, each with
    its sign), a
    per-model table, the documented price changes and a **Not explained** tile
    for turns with no price ("3 turns", "no price for these turns; not counted
    as 0").
  - Every figure names its basis and currency, AI Credits and USD stay apart
    (AI Credits first, also in the cost-over-time currency control),
    partial coverage reads "known for N of M turns", and a change with no
    earlier figure says so instead of "from 0". The tools' text output is
    unchanged.

## [0.10.0] - 2026-11-10
### Added
- Interactive cost views for MCP Apps hosts such as Claude Desktop: the MCP
  tools `get_session_cost`, `get_cost_rollup` and `list_findings` show a
  branded view next to the text result (per-turn chart and turn drill-down,
  spend by day, model and provider with a drill-down into a session,
  filterable findings, **Ask about this session**). Run `npm run build`;
  `scripts/mcp-server.sh` then serves the views (`--app-views-html` names
  another file), and without the build the server runs as before. Unknown
  figures read "Unknown", never 0. The tools keep their names, schemas and
  text, so Claude Code's output is unchanged; one app-only tool,
  `get_turn_series`, feeds the chart. See the User Guide's
  [Interactive views in the chat](docs/UserGuide.md#interactive-views-in-the-chat).
- MCP tools `get_session_cost` and `get_cost_rollup` mark a session as
  `active` when its latest turn started in the last 15 minutes, with
  `lastTurnAt`, and add a sentence saying its figures may still change. A
  running chat's log is not complete yet (the latest turn is undercounted),
  so its figures are no longer presented as final.

### Security
- The MCP server no longer hands local folder paths to the chat model:
  `list_repositories` has no `includePaths` argument any more (an old one is
  ignored), so instructions hidden in a logged session can't make the model
  ask for them. Paths are still in the app (`GET /api/repositories`).
- `list_projects` no longer returns client names and billing codes unless you
  start the MCP server with `--project-billing-details`; `get_statement` still
  carries them. (threat-model.md §5.6)
- The server refuses to start if it is ever set to listen on anything but a
  loopback address (127.0.0.1, ::1 or localhost), since it has no
  authentication (threat-model.md §5.1).
- Tests now show that traversal-shaped ids on the Learn routes are treated as
  unknown and never read a file (threat-model.md §5.7).
- The code-review workflow pins its plugin to a commit instead of running
  whatever that repository's default branch holds (threat-model.md §5.5). The
  pin now goes on the plugin itself, through a one-plugin marketplace the
  workflow writes; the first attempt pinned only Anthropic's marketplace,
  which can't be added from a local copy and still pointed the plugin at
  `main`.

### Fixed
- A turn's explanation now names cache-write tokens as well as new input and
  cache reads, and reads "1 token" / "18 tokens" instead of "token(s)".
- Claude Code sessions that were compacted (`/compact` or automatic) now
  show and cost every turn, not only those after the latest compaction; the
  turn after a compaction is marked as one.
- Claude Code turns are no longer split by lines the CLI writes itself
  (`isMeta`), which could count one response twice, and the CLI's
  `<synthetic>` lines after an interruption are no longer taken as a request
  or as the session's model.
- Dashboard list-box values meet the 24 px minimum target size, and a chart's
  table view can be scrolled from the keyboard (found by the new
  real-browser accessibility check).

### Changed
- Learn on the Claude Code harness uses the 1-hour cache lifetime Claude Code
  requests (its own logs show it), so a short break no longer expires the
  cache there; the TTL scenarios use a break longer than an hour. Copilot is
  unchanged.

### Added
- Replay a session on another model (Phase 14, first part): the MCP tools
  `replay_session` and `compare_models_for_session`, in both the app's and
  the extension's MCP server, say what a real Claude Code or Copilot session
  would have cost on another model, turn by turn, beside what it did cost,
  with coverage, a self-check on the session's own model and the
  assumptions. Every figure is labelled Simulated. `estimate_cost` takes a
  `model` to estimate planned work on it. The same answers are at
  `GET /api/sessions/:id/replay` and `/replay/compare`.
- Replay on and Compare models in Analyze, in the app and the extension:
  pick a model to see Simulated columns beside the measured ones, a summary
  with coverage, the self-check and the assumptions, and the session's
  total on up to 10 models side by side.
- Vendor-aware Learn (Phase 13): scenarios are simulated on a vendor and
  model you pick, with real prices and documented cache rules, a Cache column,
  per-turn notes, an assumptions popover and a sources footer. Learn numbers
  change accordingly.
- Cost by repository and project (Phase 15 step 15.4): Dashboard rows are
  attributed to a repository, project, vendor and channel, with Project,
  Repository, Vendor and Channel list boxes (Unattributed and unknown
  values keep their reasons). mitmproxy capture rules now apply. New MCP
  tools `list_repositories` and `list_projects`, and `list_sessions`
  filters by repository and project; MCP output gives local repositories
  by folder name only unless `includePaths` is set.
- Price book with history (Phase 15 step 15.5): sourced, dated price
  versions per channel and model (`fixtures/price-book/`, starting with
  GitHub Copilot's table from 2026-10-01 and the Anthropic, OpenAI and Google APIs'), the user's own contract or list prices in
  `projects.json` (`channels.priceVersions`), `GET /api/price-book` and the
  read-only `get_price_book` MCP tool. Learn simulation prices now come
  from the price book. A price not in the book is unknown with a reason,
  never zero.
- Cost basis (Phase 15 step 15.6): every Dashboard turn now carries three
  cost figures, each labelled with how it was obtained: billed (Copilot's
  AI Credits), reported (pi's own USD cost) and priced (tokens times the
  price in force on the turn's channel when it ran, naming the price
  version). Totals use billed, else reported, else priced, show how many
  turns each covers, and keep AI Credits and USD apart (converted only at
  1 AI Credit = $0.01). A Cost basis list box and a Cost tile with a
  Preferred / Billed / Reported / Priced switch are on the Dashboard.
  Claude Code's priced figures are labelled API-equivalent; Claude Code and
  pi 1-hour cache writes are priced at the 1-hour rate. `get_session_cost`,
  `get_cost_rollup` and `get_turn` return the cost basis; `get_cost_rollup`
  adds repository and project filters, breakdowns by repository, project,
  vendor and channel, and a reconciliation of Copilot's billed AI Credits
  against the price book per model and month. A turn that can't be priced
  is unknown with a reason, never zero.
- Cost over time, compare and inside a project (Phase 15 step 15.7):
  `GET /api/cost/timeseries` gives cost per day, ISO week or month (UTC)
  for the whole selection or per repository, project, vendor or model,
  with coverage per basis on every bucket, a running total, a vendor and
  model breakdown and the documented price changes in the range;
  `GET /api/cost/compare` compares 2 to 20 repositories or projects (total,
  change against the previous period or last year, per session, per active
  day, per turn, share, cache-hit ratio, output share). Both take a basis,
  "as of use" or "today's" prices, and native currencies or USD at
  1 AI Credit = $0.01. New MCP tools `get_repository_cost`,
  `get_project_cost` (adds breakdowns by repository, token type and the top
  sessions) and `compare_costs`; `review_costs` now groups its findings by
  project. A bucket whose cost is all unknown is a gap, never zero.
- Dashboard tabs Cost over time and Compare (Phase 15 step 15.9, standalone
  app): a view switch beside the Dashboard's list boxes, whose Project,
  Repository and Provider selections the tabs follow. Cost over time has
  date presets, day/week/month buckets, AI Credits or USD (converted at
  1 AI Credit = $0.01, stated) and as-of-use or today's prices; KPI tiles
  with coverage; one series as columns plus a separate running total, two
  to four as labelled lines, five or more as small multiples; unknown cost
  as a visible gap, never zero; and documented price changes as focusable
  markers with the old and new unit prices and the source. Compare shows
  the measures table (priority columns and a Details drawer on narrow
  screens), indexed growth and share of total. Every chart has "View as
  table". Series keep their colour as filters change; High Contrast adds
  dash patterns. Hidden in the VS Code extension until it gets its own cost
  data. A local repository is shown by its folder name in the list boxes.
- A usage-scenario test suite for the standalone app (Playwright, the real
  server over a seeded fixture home at a fixed clock), run by a new
  required `web-e2e` CI job.
- Cost by repository in the VS Code extension (Phase 15 step 15.14): the
  Sessions view can be grouped by repository (a title-bar toggle, kept
  across workspaces), the status bar shows today's AI Credits for the open
  folder's repository with every repository's total in its tooltip, and
  the panel's Dashboard has the Cost over time and Compare tabs. A new
  product flag, `projectsAndBilling`, keeps Project and Billing in this app
  only; the extension's view switch says where they are. Scenario S9 runs
  in the `extension-ui` job.
- MCP across both products (Phase 15 step 15.13): the server's
  instructions now explain the cost workflow (repositories and projects,
  then project cost or a comparison, then why it changed), what billed,
  reported and priced figures are, as-of-use versus today's prices, and the
  one conversion (1 AI Credit = $0.01). The VS Code extension's MCP server
  gains the repository, price-book and cost tools (17 tools, no billing);
  its `list_projects` says projects are edited in this app. New tests run
  every tool over generated folders and remote credentials and check that
  none leaks a credential or a local path, and a usage scenario checks
  that the Dashboard, the HTTP API and MCP give the same total.
- Estimates (Phase 15 step 15.12): the Billing tab's "Next piece of work"
  panel estimates planned work for a project as a range, never one number:
  the median and 90th-percentile cost per active day over the last 4 or 12
  weeks, at today's prices, times the planned active days, with the inputs
  it used. With fewer than 5 active days of known cost it gives the reason
  instead of a range. `GET /api/estimates` (active days or sessions), MCP
  `estimate_cost` and an `estimate_work` prompt.
- Billing statements and a Projects editor (Phase 15 step 15.11): a Billing
  tab on the Dashboard shows one project's statement for a month, in this
  machine's time zone: lines per channel, model and price version, turns
  with unknown cost listed (never counted as zero), subscription use left
  off unless the project includes it, the project's markup, fixed lines
  and own currency at a fixed rate, totals per currency, coverage and
  provenance. "Issue statement" (after a confirmation, and only once the
  month has ended) freezes it as a file that never changes; a later re-run
  that differs (late logs, a price change) shows "Differs from issued" and
  the exact diff. Export as CSV, JSON or Markdown (no message text, session
  titles optional). The Projects editor assigns repositories to projects
  with a select (keyboard only), edits members, rates and capture rules,
  and shows problems such as two projects claiming the same scope inline,
  with Save disabled until they're fixed. `GET /api/statements`,
  `POST /api/statements/:projectId/:period/issue` (JSON only), MCP
  `get_statement` (read-only) and a `prepare_statement` prompt.
- Price changes and why cost changed (Phase 15 step 15.10): a Project tab on
  the Dashboard, inside the selected project: cost by vendor (click one for
  its models, with tokens by type beside them), a waterfall from one month's
  cost to another's split into usage, price and mix effects that add up
  exactly to the change (on the priced basis, as of use, with "View as
  table"), and Copilot's billed minus priced AI Credits per model and month.
  An observed price change (Copilot billing a model more than 5% away from
  the price book, the same way, two weeks in a row) is an inferred
  "price-change" finding and a dashed marker on Cost over time.
  `GET /api/cost/variance`, `GET /api/cost/project` and
  `GET /api/price-book/changes`; MCP tools `explain_cost_change` and
  `get_price_changes`, an `explain_cost_change` prompt, and `list_findings`
  kind `price-change`. A turn that can't be priced is counted as not
  explained, never as zero. Fixed: a selected bar's value was below the
  4.5:1 contrast minimum in Light Modern.
- Web and VS Code themes: eight categorical series colours
  (`--color-series-1` to `-8`, light and dark steps), a diverging pair for
  waterfalls, and dash patterns in High Contrast, ready for the
  cost-by-project charts (Phase 15 step 15.8).
- Session working folders (Phase 15 step 15.1): every Analyze session
  reports the folder it ran in, and its branch and repository where the log
  records them, or why it is unknown (mitmproxy captures record none); each
  turn reports when it started. This is the groundwork for cost by
  repository and project.
- Repository resolution (Phase 15 step 15.2): a session's folder maps to
  its repository from the folder's git files alone (no `git` process, no
  network). Clones, worktrees and subfolders of one remote get one key, and
  credentials in remote URLs never reach it. Not shown in the app yet.
- Projects file (Phase 15 step 15.3): `projects.json` in the app's settings
  folder groups repositories into projects (with optional path and branch
  scopes and aliases). `GET`/`PUT /api/projects` read and validate-then-write
  it, `GET /api/repositories` lists the repositories your sessions ran in,
  and a broken file shows an optional warning.
- VS Code Agent Host sessions (step 10.13): Copilot chats that VS Code 1.143
  and later run through the Agent Host are listed with their turns, tokens and
  AI Credits, beside the classic Copilot Chat sessions.
- VS Code Agent Host turn text, tool calls and system prompt (step 10.14):
  prompt and response text, turn inspector rounds, tool calls with outcomes
  and the system prompt come from the Copilot CLI's event log
  (`<COPILOT_HOME or ~/.copilot>/session-state/<sdkSessionId>/events.jsonl`), read
  locally. Tool calls then count in the tool audit and rollups. A session
  whose log is missing or unreadable shows these as unavailable, with the
  reason, and stays out of the audit counts. The Tools tab stays unavailable,
  since the log records no tool definitions.
- VS Code Agent Host cache-write and reasoning tokens (step 10.15): per turn,
  from the Copilot CLI's per-call usage records in its event log (Copilot CLI
  1.0.95 and later). The records are used only when they add up to the
  turn's token totals in `session.db`; otherwise both figures are unknown,
  with the reason. Uncached input, cache write and cache read still add up
  to `session.db`'s input total.
- `.github/CODEOWNERS`: every change needs the maintainer's review, and
  security-sensitive paths (workflows, dependencies, release scripts, agent
  instructions, redaction and MCP code) are listed explicitly.
- Learn scenarios fact-check (`docs/learn-scenarios-fact-check.md`): every
  scenario claim checked against Anthropic, Claude Code, OpenAI, Google, xAI,
  GitHub and VS Code docs, with verdicts and sources. Each scenario doc ends
  with a Sources list. A new test recomputes every Learn turn's AI Credits
  from its scenario's stated rates.
- Plan for Phase 13, vendor-aware Learn simulation (VS Code first), and
  Phase 14, replaying Analyze sessions on another vendor.
### Fixed
- The setup warning banner fits a 360 px (or 320 px) wide panel: long setting
  ids wrap, and the fix and Dismiss buttons move under the text instead of
  pushing the page sideways.
- VS Code Local harness sessions where debug logging was switched on
  mid-session: the log's turns were matched to the session store's turns by
  position, so earlier turns showed later turns' tokens, AI Credits and tool
  calls. They are now matched on the user's message text; where no unique
  match exists the turn's usage is unknown, never a guess. The session's
  total stays unknown while some turns have no usage.
- VS Code Local harness sessions: the session list and the session detail
  (turns table, `get_session_cost`, `get_cost_rollup`, insights) now report the
  same AI Credits, turn count, model and usage availability, from one shared
  computation (`summarizeSessionUsage`). A `main.jsonl` turn with no
  session-store row (interrupted or still running) was counted by the list but
  dropped by the detail; it is now a turn of the session, with its usage and a
  `textUnavailableReason`, and its inspector opens. A store turn with no usage
  in `main.jsonl` now makes the list's total unknown, as it already made the
  detail's. The `LogProvider` contract checks list-vs-detail agreement for
  every provider.
- Learn scenarios: five AI Credits arithmetic slips (scenarios 10, 12, 13,
  15 and 18) and one wrong cross-scenario total (scenario 14).
- Learn scenarios and docs: the cache prefix order is tools → system →
  messages, so a tool change invalidates the whole cache (the text had it
  reversed). A 5-minute break exceeds Anthropic's default cache lifetime,
  not "every provider's". The provider cache-lifetime table and the
  Copilot billing description (per-token AI credits) are brought up to
  date.
- VS Code Agent Host sessions (step 10.13): a session whose `session.db` is
  missing or unreadable stays listed with unknown usage; only chats that were
  opened but never sent are hidden.
- The cross-session tool-call audit, the insights detectors and the MCP
  rollup tools no longer count Agent Host sessions as having zero tool calls:
  they are left out of the counts and rates, and the audit says how many.
### Changed
- VS Code Agent Host sessions (step 10.13): the Copilot session list holds
  classic and Agent Host sessions together, newest start first. The debug
  logging and retention warnings are optional when `agent-host.db` exists,
  since they only affect Local harness chats ("Only affects chats run with
  the Local harness; Agent Host chats are unaffected.").
- Renamed the repository and npm workspace scope from `copilot-cost-analyzer`
  to `agent-cost-analyzer`, matching the product name. GitHub redirects the
  old URLs. The MCP server now reports its name as `agent-cost-analyzer`.
  The settings directory (and its `mitmproxy-captures/` folder) is now
  `agent-cost-analyzer`; an existing `copilot-cost-analyzer` or
  `gh-cp-chat-analyser` directory is moved there on first start.
- Phase 10.12: in AI Credits Analyzer, the Learn scenarios are listed in a
  Learn view in the side bar, like sessions in the Sessions view, so the
  panel uses its full width in Learn mode too.
- Phase 10.11, after a UX review of the VS Code panel.
  - Nothing is cut off on the right at any width: the layout follows the
    room left for the turns, and the turns table scrolls inside its column.
  - The system prompt inspector's section colours read in light, dark and
    high-contrast themes, and its columns stack in narrow panels.
  - In VS Code: no duplicate session list in Analyze mode (use the side
    bar), no extra brand header or status line, native form controls and
    scrollbars, and a visible selection in High Contrast.
  - Session cards no longer repeat "Learn" or "Analyze"; the header no
    longer says "GitHub Copilot Chat"; the dashboard shows the insights
    before its filters in narrow windows.
### Added
- The MCP servers identify themselves to clients with a display title
  (Agent Cost Analyzer, or AI Credits Analyzer in the extension), the
  author, a link to the GitHub repo and the app icon.
- A UI check (`npm run test:ui`) that runs the extension's webview in
  Chromium with VS Code's themes and fails on cut-off content or
  unreadable text.
- Phase 10.8.
  - **AI Credits Analyzer:** a Copilot-only MCP server that Copilot Chat
    agent mode can use (the same 9 read-only tools as the standalone
    server, Copilot sessions only). Off until you turn on
    `aiCreditsAnalyzer.mcp.enabled`; a workspace you haven't trusted can't
    turn it on. Walkthrough step 5 explains what it shares.
  - **Both products:**
    - "View as table" for every chart;
    - keyboard access to the system-prompt diagram;
    - the column chooser closes on an outside click;
    - Cancel for long loads (insights, tool audit, turn inspector).
- Phase 10.9, AI Credits Analyzer (not yet published).
  - Integration tests in a real VS Code, with performance budgets, run in
    CI; each CI run builds an installable `.vsix`.
  - Smaller, minified extension package (2.6 MB) with only the files it
    needs.
  - The extension's MCP server has its own name, `ai-credits-analyzer`,
    and Copilot-only instructions.
  - Release workflows: `ext-v*` tags publish the extension to the VS Code
    Marketplace and Open VSX; `app-v*` tags make a GitHub Release of the
    standalone app.
- Phase 10.10: documentation for both products.
  - The README is now Agent Cost Analyzer's, with a "Which product should
    I use?" section, and says how the Claude Code provider finds its logs.
  - An AI Credits Analyzer guide (`docs/vscode-extension-guide.md`), its
    Marketplace README and its own changelog.
  - The User Guide covers charts as tables, Cancel, narrow and medium
    windows, keyboard use and reduced motion.
  - The threat model covers the extension; CONTRIBUTING covers building
    and testing it.
### Fixed
- MCP tool results (both products) now also mask Google API keys, Stripe
  secret and restricted keys, and npm, GitLab and Hugging Face tokens, since
  those results go to the chat model.
- The tool audit and MCP tool results (both products) now mask a
  shortest-length OpenAI-style `sk-` key or Slack token that ends in a
  hyphen; before, such a token was shown in full.
- Config warnings no longer show the user's home directory path; the
  settings.json location in the help steps is shortened to `~`.
- The dashboard's Security signals tile listed anomalies and behaviour
  changes in its severity note (for example "0" over "2 medium"); it now
  counts security findings only.
- The dashboard's AI Credits by day chart printed every date label even
  when they ran into each other (two weeks of data read "10-1310-14…"); it
  now skips labels to keep them apart.
- The turn inspector's round picker could jump back to round 0 right after
  you picked another round.

## [0.9.0] - 2026-10-24
### Added
- Phase 10.7.
  - **Both products:**
    - automated accessibility checks (axe) in light, dark and
      high-contrast themes, with every violation fixed;
    - text contrast of at least 4.5:1;
    - full keyboard navigation;
    - narrow and medium layouts with a column chooser;
    - one consistent loading, empty, error and partial-data view with
      Retry;
    - reduced-motion support.
  - **AI Credits Analyzer:**
    - a Get Started walkthrough that opens once on first run;
    - localizable strings;
    - the system prompt opens read-only.
- Phase 10.6, AI Credits Analyzer (not yet published).
  - An Activity Bar sidebar with a Sessions list (grouped by day, AI
    Credits or "unknown" per session) and a Setup view with Fix buttons.
  - A status-bar item showing today's known AI Credits, with coverage in
    its tooltip.
  - Picking a session in the sidebar opens it in the analyzer panel.
  - Refresh also picks up workspaces opened after VS Code started.
- Phase 10.5, AI Credits Analyzer (not yet published).
  - Config warnings have Enable/Change buttons that open the exact VS Code
    setting.
  - The system prompt opens in an editor tab, and copying uses VS Code's
    clipboard.
  - The UI follows your VS Code theme and font.
  - Provider pickers and cross-provider wording are hidden, because the
    extension reads only Copilot Chat logs.
- Phase 10.4, AI Credits Analyzer (not yet published).
  - Copilot Chat log paths are derived from VS Code's own storage location,
    so the extension works on Linux, macOS, Windows, Insiders, portable and
    remote installs.
  - Settings are read through VS Code, workspace overrides included, and
    the extension's own settings persist across restarts.
  - Changing a Copilot logging setting refreshes the open panel's warnings.
  - Webview requests are validated per method.
- Phase 10.3: `packages/vscode-extension`, the skeleton of AI Credits
  Analyzer (`raulkivi.ai-credits-analyzer`, not yet published). It has an
  "AI Credits Analyzer: Open" command, a webview panel with a strict CSP, a
  message bridge to the shared `ApiService`, and a Copilot-only
  composition root. A bundle-boundary test keeps Claude Code, pi,
  mitmproxy and Express code out of the extension bundle.
- Phase 10 plan (`docs/plans/vscode-extension.md`): AI Credits Analyzer,
  a separate Copilot-only VS Code extension that shares code with the
  standalone app (Agent Cost Analyzer). Covers the code analysis, decisions
  D1-D10, test-first steps 10.0-10.9, UX and accessibility standards, UI
  mock-ups (`docs/plans/mockups/vscode-extension/`), and CI and Marketplace
  / Open VSX deployment.
- MCP tools v2 (Phase 9.12): `get_session_cost` (token and AI Credits
  totals with coverage, cache hit ratio, spend per model, the most
  expensive turns, cost events, context overhead), `get_cost_rollup`
  (spend across every provider by provider, model and day, plus the top
  sessions), `list_findings` (security, anomaly and behaviour-change
  findings) and `get_turn` (one turn, redacted and bounded). New
  `review_costs` and `security_review` prompts. The server now sends
  workflow instructions, declares an output schema for every tool and
  returns errors that name the next step. `list_sessions` gains a title/id
  `query` and a `total`; `list_tool_calls` gains `kind` and `offset` (also
  on `GET /api/sessions/:id/tool-calls`). Plan: [mcp-tools-v2.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/mcp-tools-v2.md).

### Changed
- The standalone app bundles its Barlow fonts instead of loading them from
  Google Fonts, so it makes no network requests at all.
- Accent text, primary buttons and muted text are slightly darker, to
  reach 4.5:1 contrast.
- The standalone app's header now shows its product name, "Agent Cost
  Analyzer", from `GET /api/product`.
- The config check reads settings through a `SettingsSource` port. The
  standalone app still reads the user `settings.json`, and its output is
  unchanged.
- Root `engines.node` raised to `>=22.18`. The extension's build scripts
  are `.mts` files that Node runs directly.
- Phase 10.1/10.2 groundwork for the AI Credits Analyzer extension. The HTTP
  routes are now a thin layer over a transport-neutral `ApiService`, and
  the web client reaches its backend through an `ApiTransport` (HTTP, or
  `postMessage` inside a VS Code webview). The HTTP API is unchanged, with
  one exception: `GET /api/sessions/:id/system-prompt` with the mitmproxy or
  Claude Code provider active now always answers 404, instead of returning
  a VS Code session's prompt.
- New `GET /api/product` returns the product profile ("Agent Cost
  Analyzer").

### Fixed
- Analyze mode finds VS Code's Copilot Chat logs on macOS and Windows, not
  only Linux (#22).

### Security
- Upgraded `zod` to 4.6.7 (GHSA-mrhx-c7xc-m3w5: memory exhaustion when
  validating oversized constrained collections). The domain package and the
  planned extension bundle depend on it.
- Forced `undici` to 8.12.3 with a root `overrides` entry (GHSA-xjj6-f33q-929c,
  GHSA-4qv8-2p9j-2685, GHSA-f72v-6w45-q472: denial of service and
  Subresource Integrity bypass). It is pulled in by `jsdom` and by
  `@earendil-works/pi-coding-agent`, which pins 8.10.2.
- Removed the captured turn examples from `Design/examples/`; the 0.8.0 entry said they were removed, but they were still in the repository. Replaced the captured Copilot system prompt (`Design/SystemPrompt.txt`) with a synthetic fixture, `packages/web/fixtures/system-prompt-sample.txt`, used by the parser tests and the design-sync preview.

## [0.8.0] - 2026-10-12
### Added
- Insights dashboard (Phase 9.11): a new **Dashboard** view in Analyze mode
  that works like QlikView across every log provider at once. Click any
  value in a list box or any bar, and every list box, KPI and chart
  narrows to what's associated with it. Values are coloured
  selected/possible/alternative/excluded, with current selections, Back
  and Clear all. KPIs report coverage instead of treating unknown AI
  Credits as 0. A "What happened" summary and a **Signals to review**
  table flag risky commands (pipe-to-shell, decode-and-exec, `rm -rf`,
  force push, `sudo`, credential files, persistence, system-path writes,
  data upload, raw sockets, package installs, denied actions), statistical
  anomalies and first-time behaviour, each with when, why and redacted
  evidence. New endpoint: `GET /api/insights`. Plan:
  [insights-dashboard.md](https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/insights-dashboard.md).
- Community health files: `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`, issue forms and a
  pull request template.

### Fixed
- pi sessions no longer undercount tokens: usage from top-level `usage`
  entries (e.g. cache warming), tool results, compactions and branch
  summaries now counts toward the turn it occurs in, and reasoning tokens
  are read from pi's `Usage.reasoning`. Tool-call arguments and thinking text
  are read from pi's published field names (`arguments`, `thinking`). The
  system prompt and tool inventory now come from the system messages pi
  stores in the session file, with the `pi-system-prompt-logger` sidecar as
  the fallback for older files.
- Web test files now type-check: `npm run typecheck` (new, every workspace,
  test files included) runs in CI. `packages/web` gains `tsconfig.app.json`, an
  app-only check without Node types, so browser code can't pick up `node:*`
  imports while tests still can.
- `SECURITY.md` linked private vulnerability reporting at the old
  `gh-cp-chat-analyser` repository name.

### Security
- Removed captured turn examples and local filesystem paths from `Design/`.
- The API server now rejects (403) any request whose `Host` header isn't a
  loopback name (`localhost`, `127.0.0.1`, `[::1]`) on port 3001 or the Vite
  dev port 5173, closing a DNS-rebinding path by which a malicious web page
  could read session transcripts and HAR bodies. The Vite dev server now uses
  a fixed port (`strictPort`) so the allow-list matches.
- `npm audit fix`: `proxy-addr` 2.0.8 (critical `GHSA-jqcg-44mw-7w3h`, via
  Express, production), `@modelcontextprotocol/sdk` 1.32.1 (high
  `GHSA-6qxp-vccf-f47h`, production; the audit MCP server uses no OAuth) and
  `source-map-js` 1.2.2 (high `GHSA-68fv-2mgg-jv7q`, dev-only via Vite).
  Still open: `brace-expansion` 5.0.9 (high) pinned by the `npm-shrinkwrap.json`
  inside `@earendil-works/pi-coding-agent` 0.87.1, a dev-only types dependency
  of `pi-system-prompt-logger`; only Pi 1.x ships 5.0.12, a major bump that is
  tracked separately.
- Captured headers whose names look like credentials (`*api-key`, `*secret`, `*-token`, `*-auth*`, `*security-token`) are stripped in addition to the fixed list. Rate-limit headers such as `x-ratelimit-limit-tokens` are kept.
- `pi-system-prompt-logger` now builds against `@earendil-works/pi-coding-agent`
  0.87.1, the renamed Pi package, instead of the abandoned
  `@mariozechner/pi-coding-agent` 0.73.1. Closes the last 5 Dependabot alerts
  (`GHSA-jfgx-wxx8-mp94`, `GHSA-r95r-rj6r-c39x`, `GHSA-7v5m-pr3q-6453`, fixed
  upstream in Pi 0.78.1, and two `extract-zip` symlink advisories; the new
  package no longer depends on `extract-zip`). Dev-only: the extension imports
  Pi's types, and the extension API it uses is unchanged.

### Changed
- Web UI now runs on React 19; runtime dependencies upgraded to zod 4
  and gpt-tokenizer 4. No behaviour change.
- Renamed the project from `gh-cp-chat-analyser` to `copilot-cost-analyzer`
  (repo, package name, workspace scope, settings directory) for
  discoverability — the old slug wasn't something anyone would search for.
  Existing local settings under the old per-user config directory are
  migrated automatically on first run after upgrading.

## [0.7.0] - 2026-09-09
### Security
- Bumped `qs` (6.15.3 → 6.16.0), `js-yaml` (4.3.1 → 4.3.2), and
  `vitest`/`@vitest/mocker` (4.1.10 → 4.1.11) to patched versions, closing
  4 of 6 Dependabot alerts (`GHSA-x5fp-wj9c-mxmx`, `GHSA-4mjr-xmp4-gh2g`,
  `GHSA-2883-xcg3-v3hh`, `GHSA-82fw-gwwq-j7x9`) — all resolved within
  existing semver ranges, so only `package-lock.json` changed. The
  remaining two (`extract-zip`, `@mariozechner/pi-coding-agent`, both
  dev-only via `packages/pi-system-prompt-logger`) have no patched
  upstream version yet; tracked for a future bump.

## [0.6.0] - 2026-09-09
### Added
- New Analyze-mode log provider, `claude-code`, reading the
  [Claude Code CLI](https://claude.com/claude-code)'s own native JSONL
  session logs directly (`~/.claude/projects/`) — selectable alongside
  `vscode`/`mitmproxy`/`pi-agent` via the existing provider select, with no
  API or frontend changes required. Unlike `pi-agent`, a session file
  (possibly containing edited/resent branches) always lists as exactly one
  session, following the file's own authoritative active branch. Every
  field shape this provider depends on was confirmed against real captures
  on this machine before being coded against, so per-turn token usage
  (including cache read/write and reasoning tokens) is populated for real,
  not marked unavailable pending verification; `Session.systemPrompt`
  stays unset (Claude Code never writes its base system prompt to disk)
  and `Session.toolInventory` stays unset (scoped out of v1).

## [0.5.0] - 2026-09-04
### Added
- Vendored `pi-system-prompt-logger`, a Pi coding-agent extension that
  captures the fully assembled system prompt (plus selected tools, skills,
  and context files) to a JSONL sidecar log once per session, as a new
  workspace package (`packages/pi-system-prompt-logger`) — buildable and
  testable via the root toolchain (`npm run build`/`test`/`bundle
  --workspace=packages/pi-system-prompt-logger`).
- The `pi-agent` log provider now optionally reads that sidecar log:
  when installed and a session's file has a matching captured record, the
  system prompt inspector shows the real captured prompt for pi sessions
  (rendered the same way as a VS Code session's); the "Open system prompt
  inspector" button now always renders for pi-agent sessions, and shows a
  plain-text (no link) message pointing at `npm run configure` when there's
  no match yet. `Session.toolInventory` stays unpopulated.
- `npm run configure`/`unconfigure` now interactively offer to build,
  install, and remove `pi-system-prompt-logger` into
  `~/.pi/agent/extensions/` — independent of and non-fatal to the existing
  shell-alias setup.
- New Analyze-mode log provider, `pi-agent`, reading the
  [pi coding agent](https://pi.dev)'s native JSONL session format directly
  (`~/.pi/agent/sessions/`) — selectable alongside `vscode`/`mitmproxy` via
  the existing provider select, with no API or frontend changes required.
  Since a pi session is a branchable tree (fork/rewind), a session file with
  unmerged branches now lists one session per branch tip, titled
  `<name> (branch i of N)`, the same "one file, many sessions" pattern
  already used for mitmproxy's idle-gap splitting. `tool`/`vision`/`reasoning`
  token breakdowns and `costAiCredits` are marked unavailable for pi sessions
  pending confirmation against a real captured session (no fabricated
  numbers, per the app's usual policy).
- mitmproxy provider: a single `.har` capture is now split into multiple
  Analyze-mode sessions when a gap of more than 30 minutes separates two
  captured exchanges, so one long-running capture spanning several
  coding-agent runs no longer shows up as one mixed-together session.
  Split sessions are titled `<filename> (session i of N)`.
- Zoomable icicle diagram for the system-prompt inspector: flexbox bars
  (one row per visible depth level, each bar sized proportionally to its
  section's character count) with click-to-zoom into subparts and a
  breadcrumb trail back out, available alongside the existing Pretty/Raw
  toggle. Each bar shows a bold section name and, in smaller text below,
  its character count and share of the current zoomed-in view as a
  percentage; a name too long for its bar is clipped with an ellipsis.
  Built with plain CSS so it fills all available width and its text
  always renders at true size, with no JavaScript-driven layout
  measurement.

### Fixed
- Switched to American English spelling ("Analyzer", "canceled", "unlabeled")
  throughout app UI text and documentation.
- Corrected several Learn-mode arithmetic errors found in a fact-check of the
  scenario docs: wrong per-turn token totals in Scenarios 10-13, 15-17
  (`docs/scenarios/`), a wrong AI Credits figure in Scenario 13, and a
  missing-diagram mislabel for Scenarios 8, 12, 15, 17 in the scenario index.
  Two of the AI Credits errors were baked into the served fixtures
  (`image-attachment-invalidation.json` turn 2, `cache-ttl-1-hour-breakpoint.json`
  turn 3), so Learn mode now shows the corrected values for those turns.
- The system-prompt breakdown panel's empty state always told the user to
  "enable agentDebugLog.fileLogging.enabled and reload VS Code," even for
  `pi-agent`/`mitmproxy` sessions, which never have a system-prompt artifact
  to capture (by design) and don't have that VS Code setting at all. The
  panel now shows a provider-neutral message ("This provider does not
  capture a system-prompt artifact...") for any non-`vscode` session.

## [0.4.0] - 2026-08-10
### Added
- Phase 9: extensible `LogProvider` registry with `MitmproxyLogProvider`
  (redacted HAR captures, Anthropic/OpenAI vendor-decoder registry) alongside
  `VscodeLogProvider`; `GET /api/log-providers` and
  `PUT /api/log-providers/active` to select the active source.
- Phase 9.5: per-turn `TurnInspector` request/response drill-down.
- System prompt inspector and AI-advice export panel.
- Rounds-count column in the turns table.
- GitHub Actions CI and package metadata.

### Changed
- Turn Inspector layout redesigned per `Design/README.md`.

## [0.3.0] - 2026-08-09
### Added
- Illustrated `UserGuide.md` covering Learn and Analyze modes.
- AI Credits cost reporting: session-list totals and cumulative per-row
  totals in the turns table.

### Fixed
- Path-traversal and unhandled-crash security gaps (Analyze mode).
- Four user-visible Analyze-mode correctness bugs.
- Four lower-severity correctness bugs.

### Changed
- Renamed "cost" to "AI Credits" across docs, fixtures, and UI.
- Duplication/simplification cleanup pass.

## [0.2.0] - 2026-08-08
### Added
- Phase 8: "Industry" design system applied to `packages/web`.
- MIT license.

## [0.1.0] - 2026-08-08
### Added
- Phases 0-7: npm workspace scaffolding, domain schema package, Learn mode
  (bundled scenarios), Analyze mode reading real VS Code sessions from
  SQLite, `main.jsonl` extractor registry with real usage data, startup
  configuration check, system-prompt breakdown / tool inventory / turn
  detail, shared D3 charts.
