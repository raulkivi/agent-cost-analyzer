# Agent Cost Analyzer: setup and data sources

**Last changed:** 2026-11-19 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

How to install and run the standalone Agent Cost Analyzer app, where it
finds each provider's logs, which Copilot Chat settings to turn on, and a
short tour of the app. The screen-by-screen walkthrough is the
[User Guide](UserGuide.md). Using VS Code with Copilot only? See the
[extension guide](vscode-extension-guide.md) instead.

## Setup

### Setup via an AI coding agent

Paste this into a coding harness (Claude Code, Copilot, Cursor, etc.) to
have it install and run the app for you. It uses the npm package.

```
Set up and run the Agent Cost Analyzer:
1. Confirm Node.js 22.18 or newer is installed (the server uses node:sqlite).
2. Run `npx agent-cost-analyzer --no-open` and read the URL from its first
   line (http://127.0.0.1:5199, or the next free port). Open that URL.
3. Check `GET /api/config/status` on that origin and report any config
   warnings.
4. If Analyze mode needs full per-turn token/cache numbers for Local
   harness chats, add to VS Code's user settings.json and reload the window:
   "github.copilot.chat.agentDebugLog.fileLogging.enabled": true,
   "github.copilot.chat.agentDebugLog.fileLogging.maxRetainedSessionLogs": 200,
   "github.copilot.chat.otel.dbSpanExporter.enabled": true (optional, adds
   cache-write/reasoning tokens)
```

### Manual setup

**Prerequisites**

- Node.js 22+ (the server uses the built-in, still-experimental
  `node:sqlite` module).
- Linux, macOS or Windows. To analyze Copilot Chat sessions you also need
  VS Code (Stable or Insiders) with the GitHub Copilot Chat extension; for
  the other providers you need only their own logs or captures (see below).
  The app only reads local files — for VS Code, the local session-store
  SQLite database and per-session debug logs — so it works fully offline. The macOS and Windows paths are
  not yet verified against a real install (see
  [architecture-reference.md](architecture-reference.md)).

**Run it with npx**

```sh
npx agent-cost-analyzer
```

It starts the app on http://127.0.0.1:5199 and opens your default browser.
The server binds to your own machine only. Running it again while it is up
opens the running instance; if another program holds 5199, it takes the next
free port (up to ten) and prints which. `--port <n>` uses that port only
(`0` for any free port), `--no-open` skips the browser, and Ctrl+C stops it.
`npx agent-cost-analyzer@latest` runs the newest release; `--version` shows
which one runs. The package has no dependencies and no install scripts, and
the app makes no network call of its own. It writes only its settings
folder: `~/.config/agent-cost-analyzer` on Linux, `~/Library/Application
Support/agent-cost-analyzer` on macOS, `%APPDATA%\agent-cost-analyzer` on
Windows.

Its `settings.json` holds the selected log provider, the retained-logs
threshold from the Config area and, once you set a monthly AI Credits
allowance in the header, a `monthlyAllowance` object (`aiCredits`, `resetDay`,
`warnAtPercent`; see [Monthly allowance](UserGuide.md#monthly-allowance)).
The app saves it atomically and keeps the keys it does not own. A missing or
unreadable file reads as defaults, so deleting it resets the allowance.

The MCP server runs from the same package. `npx agent-cost-analyzer mcp
install` registers it with Claude Code, Claude Desktop, Cursor, VS Code,
Codex CLI or Gemini CLI: it prints the commands it will run and the files it
will change, asks before applying, and backs up each JSON file it edits.
`mcp status` shows where it is registered, `mcp uninstall` removes it and
`mcp config --client <id>` prints the text to register it by hand; the
server itself is `npx -y --prefer-offline agent-cost-analyzer mcp` (see the
[User Guide](UserGuide.md#connecting-an-ai-chat-mcp)).
`install` and `uninstall` are the only commands that write outside the
settings folder. In a terminal, the app prints `MCP: npx agent-cost-analyzer
mcp install` as a second line, after its start line; with `--no-open` or
when stdout is not a terminal (as in the setup prompt above), it prints
only the start line, so the first line is always the URL.

### From source (contributors)

The clone path runs the Vite dev server and the API with reload. It is also
where the `cpchat` alias and the pi logger are installed. It needs the whole
dev tree.

```sh
git clone https://github.com/raulkivi/agent-cost-analyzer.git
cd agent-cost-analyzer
npm install
npm run dev        # starts the API server (127.0.0.1:3001) and the web app (127.0.0.1:5173)
```

Open http://127.0.0.1:5173 in a browser. Or run `npm start` instead of
`npm run dev` — it does the same thing and also opens the web app in your
default browser once it's ready.

To launch it from anywhere with one word, run `npm run configure` once —
it adds a `cpchat` alias to your shell profile (`~/.zshrc`/`~/.bashrc`,
autodetected; re-running it is safe and just updates the same entry). Set
`CPCHAT_ALIAS=foo npm run configure` to pick a different alias name. After
`source`-ing your profile (or opening a new terminal), `cpchat` starts the
app and opens the browser; Ctrl+C in that terminal stops both the server
and the web app. `npm run configure` also asks whether to install
[pi-system-prompt-logger](../packages/pi-system-prompt-logger/README.md), an
optional extension that captures the pi coding agent's assembled system
prompt for Analyze mode — answer `y` to build and drop it into
`~/.pi/agent/extensions/` automatically. Run `npm run unconfigure` to
remove both the alias and, if installed, that extension.
Learn mode works immediately —
its scenarios are bundled fixtures. Analyze mode lists any real Copilot
Chat sessions it finds in your local VS Code session store.

Other commands (from the repo root):

```sh
npm test           # runs vitest for every workspace
npm run lint        # eslint across the repo
npm run typecheck    # tsc --noEmit for every workspace, test files included
npm run build        # type-checks/builds every workspace
```

## How each provider finds your logs

Analyze mode reads local files directly — nothing is uploaded, and no
provider needs manual configuration just to be *found* (Copilot Chat's
provider does need a setting turned on to get full per-turn numbers, see
below). Every path below is computed from your OS home directory at
runtime, never hardcoded:

- **VS Code (local Copilot Chat)** — several files, since VS Code splits
  its state:
  - **Session list** comes from `session-store.db`, a SQLite database
    under VS Code's `globalStorage`:
    `~/.config/Code - Insiders/User/globalStorage/github.copilot-chat/session-store.db`
    on Linux, `~/Library/Application Support/Code - Insiders/...` on macOS,
    `%APPDATA%\Code - Insiders\...` on Windows (falls back to the Stable
    `Code` folder in each case if Insiders isn't installed).
  - **Per-turn token/cache detail** comes from `main.jsonl`, written
    per-workspace rather than globally. Since a session's workspace isn't
    known ahead of time, the app scans every folder under
    `<user-data-dir>/User/workspaceStorage/*/GitHub.copilot-chat/debug-logs/`
    (and `<user-data-dir>/User/globalStorage/github.copilot-chat/debug-logs/`,
    where chats in a window with no folder open are logged)
    and uses whichever one contains `<session-id>/main.jsonl`. This log is
    off by default — see
    [Enabling GitHub Copilot Chat debug logging](#enabling-github-copilot-chat-debug-logging)
    below.
  - **Optional cache-write/reasoning tokens** come from `agent-traces.db`,
    next to `session-store.db` in the same `globalStorage` folder — also
    off by default, see
    [Enabling richer cache-write/reasoning numbers](#enabling-richer-cache-writereasoning-numbers-optional)
    below.
  - **Agent Host sessions** (VS Code 1.143 and later, where the Copilot
    harness is the default) come from `globalStorage/agent-host.db` and
    `agentSessionData/<session>/session.db` in the same user-data folder.
    `session.db` gives each turn's uncached input, cache read, output and AI
    Credits. Prompt and response text, the turn inspector, tool calls and the
    system prompt come from the Copilot CLI's event log,
    `<COPILOT_HOME or ~/.copilot>/session-state/<sdkSessionId>/events.jsonl`,
    read locally when a session is opened. Cache-write and reasoning tokens
    come from the log's per-call usage records (Copilot CLI 1.0.95 and later),
    not from `agent-traces.db`. They're used only when the records add up to
    the turn's token totals in `session.db`; otherwise they're unknown, with
    the reason. Tool and vision tokens stay unknown. The Tools tab stays
    unavailable, since the log records no tool definitions. These sessions
    need none of the settings below.
  - macOS and Windows paths are implemented but not yet verified against a
    real VS Code install. CI runs the packaged npm app on both OSes against a
    fixture home: it starts, reads pi and Claude Code sessions and writes
    only its own settings folder (`npm-package` job). Multi-profile VS Code setups are not supported on any OS
    (see [architecture-reference.md](architecture-reference.md)).

- **mitmproxy (optional)** — for agents that write no usable local logs; reads `.har` capture files you export yourself after
  recording LLM-provider traffic with mitmproxy (see
  [mitmproxy setup](mitmproxy-setup.md)). There's no OS-level
  discovery here — you manually drop the exported `.har` file into this
  app's own settings directory, under a `mitmproxy-captures` subfolder:
  `~/.config/agent-cost-analyzer/mitmproxy-captures/` on Linux (respects
  `$XDG_CONFIG_HOME`), `~/Library/Application Support/agent-cost-analyzer/...`
  on macOS, `%APPDATA%/agent-cost-analyzer/...` on Windows. Each `.har` is
  split into one or more sessions by idle gaps in the captured traffic.

- **[pi coding agent](https://pi.dev)** — reads pi's own session JSONL
  files directly; no export step needed. pi auto-saves every session
  (unless run with `pi --no-session`) to one fixed location,
  `~/.pi/agent/sessions/`, in a `--<project-path-with-slashes-as-dashes>--`
  subfolder per project. Because pi sessions are a branchable tree
  (fork/rewind create siblings), a single file with multiple leaf branches
  becomes multiple sessions in the app. pi's session files hold its own system prompt and
  tool list, but the prompt leaves out text other pi extensions add when a
  request is sent. Installing
  [`pi-system-prompt-logger`](../packages/pi-system-prompt-logger/README.md)
  (`npm run configure` offers to do this for you) records the exact prompt
  from outside pi's own session format; the app then shows that exact text
  and size, with pi's sections as the breakdown and the extensions' text as
  one part. Sessions recorded before pi saved its prompt need the logger
  (see
  [architecture-reference.md §6.2.5](architecture-reference.md#625-pi-agent-provider-flow)).

- **[Claude Code](https://claude.com/claude-code) CLI** — reads Claude
  Code's own session JSONL files directly; no export step and no setting
  needed. Claude Code writes every session to `~/.claude/projects/`, one
  subfolder per project (named from the project's path with slashes
  replaced by dashes) and one `<session-id>.jsonl` file per session. Each
  file becomes one session in the app, following the file's own pointer to
  its active branch. Per-turn usage, including cache read/write and
  reasoning tokens, comes from the file; the system prompt and tool
  inventory tabs stay empty for Claude Code sessions. Subagent transcripts
  (`<session-id>/subagents/`) are read and counted in the turn that started
  each run (tokens and priced cost; no AI Credits). Runs started from an
  abandoned branch aren't counted (see
  [architecture-reference.md §6.2.6](architecture-reference.md#626-claude-code-cli-provider-flow)).

## Enabling GitHub Copilot Chat debug logging

Analyze mode's real per-turn token/cache numbers (uncached input, cache
read, output, and AI Credits) come from Copilot Chat's own debug log
(`main.jsonl`). By default VS Code only writes a minimal log with no usage
data, so this setting has to be turned on explicitly:

1. Open your VS Code user `settings.json` (Command Palette → **Preferences:
   Open User Settings (JSON)**), normally at
   `~/.config/Code/User/settings.json` (Stable) or
   `~/.config/Code - Insiders/User/settings.json` (Insiders) on Linux,
   `~/Library/Application Support/Code/User/settings.json` (Stable) or
   `~/Library/Application Support/Code - Insiders/User/settings.json`
   (Insiders) on macOS, and `%APPDATA%\Code\User\settings.json` or
   `%APPDATA%\Code - Insiders\User\settings.json` on Windows.
2. Add:
   ```json
   "github.copilot.chat.agentDebugLog.fileLogging.enabled": true,
   "github.copilot.chat.agentDebugLog.fileLogging.maxRetainedSessionLogs": 200
   ```
   The retention setting is optional but recommended — VS Code's own
   default (50) can prune logs for sessions you'd still want to analyze
   later.
3. Reload the VS Code window (Command Palette → **Developer: Reload
   Window**) for the setting to take effect.

Only *future* sessions started after this reload will have full token/cache
detail — logging is not retroactive. The app checks this automatically on
startup: if the setting is missing, off, or the retention is too low, a
warning banner explains exactly what to fix and where (see
`GET /api/config/status`). When `agent-host.db` exists, these two warnings
are optional instead, since they only affect chats run with the Local
harness. Sessions recorded before enabling it still show up in Analyze
mode, just without per-token figures.

## Enabling richer cache-write/reasoning numbers (optional)

Two more per-turn figures — cache-write and reasoning tokens — aren't
exposed by `main.jsonl` at all, no matter how the setting above is
configured. For chats run through the Local harness they come from a second,
separate optional local source, `agent-traces.db`, that Copilot Chat can also
write. This is purely additive: the app works fully without it, just showing
those two figures as unavailable. Agent Host sessions don't need it; their
figures come from the Copilot CLI's event log.

1. Open your VS Code user `settings.json` (same file as above).
2. Add:
   ```json
   "github.copilot.chat.otel.dbSpanExporter.enabled": true
   ```
3. Reload the VS Code window (Command Palette → **Developer: Reload
   Window**) for the setting to take effect.

Same non-retroactive caveat as above — only future sessions started after
the reload will have cache-write/reasoning data. The app checks this
setting too on startup (`GET /api/config/status`), surfaced as a
lower-priority, dismissible suggestion rather than a required warning,
since Analyze mode's other numbers work fine without it.

## Using the app

The app has two modes that share the same layout — a turns table, an
explanation/detail panel, and a timeline scrubber to step through a
session turn by turn:

- **Learn mode** — pick one of the 18 bundled scenarios (cache basics, a
  subagent's own session, context compaction, a model switch mid-session,
  an MCP tool change mid-session, `/clear`, `/rewind`, session forking,
  cache TTL expiry, an instructions-file edit, a silent `.instructions.md`
  pull-in, inline vs. subagent-isolated exploration, a 1-hour cache
  breakpoint, cascading model-switch-then-TTL-lapse triggers, an image
  attachment invalidating the cache, toggling extended thinking, nested
  forking, and a subagent on a cheaper model) to see a guided, turn-by-turn
  walkthrough of how caching and token accounting work, with a
  plain-language explanation for each turn. Each scenario is simulated on a
  vendor and model you pick (real prices, documented cache rules), with a
  Cache column and an assumptions popover; see the
  [User Guide](UserGuide.md#choosing-a-vendor-and-model).

  ![Learn mode with a scenario selected: turns table, AI Credits sparkline, timeline scrubber, and the explanation panel](images/learn-scenario.png)

- **Cost by repository and project** — the Analyze-mode Dashboard attributes
  every session to a repository, vendor and channel, and groups repositories
  into projects you define in `projects.json`. Cost over time, Compare and
  the Project tab show where it went and why it changed (usage, price or
  model mix); Billing issues a frozen monthly statement per project and
  estimates the next piece of work as a range. See the
  [User Guide](UserGuide.md#cost-by-repository-and-project), and
  [architecture-reference.md §6.4](architecture-reference.md#64-cost-by-repository-and-project-phase-15)
  for how the figures are worked out.

- **Replay a session on another model** — in Analyze mode, **Replay on**
  runs a Claude Code or Copilot session's own requests and token counts
  through another model's caching rules and prices, and shows what it
  would have cost about, labelled **Simulated**, beside what it did cost.
  A self-check on the session's own model, the coverage and the
  assumptions come with it, and **Compare models** ranks up to 10 models.
  Nothing is stored. See the
  [User Guide](UserGuide.md#replaying-a-session-on-another-model) and
  the [plan](plans/analyze-session-replay.md).

- **Analyze mode** — pick one of your own real sessions (VS Code Copilot
  Chat, a Claude Code session or a pi coding agent session, or optionally a mitmproxy capture — see the **Source**
  dropdown in the [User Guide](UserGuide.md#choosing-a-log-provider)) to
  see the same breakdown for what actually happened, plus (for VS Code
  Copilot Chat sessions, once debug logging is enabled, above) a
  system-prompt breakdown, the full tool inventory
  cross-referenced against which tools were actually invoked, and per-turn
  tool-call/file detail — behind a tabbed right-column panel that's
  Analyze-mode-only:

  ![Analyze mode's tabbed right panel: Explanation, System prompt, and Tools](images/analyze-tabs.png)

  From the System prompt tab, click **Open system prompt inspector** to
  drill into the full captured prompt: a structure tree of every section,
  its raw text (plain or pretty-printed) with the selected section
  highlighted, and a plain-language description of what that section is
  for and whether it's independently sourced.

  ![The System prompt inspector: structure tree, raw text with the selected section highlighted, and its description](images/guide-system-prompt-inspector.png)

- **AI-advice export** (Learn or Analyze) — tick the checkbox on any
  session card to select it for advice, then use the **Export advice**
  bar to copy a metadata-only bundle — token usage, cache efficiency,
  tool usage, prompt composition, AI Credits, never chat message text —
  formatted to paste into an LLM chat for advice on your agentic-coding
  workflow.

  ![The advice-export dialog with a preview of the copyable metadata bundle](images/guide-advice-export-dialog.png)

