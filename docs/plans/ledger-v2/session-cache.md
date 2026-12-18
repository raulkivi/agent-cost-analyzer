# Ledger v2: session cache

**Last changed:** 2026-12-18 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Design for phase 6 step 2 of [architecture-plan.md](architecture-plan.md): cache parsed sessions.
It covers task 6.2a (a pure module for the local model, spec in §9) and task 6.2b (the wiring, Opus).
It was measured on branch `feat/session-cache` at commit `714dfcc2`, after the router split.

## 1. Findings

### 1.1 How it was measured

- Throwaway scripts outside the repository ran the server code through `tsx` on Node v24.15.0, on the 24-core development PC.
- The fixtures came from `perf-fixture-lib.mts` (seed 1), written as `perf-baseline-lib.mts` does, with only the Claude Code provider switched on.
- Provider methods, the pricer and the detectors were wrapped with timers, and `node:fs` calls and `JSON.parse` were counted.
- The call tables are one instrumented run after one warm-up run; the stage table is best of three.
- A CPU profile (`node --cpu-prof`) covered the list-flavor normalization.
- Memory is heap retained after `global.gc()`, with everything else released.
- The counting wrappers add overhead: the profile's list took 723.6 ms against 562.3 ms in the unwrapped baseline below.
- The development PC is about 3 times faster than the CI runner: `npm run perf:baseline` on it gave the figures below.

| Call (2000 x 20) | This PC, best ms | CI, best ms (2026-12-09) | Ratio |
| --- | ---: | ---: | ---: |
| session-list | 562.3 | 1448.0 | 2.6 |
| session-detail | 4.7 | 15.1 | 3.2 |
| dashboard-insights | 2422.5 | 7645.7 | 3.2 |
| dashboard-cost-series | 2549.4 | 7749.1 | 3.0 |

### 1.2 Session list

Stages of `listSessions` at 2000 x 20 (2000 files, 59.2 MB, 160,000 lines).
Reads run concurrently, so the shares are approximate.

| Stage | 2000 x 20 ms | Share | 200 x 20 ms | Share |
| --- | ---: | ---: | ---: | ---: |
| List files (`readdir`, `statSync` per file) | 2.7 | 0% | 0.3 | 1% |
| Read lines (stream and split), no parse | 114.3 | 16% | 14.9 | 25% |
| `JSON.parse` (read and parse 278.4, minus read only) | 164.1 | 23% | 4.5 | 8% |
| Normalize (`buildSession`, list flavor) | 350.9 | 48% | 39.0 | 67% |
| Remainder (scheduling, garbage collection, sort, strip) | 92.1 | 13% | 0 | 0% |
| `listSessions` total | 723.6 | 100% | 58.5 | 100% |

- Timed one by one, `JSON.parse` took 123.8 ms of the 2000-file read.
- Reading each file whole with `readFileSync` and splitting it took 18.8 ms, against 114.3 ms through the stream.
- The CPU profile of the list-flavor normalization puts most self time in tool-call extraction, shell command parsing, secret redaction and the usage sentences, which the list then drops (`turns: []`).

### 1.3 Session detail

`api.getSession` for the newest session at 2000 x 20, which is last of 2000 in path order.

| Part | ms | Share |
| --- | ---: | ---: |
| List file paths (`readdir`, `statSync` per file) | 2.3 | 41% |
| Resolve the id (`statSync` and SHA-256 per file until it matches) | 2.5 | 45% |
| Read and parse one file | 0.5 | 9% |
| Normalize (detail flavor) | 0.2 | 4% |
| Remainder, mostly pricing (`withPricedCosts`) | 0.1 | 2% |
| Total | 5.6 | 100% |

### 1.4 Dashboard calls

Both dashboard calls build the same insights dataset: `listSessions`, then `readSession` one by one for the newest sessions up to the limit, then rows, pricing and detectors.
The cost series then builds a cube and a series from it.

| Part | Insights 2000 ms | % | Cost series 2000 ms | % | Insights 200 ms | % | Cost series 200 ms | % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `checkAvailability` | 3.0 | 0 | 2.9 | 0 | 0.4 | 0 | 0.4 | 0 |
| `listSessions` | 722.9 | 24 | 675.2 | 23 | 58.2 | 20 | 58.5 | 19 |
| `readSession` x N, whole | 2064.6 | 70 | 2041.7 | 69 | 163.9 | 56 | 171.2 | 55 |
| of which listing all files again | 1052.3 | 35 | 1045.9 | 36 | 47.7 | 16 | 47.3 | 15 |
| of which id resolution | 578.6 | 20 | 576.4 | 20 | 20.9 | 7 | 20.9 | 7 |
| of which read and `JSON.parse` | 325.3 | 11 | 315.6 | 11 | 53.0 | 18 | 60.3 | 20 |
| of which normalize (detail flavor) | 108.3 | 4 | 103.9 | 4 | 42.4 | 15 | 42.7 | 14 |
| Pricing (`figuresFor`) | 56.6 | 2 | 53.8 | 2 | 28.9 | 10 | 23.7 | 8 |
| Detectors | 76.4 | 3 | 75.3 | 3 | 17.8 | 6 | 17.7 | 6 |
| Rest (rows, cube, series) | 43.3 | 1 | 90.3 | 3 | 20.8 | 7 | 37.1 | 12 |
| Total | 2967.1 | 100 | 2939.6 | 100 | 290.2 | 100 | 308.8 | 100 |

- N is 500 at 2000 x 20 and 200 at 200 x 20 (the limit is 500 per provider).
- One insights call at 2000 x 20 made 1,584,262 `statSync` calls, 3,012 `readdirSync` calls, 2,500 file opens and 200,000 `JSON.parse` calls.
- Each `readSession` lists and stats every file, then hashes files until one matches: the cost grows with the square of the session count.
- The anomaly detector is the largest detector (54 ms of 76 ms).

### 1.5 Reads per page load

One standalone page load on the dashboard, as the web app issues it:

1. On mount, the shell's sessions list and the Overview's insights (last 30 days, limit 200) run concurrently.
2. Opening Cost over time runs two cost series concurrently (90 days by week, and the previous period by day), with the server's default limit of 50.

| Size | Load | Step | ms | File opens | Opens per file | `statSync` | `JSON.parse` |
| --- | --- | --- | ---: | ---: | --- | ---: | ---: |
| 2000 x 20 | 1 | 1 | 2245 | 4200 | 1800 files x2, 200 files x3 | 649,327 | 336,376 |
| 2000 x 20 | 1 | 2 | 1576 | 4100 | 1950 files x2, 50 files x4 | 332,176 | 328,000 |
| 2000 x 20 | 2 | 1 | 2003 | 4200 | same as load 1 | 647,317 | 336,000 |
| 2000 x 20 | 2 | 2 | 1540 | 4100 | same as load 1 | 332,176 | 328,000 |
| 200 x 20 | 1 | 1 | 439 | 600 | 200 files x3 | 62,527 | 48,376 |
| 200 x 20 | 1 | 2 | 234 | 500 | 150 files x2, 50 files x4 | 33,376 | 40,000 |
| 200 x 20 | 2 | 1 | 310 | 600 | same as load 1 | 62,317 | 48,000 |
| 200 x 20 | 2 | 2 | 248 | 500 | same as load 1 | 33,376 | 40,000 |

- In one page load each file is opened 4 to 7 times and each line is parsed about 4.1 times.
- Two consecutive loads open each file 8 to 14 times and parse each line about 8.3 times.
- Nothing is reused between calls or between loads.

### 1.6 Memory

| Data | Files | On disk | Raw parsed entries | Built detail `Session` | Summary `Session` (`turns: []`) |
| --- | ---: | ---: | --- | --- | --- |
| Fixture 2000 x 20 | 2000 | 59.2 MB | 82.1 MB, 1.39 x file bytes | 75.5 MB, 1.28 x, 37.8 kB each | 2.5 MB, 1.2 kB each |
| A sample of 200 real Claude Code session files | 200 | not published | 1.42 x file bytes | 0.19 x | below measurement noise |

- Real session files are far larger than the fixture's: megabytes each at the median, tens of megabytes at the top.
- Only counts, sizes, timings and ratios were taken from those logs, and only ratios are published here.
- On that sample the list-flavor normalization took about twice as long as read and parse, and the detail flavor about three to four times (three runs).
- On real logs normalization costs about three times the read and parse; the fixture has no subagents and no large tool outputs.

### 1.7 What this decides

- The largest cost at 2000 sessions is finding a session by id, not parsing: 55% of each dashboard call.
- Read and `JSON.parse` are 11% of a dashboard call inside `readSession`, and about 40% of the list.
- Normalization is about half the list on the fixture and three quarters on real logs.
- Pricing, detectors and aggregation are 6 to 8% at 2000 sessions and depend on the price book, the projects file, the pricing mode and the filters.
- Caching built sessions costs 0.19 x the file bytes on real logs, against 1.42 x for raw parsed entries.
- So the cache holds built sessions (a summary tier and a detail tier) per file at the provider, with an id index; it does not hold raw parses or priced aggregates.

## 2. What is cached and where

### 2.1 The layer

| Option | Verdict | Why |
| --- | --- | --- |
| A decorator over `LogProvider` | Rejected | It sees session ids only. It cannot stat the files behind an id (VS Code ids are UUIDs), and the 55% id-resolution cost is inside `readSession`. |
| A narrower `SessionFileSource` interface and one generic file-backed provider | Rejected for now | Clean, but it moves every provider's code, a large diff for a change that must not alter any output. |
| A cache port injected into each file-backed provider, as `ClaudeCodeRunTranscriptCache` is today | Chosen | Two small seams per provider (the per-file build and the id lookup). Routers and services do not change. The composition roots choose the implementation. |

- `SessionCache` is the port (an interface in `data-sources/log-providers/session-cache/`), and providers depend only on it.
- `NoSessionCache` passes every call through to the loader; it is the constructor default, so existing provider tests keep their behavior, and it is what "cache off" uses.
- `FileSessionCache` is the implementation: an injected `stat` and clock over the pure modules of task 6.2a.
- The provider factories in `composition/providers/` build one per provider instance, so the standalone root, the extension root and the stdio MCP root all get it.
- The MCP tools read the same providers, so they get the cache without change.

### 2.2 Tiers

| Tier | Key | Value | Filled by | Read by | Bound |
| --- | --- | --- | --- | --- | --- |
| Summary (S) | File path | `readonly Session[]` from that file, list flavor (`turns: []`, no `toolInventory`) | `listSessions` | `listSessions`, the id index | Entries (§4) |
| Detail (D) | File path | `readonly Session[]` from that file, detail flavor, as `readSession` returns it before pricing | `readSession`; also `listSessions` where the provider's list build equals its detail build before stripping (pi, mitmproxy, Claude Code sessions with no subagent runs) | `readSession` | Entries and estimated heap (§4) |
| Cost (C, §13) | File path, sharing D's slot and budget | `readonly Session[]` in cost shape (`costSessionOf`): no tool calls, text, subagent audit, system prompt or inventory | `listSessions` (Claude Code, pi), `readCostSession` | `readCostSession`; a D value of the same stamps serves it too | D's entries and estimated heap |
| Id index | Session id | File path | Each full listing | `readSession` | One map per provider, rebuilt per listing |

- `readSession(id)` looks the id up in the index, stats that one file and its dependencies, and reads D.
- An id missing from the index triggers one listing (S hits, no parse for unchanged files), then one more lookup; still missing returns null.
- After the read, the provider checks that the found session's id equals the requested one, and returns null otherwise, as today.

### 2.3 Per provider

| Provider | Key (one per file) | Sessions per file | Declared dependencies (stamped) | Salt |
| --- | --- | --- | --- | --- |
| Claude Code | `<project>/<session>.jsonl` | 1 | The `<session>/subagents/` folder and every file in it | `cc2` |
| pi | The session file | 1 per leaf branch | The system prompt sidecar log, when configured | `pi1` |
| mitmproxy | The `.har` file | 1 per idle-gap segment | None | `mitm1:<idleGapThresholdMs>:<decoder ids>` |
| VS Code, classic store | The session's resolved `main.jsonl` path | 1 | The session folder's subagent files; for the detail tier also `agent-traces.db` and its `-wal` when configured | `vsc1:<SHA-256 of the session's store rows>` |
| VS Code, Agent Host | Not cached in 6.2b | | | |

- VS Code's SQLite queries still run on each call: one query reads every row, and the rows are part of the salt.
- A Claude Code build that ran the D7 sibling scan (`runIdsHeldByOtherSessions`) read files outside its declared dependencies, so its value is returned but not kept.

### 2.4 Not cached

| What | Why |
| --- | --- |
| Priced figures, insight rows, cost cubes, findings | They depend on the price book version and the user price file, the projects file, the pricing mode, "today" and the filters. A later candidate, keyed by those (§7). |
| Raw parsed entries | 1.42 x the file bytes on real logs, seven times the built session. |
| Turn detail, request traces, cache-break traces, system prompt text | On-demand single-session reads outside the targets. They keep reading the file. |
| Availability checks and directory listings | They decide what exists, so they always run. |
| A value read while its file was not settled (§3) | It may be incomplete; it is returned and parsed again next time. |
| Anything per active provider | Each provider instance has its own tiers; switching the active provider reuses them. |
| VS Code Agent Host sessions | A different store, not in the fixture, not measured. |

## 3. Key and freshness

A cached value is used only when all three hold:

1. Its path is in the current listing.
2. The version string built from the current stamps of the file and its declared dependencies equals the stored one.
3. Its file and dependencies were settled when it was read.

- A stamp is `size`, `mtimeMs` and `ctimeMs` from one `fs.stat` call.
- The version is the salt, then the main file's stamp, then each dependency's stamp in sorted path order, with `absent` for a missing dependency (`versionOf`, §9).
- Settled means the newest of `mtimeMs` and `ctimeMs` is at least 3 s older than the clock when the stamp was taken (`isSettled`, §9).
- The stamp is taken before the read, as `ClaudeCodeRunTranscriptCache` does.

| Concern | Rule | Test that proves it |
| --- | --- | --- |
| A log is appended to (every provider's normal write) | Size and mtime change, so the version changes | 6.2b per-provider "edit a log" test, case 1 |
| Same-size rewrite in the same mtime tick | Any write, rename or `utimes` also changes ctime; a value read within 3 s of a change is not kept | 6.2b case 2 (rewrite, mtime restored with `utimes`); 6.2a FS30 to FS35 |
| File replaced by rename, or copied with its mtime (`cp -p`, `rsync -t`) | The new file has a new ctime | 6.2b case 3 |
| File deleted | It leaves the listing; the sweep drops its S and D entries; its id returns null | 6.2b case 4 |
| File written while it is read | The stamp precedes the read, so a change during the read gives a new version next time; a recently changed file is not kept | 6.2b case 6; 6.2a LS28 |
| mtime granularity: FAT and exFAT 2 s, HFS+ 1 s, some network drives 1 s | The 3 s settle window is longer than the coarsest tick, so a change after the read always changes size, mtime or ctime | 6.2a FS30 to FS35 |
| Windows and WSL | Node reports NTFS times at 100 ns and ctime as the NTFS change time; WSL passes NTFS times through. No special case | Not verified on Windows in this design; the 6.2b tests run wherever CI runs |
| Network drives (NFS, SMB) | The client may cache attributes (NFS: up to 60 s by default), so a stat can lag a remote write | Not testable in CI; documented as the one bounded staleness |
| Clock changes | The settle rule compares file times with the server clock. Backward: fewer values kept, which is slower and correct. Forward, or a writer's clock behind: a value may be kept early, and staleness then also needs a rewrite that keeps size, mtime and ctime | 6.2a FS33 (a future mtime is not settled) |
| Sessions made of several files | Declared dependencies are in the version (§2.3) | 6.2b case 5 per provider |
| Ids that embed the mtime (Claude Code, pi, mitmproxy hash `path:mtimeMs`) | Ids come from the value built from that file; `readSession` checks the found id | 6.2b case 4 (an id from before an edit returns null) |
| Price book, user price file, projects file, pricing mode, clock | Not in any cached value: services apply them after the provider | 6.2b: edit the projects file and the user price file with a warm cache; the dashboard changes |
| VS Code retention threshold | It decides which `main.jsonl` files exist, which is the deletion case | 6.2b case 4 |
| Parser or app version | The cache is in memory and dies with the process; an extension update restarts the extension host. The salt carries a format number per provider | None needed |
| Provider options | The mitmproxy idle gap and decoders are in the salt. A change of the VS Code debug-logs folders changes the resolved path, so the key | 6.2b: mitmproxy with two idle gaps |
| Provider id | One cache per provider instance; nothing is shared across providers | None needed |

**Staleness.**
On a local disk the cache never serves a value whose file or declared dependency changed size, mtime or ctime since its read, and it never keeps a value read within 3 s of a change.
Staleness is possible in three cases only:

1. On a network drive, bounded by the mount's attribute cache timeout. Uncached reads open the file, which NFS revalidates, so this is the one case where the cache is staler than today.
2. With a clock skew of more than 3 s between writer and server, together with a same-size rewrite that keeps mtime and ctime. A normal write cannot keep ctime on POSIX file systems.
3. When a build reads a file it did not declare. The Claude Code D7 sibling scan is the only known case, and it is not kept.

## 4. Eviction and memory

- Each tier is an LRU bounded by entries and by weight (§9, `LruSessionStore`).
- The D budget is a memory budget. The weight of a D entry is the heap its built sessions hold, estimated from their shape (`estimateRetainedBytes`, `retained-size.ts`); §12 says why it is no longer the source bytes.
- The estimate counts an object or array header, one 8-byte slot per property or element, and a string as a 16-byte header plus 2 bytes per UTF-16 unit. V8 stores Latin-1 strings at 1 byte per unit, so strings are an upper bound. An object reached twice counts once; a string counts at every reference.
- It is deterministic (the same shape always weighs the same) and costs one walk over the value: 0.11 s for all 408 detail sessions of the largest real Claude Code folder measured, whose estimate came within 2% of the heap measured after `global.gc()` (1.02 x).
- A summary weighs 1, so S counts entries.

| Tier | Standalone | Extension | Heap at the bound |
| --- | --- | --- | --- |
| S | 50,000 entries, weight 1 each | 50,000 entries | Under 60 MB (1.2 kB per summary on the fixture) |
| D | 2,000 entries and 512 MiB of estimated heap | 500 entries and 128 MiB | About 512 MiB and 128 MiB per cached provider |

- 2,000 D entries is one full dashboard: 500 sessions per provider, four providers.
- The whole 2000 x 20 fixture fits: 75.5 MB of detail sessions.
- Today's dashboard call already holds up to 500 detail sessions per provider at once (the insights loop collects them before building rows), so the steady state of D is close to a peak that exists today.
- At the bound the least recently used entry goes; a value heavier than the whole budget is returned and not kept.
- A list scans every file, which is LRU's worst case, so S is sized to hold every listed file (50,000 against the generator's maximum of 20,000), and a warm list does not touch D.
- After each full listing a sweep deletes S and D entries whose path was not listed.
- No disk persistence. Logs hold prompts and tool output; a disk cache would copy them into the settings folder, add a second copy to protect and clean up, and need versioning across releases. Constraint 7 would allow writing the app's own folder, but §1 gives no reason: repeat calls are covered in memory, and §7 lists better cold-start candidates.

## 5. Concurrency

- Concurrent requests for the same file and version share one load (in-flight de-duplication, `LruSessionStore.load`). The web app's mount runs the sessions list and insights concurrently, and Cost over time runs two series concurrently.
- A load for a newer version supersedes an older one in flight; the older result still answers its own callers but is not stored.
- A failed load is not cached: every waiter gets the rejection, and the next call loads again (as `ClaudeCodeRunTranscriptCache`).
- Loaders must reject on I/O failure. A provider that degrades a failed read to an "unavailable" session (VS Code's `summarizeSessionWithCost`) degrades after the cache, so a transient error is not kept.
- No cancellation reaches providers today: the web app stops waiting, and the server finishes the work. One waiter never cancels a shared load; it completes and fills the cache.
- The dashboard's `readSession` loop stays sequential.
- Node runs the store on one thread, and every store change is synchronous, so no locks are needed.

## 6. Extension host

| | Standalone server | VS Code extension | Stdio MCP server |
| --- | --- | --- | --- |
| Composition root | `create-standalone-api-service.ts` | `create-extension-api-service.ts` via `composeCopilotProviders` | `mcp/standalone-mcp-server.ts` via `composeLogProviders` |
| Providers cached | Claude Code, pi, mitmproxy, VS Code classic | VS Code classic only | The same as standalone |
| Cache lifetime | The server process | The extension host, one per window; dropped on reload or deactivation | The MCP process |
| D budget | 2,000 entries, 512 MiB | 500 entries, 128 MiB: the extension host is shared with other extensions | As standalone |

- The three processes never share a cache; each parses a file once.
- No file watchers exist today: a search for `createFileSystemWatcher`, `fs.watch`, `watchFile` and `chokidar` finds none.
- The sidebar lists sessions when it becomes visible and on the Refresh command; with S warm that list costs a listing and stats.
- No watchers are added. The stat on each call is the freshness rule and costs about 1 µs per file. A watcher would add a second invalidation path that can miss events (inotify limits, network drives, recursive watch support) and holds handles open. A watcher could later prefill, never invalidate.
- Refresh can change the debug-logs folders; new folders give new paths, and the sweep drops entries of folders no longer listed.

## 7. Expected effect

Estimated from §1 by replacing cached parts with their stat costs; CI estimates are 3 times this PC.
Cold is the first call after start; warm is a repeat call with no file changed.

| Call (2000 x 20) | Today, this PC | Today, CI | After 6.2b, cold, CI (est.) | After 6.2b, warm, CI (est.) | Target, CI | Cold | Warm |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| session-list | 562 | 1448 | about 1,500 | about 50 | 1,000 | missed | met |
| session-detail | 4.7 | 15.1 | about 20 | about 2 | 100 | met | met |
| dashboard-insights | 2423 | 7646 | about 4,000; about 2,700 with D filled from the list | about 600 | 2,000 | missed | met |
| dashboard-cost-series | 2549 | 7749 | about 4,000; about 2,700 with D filled from the list | about 700 | 2,000 | missed | met |

- Warm dashboard, this PC: listing and stats about 12 ms, 500 D hits about 2 ms, then pricing 57, detectors 76 and the rest 43: about 190 ms.
- Cold dashboard, this PC: the list 724 ms, plus 500 re-reads (325 ms) and re-normalizations (108 ms), plus 176 ms: about 1.3 s. The id index alone removes 1.6 s of today's 3.0 s.
- Within one page load, every call after the first is warm: load 1 parses each file once (twice for the 200 newest unless D is filled from the list), and load 2 parses nothing.

The cache alone cannot meet the cold targets.
Candidates, not decisions:

1. **A list build without what the list drops.** Tool-call extraction, shell parsing, redaction and explanation sentences dominate normalization (§1.2), which is 48% of the list on the fixture and more on real logs. The summary fields must stay identical.
2. **Fill D from the list build** where list and detail builds match, which saves the first dashboard call's 500 re-reads.
3. **Parse in worker threads.** The list's files are independent; GitHub's standard Linux runner has 4 cores.
4. **Read small files whole.** Whole-file reads split lines 6 times faster than the stream (18.8 against 114.3 ms), but §11.1 of `architecture-reference.md` says logs are streamed, never fully buffered (decision 4 in §10).
5. **Prefill at standalone start** in the background (decision 5 in §10).
6. **Incremental aggregation.** Cache per-session insight rows keyed by the session's version, the price book hash, the projects file version and the pricing mode; a warm dashboard would then cost about the detectors and the series.

## 8. Test plan for 6.2b

Each test is written first and fails first.

**Unit (`FileSessionCache`, injected `stat`, clock and loaders):**

- A hit; a miss on a change of size, of mtime and of ctime.
- A dependency added, removed and changed.
- A main file gone: null, and its entries dropped.
- Not settled: returned, not kept, loaded again next call.
- A failure: not kept.
- Two concurrent reads: one loader call.
- The sweep after a listing.

**Id index:**

- `readSession` after a listing stats at most the file and its dependencies and hashes no file (counting `stat`): the guard against the quadratic lookup coming back.
- An unknown id triggers one listing and returns null.
- An id from before an edit returns null.

**"Edit a log, expect fresh data", for Claude Code, pi, mitmproxy and VS Code classic.**
Each runs on a temporary folder with the cache on and the files back-dated with `utimes` so they are settled:

1. Warm list and read; append a turn; the list and the read show the new turn count and usage.
2. A same-size rewrite with the mtime restored by `utimes`: fresh.
3. A replacement by rename: fresh.
4. A deletion: gone from the list; the old id returns null.
5. A dependency change: a new Claude Code subagent transcript, a pi sidecar append, a VS Code subagent file. mitmproxy has none and instead checks two idle-gap settings.
6. A file changed less than 3 s ago is loaded on every call (loader count).

**Reuse and equality:**

- Two consecutive lists load each file once; a concurrent list and insights call load each file once.
- The existing provider, contract and API tests pass with the cache on (the composition default) and off, with deep-equal output.
- One run deep-freezes every cached value to prove no caller mutates it.
- A tiny budget still returns correct data.
- With a warm cache, editing the projects file or the user price file changes the dashboard.

**Timing on the large fixture:**

- `perf-baseline-lib.mts` gets a cold series (a new `ApiService` per attempt) and a warm series (a second call on the same service). `CALL_NAMES` gains `session-list-warm`, `session-detail-warm`, `dashboard-insights-warm` and `dashboard-cost-series-warm`; the existing names mean cold. Its header comment ("no separate warm series") changes.
- A vitest timing test on 200 Claude Code sessions, as `vscode-log-provider.performance.test.ts`: the warm list is under a fifth of the cold one, and the loader runs once per file.

**Tightening the regression guard:**

- The rule stays: twice the slowest CI best, rounded up, with a 100 ms floor.
- It applies to cold and warm separately, recorded in `perf-budgets.mts`. §11.4 gives the values and the CI sample they came from.
- The targets apply as §10 decision 1 settles: enforced on warm calls, reported on cold ones (§11.4).

**Diagrams and text in `docs/architecture-reference.md`, in the same change:**

| Where | Kind | Change |
| --- | --- | --- |
| §6.2.1 Provider-neutral ingestion, `diagrams/6-2-1-provider-neutral-ingestion.drawio.svg` | Data flow | Add the session cache between the log files and each provider's build, with labeled arrows ("stat: size, mtime, ctime", "hit: Session[]", "miss: parse and build"). Add the pi and Claude Code sources, which the diagram lacks today. |
| §6.2.2 VS Code provider flow, `diagrams/6-2-2-vs-code-provider-flow.drawio.svg` | Sequence | An `alt` block: the version matches, so the cached session; else parse, build and keep if settled. |
| §6.2.3 mitmproxy provider flow, `diagrams/6-2-3-mitmproxy-provider-flow.drawio.svg` | Sequence | The same `alt` block. |
| A new sequence diagram for the cached read path | Sequence | Listing, the id index, `readSession` with a shared in-flight load and the failure path. draw.io with the Mermaid source comment, as the other §6 diagrams. |
| §4.1 module table | Text | A row for `data-sources/log-providers/session-cache`. |
| §11.1 Performance | Text | The cache, its freshness rule and the cold and warm guards. |

## 9. Spec for task 6.2a (local model)

This section is complete on its own.
In its tables, `\|` stands for a literal `|` (Markdown escaping).

### 9.1 Goal

Write two small pure TypeScript modules for a session cache, with their tests:

- `file-stamp.ts`: turns a file's size and times into a validated stamp, a version string and a "settled" check.
- `lru-session-store.ts`: an in-memory store bounded by entry count and total weight, least recently used first out, that shares one load between concurrent callers.

They do no file access, read no clock and start no timers. The modules import nothing; the tests import only vitest and the module under test.
A later task wires them to the file system.

### 9.2 Files

Create exactly these four files and change nothing else:

| File | Content |
| --- | --- |
| `packages/server/src/data-sources/log-providers/session-cache/file-stamp.ts` | The stamp functions |
| `packages/server/src/data-sources/log-providers/session-cache/file-stamp.test.ts` | Its tests |
| `packages/server/src/data-sources/log-providers/session-cache/lru-session-store.ts` | The store |
| `packages/server/src/data-sources/log-providers/session-cache/lru-session-store.test.ts` | Its tests |

They live under `data-sources/log-providers/` because the log providers will use them, and the services and API routers must not.

### 9.3 Project rules

- Each file starts with exactly these two lines:

  ```ts
  // SPDX-FileCopyrightText: 2026 Raul Kivi
  // SPDX-License-Identifier: MIT
  ```

- TypeScript `strict`. Write the code as if `noUncheckedIndexedAccess` were on: never use an array or map read without checking it for `undefined`. No `any`, no non-null `!` assertions, no `@ts-ignore`.
- ES modules. Relative imports end in `.js`, for example `import { toFileStamp } from "./file-stamp.js";`.
- Double quotes, semicolons, 2-space indentation, trailing commas in multi-line lists.
- US English in comments and messages. Comments explain why, not what.
- Tests use vitest: `import { describe, expect, it } from "vitest";`. No other test library.
- Do not run git commands, `npm install` or `npx`. Do not add dependencies. Do not edit any file outside the four above.
- Run, from `packages/server`, each under a time limit:
  - `timeout 300 ../../node_modules/.bin/vitest run src/data-sources/log-providers/session-cache/`
  - `timeout 300 ../../node_modules/.bin/tsc --noEmit -p tsconfig.json`
- Run, from the repository root: `timeout 300 node_modules/.bin/eslint packages/server/src/data-sources/log-providers/session-cache/`
- All three must pass with no errors.

### 9.4 Validation rules (both modules)

- Every argument is checked before any conversion, arithmetic or change of state.
- No coercion: a string `"10"`, a bigint `10n`, `null` or `undefined` where a number is expected is invalid.
- Numbers are JavaScript `number` (IEEE double). Integers up to `9007199254740991` (`Number.MAX_SAFE_INTEGER`) are exact, which covers file sizes above 2^31 and 2^32. Do not use bitwise operators or `parseInt` on sizes or times: they truncate to 32 bits.
- `-0` is accepted where 0 is, and is returned as `0`.
- Invalid values throw `RangeError` with exactly the message given below, except a non-function `loader` or `weigh` or a non-boolean `keep`, which throw `TypeError`.
- Checks run in the order the parameters are listed; the first failure throws.

### 9.5 `file-stamp.ts`

```ts
export const MAX_FILE_SIZE = 9_007_199_254_740_991;
export const MAX_ABS_TIME_MS = 8_640_000_000_000_000;
export const MAX_SETTLE_WINDOW_MS = 86_400_000;
export const DEFAULT_SETTLE_WINDOW_MS = 3_000;
export const MAX_SALT_LENGTH = 256;
export const MAX_STAMPS = 10_000;

export interface FileStamp {
  readonly size: number;
  readonly mtimeMs: number;
  readonly ctimeMs: number;
}

export function toFileStamp(input: unknown): FileStamp;
export function stampToken(stamp: FileStamp | null): string;
export function versionOf(salt: string, stamps: readonly (FileStamp | null)[]): string;
export function isSettled(stamp: FileStamp, nowMs: number, windowMs: number): boolean;
```

**`toFileStamp(input)`** returns a new object with exactly the keys `size`, `mtimeMs` and `ctimeMs`, and no others, even when `input` has more (a Node `fs.Stats` object has many).

| Check, in order | Valid | Message when invalid |
| --- | --- | --- |
| `input` | A non-null object | `stamp must be an object with size, mtimeMs and ctimeMs` |
| `input.size` | A `number`, `Number.isInteger`, from 0 to `MAX_FILE_SIZE` | `size must be an integer from 0 to 9007199254740991` |
| `input.mtimeMs` | A `number`, `Number.isFinite`, from `-MAX_ABS_TIME_MS` to `MAX_ABS_TIME_MS`; fractions are kept exactly | `mtimeMs must be a finite number from -8640000000000000 to 8640000000000000` |
| `input.ctimeMs` | As `mtimeMs` | `ctimeMs must be a finite number from -8640000000000000 to 8640000000000000` |

**`stampToken(stamp)`** returns `"absent"` for `null`.
Otherwise it validates `stamp` with the same checks as `toFileStamp` and returns `` `${size}:${mtimeMs}:${ctimeMs}` `` using `String(number)`, with `-0` written as `0`.

**`versionOf(salt, stamps)`** returns `salt + "|" + tokens.join("|")`, where the tokens are `stampToken` of each stamp in the given order. It does not sort.

| Check, in order | Valid | Message when invalid |
| --- | --- | --- |
| `salt` | A string of 0 to 256 characters that does not contain `\|` | `salt must be a string of at most 256 characters without \|` |
| `stamps` | An array of 1 to `MAX_STAMPS` items whose first item is not `null` | `stamps must be an array of 1 to 10000 items whose first item is not null` |
| Each stamp | `null` (not first), or valid as in `toFileStamp` | The `toFileStamp` message |

**`isSettled(stamp, nowMs, windowMs)`** returns `nowMs - Math.max(stamp.mtimeMs, stamp.ctimeMs) >= windowMs`.

| Check, in order | Valid | Message when invalid |
| --- | --- | --- |
| `stamp` | Valid as in `toFileStamp` | The `toFileStamp` message |
| `nowMs` | A `number`, finite, from `-MAX_ABS_TIME_MS` to `MAX_ABS_TIME_MS` | `nowMs must be a finite number from -8640000000000000 to 8640000000000000` |
| `windowMs` | A `number`, integer, from 0 to `MAX_SETTLE_WINDOW_MS` | `windowMs must be an integer from 0 to 86400000` |

### 9.6 `lru-session-store.ts`

```ts
export const MAX_ENTRIES_LIMIT = 1_000_000;
export const MAX_WEIGHT_LIMIT = 9_007_199_254_740_991;
export const MAX_KEY_LENGTH = 4_096;
export const MAX_VERSION_LENGTH = 1_048_576;

export interface LruSessionStoreOptions {
  readonly maxEntries: number;
  readonly maxWeight: number;
}

export class LruSessionStore<V> {
  constructor(options: LruSessionStoreOptions);
  get size(): number;
  get totalWeight(): number;
  keys(): string[];
  isLoading(key: string): boolean;
  get(key: string, version: string): V | undefined;
  set(key: string, version: string, value: V, weight: number): boolean;
  delete(key: string): boolean;
  clear(): void;
  load(
    key: string,
    version: string,
    loader: () => Promise<V>,
    weigh: (value: V) => number,
    keep: boolean,
  ): Promise<V>;
}
```

| Parameter | Valid | Message when invalid |
| --- | --- | --- |
| `options` | A non-null object | `options must be an object with maxEntries and maxWeight` |
| `options.maxEntries` | A `number`, integer, from 1 to `MAX_ENTRIES_LIMIT` | `maxEntries must be an integer from 1 to 1000000` |
| `options.maxWeight` | A `number`, integer, from 1 to `MAX_WEIGHT_LIMIT` | `maxWeight must be an integer from 1 to 9007199254740991` |
| `key` (every method) | A string of 1 to `MAX_KEY_LENGTH` characters | `key must be a string of 1 to 4096 characters` |
| `version` (every method) | A string of 1 to `MAX_VERSION_LENGTH` characters | `version must be a string of 1 to 1048576 characters` |
| `weight` (`set`) | A `number`, integer, from 1 to `MAX_WEIGHT_LIMIT` | `weight must be an integer from 1 to 9007199254740991` |
| `loader` (`load`) | A function | `TypeError`: `loader must be a function` |
| `weigh` (`load`) | A function | `TypeError`: `weigh must be a function` |
| `keep` (`load`) | `true` or `false` | `TypeError`: `keep must be a boolean` |

Entries: each entry holds a key, a version string, a value and a weight. At most one entry per key.

Recency: a strict order from least to most recently used.
A JavaScript `Map` keeps insertion order, so deleting a key and setting it again moves it to the end; the first key is the least recent.
Only these count as a use: a `get` that returns a value, a `set` that stores, and a `load` that returns a stored value or stores one.

- **`size`** is the number of entries. **`totalWeight`** is the sum of their weights.
- **`keys()`** returns a new array of the keys, least recent first.
- **`get(key, version)`**:
  - No entry for `key`: returns `undefined`; nothing changes.
  - An entry with the same version: moves it to most recent and returns its value (the same reference that was stored).
  - An entry with another version: deletes it (its weight leaves `totalWeight`) and returns `undefined`.
  - A load in flight is not an entry: `get` never returns its value.
- **`set(key, version, value, weight)`**:
  - Validates all arguments first; when one is invalid it throws, and the store is unchanged.
  - Deletes any entry for `key`.
  - If `weight` is above `maxWeight`, stores nothing and returns `false`.
  - Otherwise stores the entry as most recent, then evicts the least recent entries, one at a time, while `size > maxEntries` or `totalWeight > maxWeight`, and returns `true`. The entry just stored is never evicted.
  - It does not touch a load in flight for `key`.
- **`delete(key)`** removes the entry for `key` and forgets any load in flight for `key` (its result will not be stored). Returns `true` if an entry was removed, otherwise `false`.
- **`clear()`** removes every entry and forgets every load in flight.
- **`isLoading(key)`** is `true` while a load for `key` is registered and not forgotten.
- **`load(key, version, loader, weigh, keep)`** is not an `async` function: it validates its arguments synchronously and throws on invalid ones, before calling anything. Then:
  1. If `get(key, version)` returns a value, it returns `Promise.resolve(value)`. The loader is not called.
  2. If a load for `key` with the same `version` is registered, it returns that load's promise: the identical object, whatever `keep` this caller passed.
  3. Otherwise it calls `loader()`. A synchronous throw from `loader` is treated as a rejected promise; `load` itself does not throw. It registers this load for `key` (replacing any registration for `key` with another version) with this call's `keep`, and returns a promise P made from the loader's promise:
     - When the loader fulfills with `value`: if this load is still the one registered for `key`, it unregisters it and, if its `keep` is `true`, calls `weigh(value)` once and stores the value with `set(key, version, value, weight)`. If `weigh` throws or returns an invalid weight, nothing is stored. Then P fulfills with `value`. Nothing about storing can make P reject.
     - When the loader rejects with error `e`: if this load is still registered for `key`, it unregisters it. Nothing is stored. P rejects with the same `e` object.
     - A load that is no longer registered (replaced, deleted or cleared) stores nothing, but P still settles with its own result.
  4. P settles only after the store has been updated, so a caller that awaits P sees the entry.

### 9.7 Required tests

Each row is one `it(...)`, with the concrete values given.
Use a small helper for controllable promises, with no timers:

```ts
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
```

(This helper's `!` is the one exception to the no-`!` rule, in the test file only.)

Let A be `{ size: 10, mtimeMs: 1765370000123.25, ctimeMs: 1765370000999 }`, with token `"10:1765370000123.25:1765370000999"`.
Let B be `{ size: 20, mtimeMs: 5, ctimeMs: 6 }`, with token `"20:5:6"`.

**`file-stamp.test.ts`:**

| Id | Case | Expected |
| --- | --- | --- |
| FS1 | `toFileStamp({ size: 0, mtimeMs: 0, ctimeMs: 0 })` | `{ size: 0, mtimeMs: 0, ctimeMs: 0 }` |
| FS2 | size `2147483648`, then size `4294967296` | Returned unchanged |
| FS3 | size `9007199254740991` | Returned unchanged |
| FS4 | size `9007199254740992` | `RangeError`, message `size must be an integer from 0 to 9007199254740991` |
| FS5 | size `1e20` | `RangeError` (size message) |
| FS6 | size `-1` | `RangeError` (size message) |
| FS7 | size `1.5` | `RangeError` (size message) |
| FS8 | size `NaN`, `Infinity`, `-Infinity` | `RangeError` each |
| FS9 | size `"10"`, size `10n` | `RangeError` each |
| FS10 | size `-0` | `Object.is(result.size, 0)` is `true` |
| FS11 | mtimeMs `1765370000123.25` | Returned exactly `1765370000123.25` |
| FS12 | mtimeMs `-1`; ctimeMs `8640000000000000`; mtimeMs `-8640000000000000` | Accepted each |
| FS13 | mtimeMs `8640000000000001`; ctimeMs `-8640000000000001` | `RangeError` with the `mtimeMs`, then the `ctimeMs` message |
| FS14 | mtimeMs `1e20`; mtimeMs `-1e20` | `RangeError` each |
| FS15 | mtimeMs `NaN`; mtimeMs `Infinity`; ctimeMs `NaN` | `RangeError` each |
| FS16 | mtimeMs `"1"`; ctimeMs missing | `RangeError` each |
| FS17 | input `null`, `undefined`, `5` | `RangeError`, message `stamp must be an object with size, mtimeMs and ctimeMs` |
| FS18 | input `{ size: 1, mtimeMs: 2, ctimeMs: 3, ino: 4, atimeMs: 5 }` | `Object.keys(result).sort()` is `["ctimeMs", "mtimeMs", "size"]` |
| FS19 | Order: `{ size: -1, mtimeMs: NaN, ctimeMs: NaN }` | Message is the size message |
| FS20 | `stampToken(null)` | `"absent"` |
| FS21 | `stampToken({ size: 0, mtimeMs: 0, ctimeMs: 0 })` | `"0:0:0"` |
| FS22 | `stampToken({ size: 3000000000, mtimeMs: 1765370000123.25, ctimeMs: 1765370000999 })` | `"3000000000:1765370000123.25:1765370000999"` |
| FS23 | `stampToken({ size: 5, mtimeMs: -0, ctimeMs: -1.5 })` | `"5:0:-1.5"` |
| FS24 | `stampToken({ size: 1e20, mtimeMs: 0, ctimeMs: 0 })` | `RangeError` |
| FS25 | `versionOf("cc1", [A, null, B])` | `"cc1\|10:1765370000123.25:1765370000999\|absent\|20:5:6"` |
| FS26 | `versionOf("", [A])` | `"\|10:1765370000123.25:1765370000999"` |
| FS27 | `versionOf("s", [A, B])` and `versionOf("s", [B, A])` | Not equal |
| FS28 | salt `"a\|b"`; salt of 257 `x`; salt `5` | `RangeError` each, salt message |
| FS29 | salt of 256 `x` | Accepted |
| FS30 | stamps `[]`; `[null]`; `"A"` (not an array) | `RangeError` each, stamps message |
| FS31 | `[A, null]`; 10000 copies of A | Accepted each |
| FS32 | 10001 copies of A | `RangeError`, stamps message |
| FS33 | `[A, { size: -1, mtimeMs: 0, ctimeMs: 0 }]` | `RangeError`, size message |
| FS34 | `isSettled({ size: 1, mtimeMs: 997000, ctimeMs: 997000 }, 1000000, 3000)` | `true` |
| FS35 | Same with mtimeMs and ctimeMs `997001` | `false` |
| FS36 | mtimeMs `990000`, ctimeMs `999999`, now `1000000`, window `3000` | `false` (the newer time counts) |
| FS37 | mtimeMs and ctimeMs `1005000`, now `1000000`, window `3000`; then window `0` | `false`, `false` (a future time is never settled) |
| FS38 | mtimeMs and ctimeMs `1000000`, now `1000000`, window `0` | `true` |
| FS39 | mtimeMs and ctimeMs `997000.5`, now `1000000`, window `3000`; then `996999.5` | `false`, then `true` |
| FS40 | windowMs `86400000` | Accepted |
| FS41 | windowMs `86400001`, `-1`, `1.5`, `1e20`, `NaN` | `RangeError` each, message `windowMs must be an integer from 0 to 86400000` |
| FS42 | nowMs `NaN`, `Infinity`, `1e20`, `-1e20` | `RangeError` each, nowMs message |
| FS43 | now `8640000000000000`, mtimeMs and ctimeMs `-8640000000000000`, window `86400000` | `true` |
| FS44 | Order: stamp `{ size: 1.5, mtimeMs: 0, ctimeMs: 0 }`, now `NaN`, window `-1` | Size message |

**`lru-session-store.test.ts`** (values are strings unless said; weights are numbers):

| Id | Case | Expected |
| --- | --- | --- |
| LS1 | `new LruSessionStore({ maxEntries: 1, maxWeight: 1 })`; `{ maxEntries: 1000000, maxWeight: 9007199254740991 }` | Both constructed |
| LS2 | maxEntries `0`, `-1`, `1.5`, `NaN`, `Infinity`, `1000001`, `1e20`, `"10"` | `RangeError` each, maxEntries message |
| LS3 | maxWeight `0`, `1.5`, `NaN`, `9007199254740992`, `1e20` | `RangeError` each, maxWeight message |
| LS4 | options `null`, `undefined` | `RangeError`, options message |
| LS5 | A new store | `size` 0, `totalWeight` 0, `keys()` `[]` |
| LS6 | `set("a", "v1", obj, 3)`, then `get("a", "v1")` | `true`; returns `obj` (`toBe`); `size` 1; `totalWeight` 3 |
| LS7 | After LS6's set, `get("a", "v2")` | `undefined`; `size` 0; `totalWeight` 0 |
| LS8 | `get("missing", "v1")` on a store holding a | `undefined`; `keys()` unchanged |
| LS9 | maxEntries 3: set a, b, c (weight 1); `get("a", ...)`; set d | After the get `keys()` is `["b", "c", "a"]`; after d `["c", "a", "d"]` |
| LS10 | maxEntries 2: set a, b, c with no gets | `keys()` `["b", "c"]` |
| LS11 | set a (v1, weight 2), set b (weight 1), set a (v2, weight 5) | `keys()` `["b", "a"]`; `totalWeight` 6; `get("a", "v2")` returns the new value |
| LS12 | maxWeight 10: set a (4), b (4), c (5) | `keys()` `["b", "c"]`; `totalWeight` 9 |
| LS13 | maxWeight 10: set a (3), b (3), c (10) | `keys()` `["c"]`; `totalWeight` 10 |
| LS14 | maxWeight 10: set a (2), b (2); `set("a", "v2", x, 11)` | Returns `false`; `keys()` `["b"]`; `totalWeight` 2 |
| LS15 | maxWeight 10: `set("a", "v1", x, 10)` | `true`; `keys()` `["a"]` |
| LS16 | Holding a (v1, weight 2): `set("a", "v2", y, w)` with w `0`, `-1`, `2.5`, `NaN`, `1e20`, `9007199254740992` | `RangeError` each, weight message; `get("a", "v1")` still returns the old value |
| LS17 | key `""`; key of 4097 characters; key `5` (cast with `as unknown as string`), in `get`, `set`, `delete` and `load` | `RangeError` each, key message |
| LS18 | key of 4096 characters | Accepted by `set` and `get` |
| LS19 | version `""`; version of 1048577 characters | `RangeError`, version message; 1048576 characters accepted |
| LS20 | `delete("a")` on a held key; `delete("a")` again | `true` then `false`; `totalWeight` drops by a's weight |
| LS21 | `clear()` on a store with 3 entries | `size` 0, `totalWeight` 0, `keys()` `[]` |
| LS22 | maxEntries 1: set a, set b | `keys()` `["b"]` |
| LS23 | `load("a", "v1", loader, weigh, true)` on an empty store, loader resolving `obj`, `weigh` returning 4 | Loader called once; resolves `obj`; `weigh` called once with `obj`; `get("a", "v1")` returns `obj`; `totalWeight` 4 |
| LS24 | a held (v1); b held; `load("a", "v1", loader, ...)` | Loader not called; resolves a's value; `keys()` `["b", "a"]` |
| LS25 | Two `load("a", "v1", ...)` calls before the loader's deferred resolves | Loader called once; the two returned promises are the same object (`toBe`); after resolving, `size` 1 |
| LS26 | Loader rejects with `const e = new Error("boom")` | Promise rejects with `e` (`toBe`); `size` 0; `isLoading("a")` `false`; a second `load` calls the loader again |
| LS27 | Loader throws `e` synchronously | `load` does not throw; its promise rejects with `e` |
| LS28 | set a, b; `load("c", ...)` rejects | `keys()` `["a", "b"]` |
| LS29 | `load("a", "v1", loader, weigh, false)` | Resolves the value; `size` 0; `weigh` not called |
| LS30 | First `load("a", "v1", ..., false)`, then `load("a", "v1", ..., true)` before it resolves | Same promise object; loader called once; nothing stored |
| LS31 | `load("k", "v1")` with deferred d1, then `load("k", "v2")` with d2; resolve d2 with X2, await; then resolve d1 with X1, await | Loader calls: 2; after d2 `get("k", "v2")` is X2; after d1 `keys()` `["k"]` and `get("k", "v2")` still X2; the first promise resolved with X1 |
| LS32 | Same two loads; resolve d1 first and await it; then d2 | After d1 `size` 0 and `isLoading("k")` `true`; after d2 `get("k", "v2")` is X2 |
| LS33 | `load("a", "v1")` pending; `delete("a")`; resolve | `isLoading("a")` `false` right after `delete`; promise resolves with the value; `size` 0 |
| LS34 | `load("a", "v1")` pending; `clear()`; resolve | Promise resolves with the value; `size` 0 |
| LS35 | `weigh` returns `0`, then `2.5`, then `1e20` (three loads of key a) | Each resolves its value; `size` 0 after each |
| LS36 | `weigh` throws | Resolves the value; `size` 0 |
| LS37 | maxWeight 10; `weigh` returns 11 | Resolves the value; `size` 0 |
| LS38 | `load` with loader `5`; with weigh `"x"`; with keep `1` | `TypeError` thrown synchronously each; `isLoading` `false` |
| LS39 | `load` with key `""` | `RangeError` thrown synchronously; the loader is not called |
| LS40 | `load("a", "v1")` pending | `get("a", "v1")` returns `undefined` |
| LS41 | a held at v1 (weight 2); `load("a", "v2", ...)` pending | Right after the call `size` 0 and `totalWeight` 0; the loader was called |
| LS42 | maxEntries 2, a and b held; `load("c", ...)` resolves | `keys()` `["b", "c"]` |
| LS43 | maxEntries 2, a and b held; `load("a", "v1")` hit; set c | `keys()` `["a", "c"]` |
| LS44 | `load("a", "v2")` pending; `set("a", "v1", y, 1)`; resolve the load with X | `get("a", "v2")` returns X; `keys()` `["a"]` |

The test files may add cases, but every row above must be present.

## 10. Owner decisions

1. **Decided by the owner on 2026-12-10: the targets are enforced on repeat calls and only reported for first calls.** Do the phase 6 targets apply to the first call after start, or to repeat calls?
   - Options: (a) warm only, cold reported; (b) cold, which needs §7's candidates beyond the cache; (c) the current targets on warm, plus cold targets reported only.
   - Recommendation: (c). The cache meets every target warm, and no cache meets them cold.
   - Meanwhile the design assumes (c).
   - Decided 2026-12-10 by the owner: (c). The targets (sessions list 1 s, each dashboard call 2 s, session detail 100 ms at 2000 sessions on CI) are enforced on repeat (warm) calls and only reported for first (cold) calls (§11.4).
2. **Memory budget for the detail tier.**
   - Options: standalone 128 MiB, 512 MiB or 1 GiB of source bytes; extension 64 MiB or 128 MiB.
   - Recommendation: 512 MiB and 2,000 entries standalone, 128 MiB and 500 entries in the extension: about 100 MB and 25 MB of heap on real logs.
   - Meanwhile the design assumes the recommendation.
   - 2026-12-18 (owner-approved fix A, §12): the same numbers now bound the estimated heap of the built sessions, not their source bytes.
3. **Decided by the owner on 2026-12-10: the cache stays on by default, and `AGENT_COST_ANALYZER_SESSION_CACHE=off` is the only off switch, with no setting in the UI.** How the cache is turned off. The plan's risk table says "Turn the cache off behind a setting".
   - Options: (a) an environment variable and a composition option, no user interface; (b) a setting in the app's `settings.json` and a VS Code setting; (c) no switch.
   - Recommendation: (a), with (b) only if a user ever needs it.
   - Meanwhile the design assumes (a).
   - Decision: option (a) without a composition option beyond the environment variable. No setting is added to the app or to VS Code.
4. **May log files under a size cap be read whole?** `architecture-reference.md` §11.1 says logs are streamed, never fully buffered. Whole-file reads split lines 6 times faster on the fixture.
   - Options: keep streaming; read whole under a cap such as 8 MiB; raise the stream's chunk size only.
   - Recommendation: decide with cold-start work after 6.2b, measured on real logs.
   - Meanwhile the design keeps streaming.
5. **Prefill at standalone start.** Reading every log in the background at start makes the first page warm, but it reads all prompts into memory without a user action and uses CPU at start.
   - Options: no prefill; standalone only; standalone and extension.
   - Recommendation: none in 6.2b; revisit with decision 1.
   - Meanwhile the design assumes no prefill.
6. **Scope of 6.2b.** The plan row says "wire the cache into the providers".
   - Options: (a) all four providers in one pull request; (b) Claude Code with the id index, the cold and warm series and the guard first, then pi and mitmproxy, then VS Code classic in follow-up pull requests.
   - Recommendation: (b). Claude Code is the provider the fixture measures; VS Code's composite key needs its own review.
   - Meanwhile the design is written for every provider, in that order.

## 11. Task 6.2b, first part: Claude Code

The first pull request of 6.2b (owner decision 6, option b) wires the cache into the Claude Code provider, with the id index, the cold and warm series and the guard.
pi, mitmproxy and VS Code classic follow in later pull requests.
It follows the "meanwhile" assumptions of §10: targets on warm calls (decision 1), the recommended budgets (decision 2), an environment variable and a composition option (decision 3), streaming kept (decision 4), no prefill (decision 5).

### 11.1 What was built

- `session-cache/session-cache.ts`: the `SessionCache` port (`read(tier, file, build)`, `completeListing(paths, idToPath)`, `pathOfId(id)`) and `NoSessionCache`.
- `session-cache/file-session-cache.ts`: `FileSessionCache` over the two pure modules, with an injected `stat` and clock and a test-only option that deep-freezes values.
- `session-cache/session-cache-budgets.ts`: the standalone and extension budgets of §4.
- `platform/session-cache/session-cache-from-env.ts` and `composition/session-cache-factory.ts`: the off switch, `AGENT_COST_ANALYZER_SESSION_CACHE=off`, or `sessionCache: false` in `composeLogProviders`, which wins over the variable.
- `claude-code/session-dependencies.ts`: the declared dependencies, the `subagents/` folder and every entry in it.
- `claude-code/session-id.ts`: `indexClaudeCodeSessionIds`, one pass that hashes every listed file.

### 11.2 Deviations from the design

| Design | Built | Why |
| --- | --- | --- |
| An id missing from the index triggers one full listing (§2.2) | It triggers one scan that stats and hashes each listed file, as the old lookup did, and replaces the index from it | A Claude Code id is the hash of the path and mtime, so no parse is needed. A full listing parses every file on a cold cache, which would make a cold `session-detail` cost a cold list (about 600 ms at 2000 sessions on this PC instead of about 5 ms). |
| `readSession` reads the index, then D (§2.2) | The same; an indexed file whose id has changed also falls back to the scan | The scan is the old resolution, so an id the index holds wrongly still resolves as before. |
| D also filled from `listSessions` for sessions with no subagent runs (§2.2) | Not done | The detail build adds the subagent tool-call audit (CS14), which can mark a turn even without a run (a call whose transcript is missing). Proving list and detail equal per session needs its own change; §7 lists it as candidate 2. |
| Tests back-date files with `utimes` so they are settled (§8) | The tests give the cache a clock one hour ahead, except case 6, which uses the real clock | `utimes` cannot set ctime back, and the settle rule reads the newer of mtime and ctime, so a freshly written file is never settled within 3 s. |
| The perf baseline as before, plus a warm series | The baseline waits 3.1 s after writing each fixture | Otherwise the cache keeps nothing and warm equals cold. |
| The trace and turn readers keep their old lookup (§2.4) | They use the index too, checked by hashing the one indexed file, and fall back to the scan | The same lookup cost as `readSession`; contents are still read from the file. |
| The run transcript cache keys on size and mtime | It keys on ctime too | A same-size rewrite of a subagent transcript with its mtime restored changes only ctime. The session cache rebuilt, but the run cache served the old run summary. |
| The D7 sibling list is passed to the usage fold | It is passed as a function, and calling it marks the build not keepable | The build must know whether it read files outside its declared dependencies (§2.3). The detail build no longer lists every session file unless D7 needs them. |
| §8 asks for the existing provider, contract and API tests with the cache on and off | The composition default is now on, so every test through `composeLogProviders` runs with it; a differential test compares the provider over every Claude Code fixture folder and the standalone API, cold and warm, with the cache on (values frozen) and off | Copied fixtures are not settled within 3 s, so most existing tests pass through without keeping anything; the differential tests settle them with the clock. |

With the cache off, `readSession` hashes every listed file instead of stopping at the first match. §1.3 measured that full pass at 2.5 ms for 2000 sessions, the cost the old lookup already paid for the newest session.

### 11.3 Measured

`npm run perf:baseline` on the development PC, best of 3 in ms, before (branch base) and after (two runs, the slower best shown).
The cold series after is a new service per attempt; before, every attempt was uncached anyway.

| Call | 200 before | 200 after, cold | 200 after, warm | 2000 before | 2000 after, cold | 2000 after, warm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| session-list | 70.1 | 66.9 | 1.3 | 570.4 | 599.6 | 9.9 |
| session-detail | 1.6 | 1.7 | 0.3 | 4.3 | 5.4 | 0.3 |
| dashboard-insights | 280.7 | 210.7 | 49.7 | 2400.7 | 956.7 | 173.4 |
| dashboard-cost-series | 284.8 | 249.4 | 69.6 | 2485.1 | 962.9 | 213.9 |

- The cold dashboard falls by 60% from the id index alone, below §7's estimate of 1.3 s.
- The warm targets at 2000 sessions are met on this PC with a wide margin; CI is about 3 times slower.
- The cold list is unchanged within noise; the stats and versions add a few percent.

### 11.4 Guards re-based on CI, and targets enforced on warm calls

The values come from nine CI runs of `main` with the cache, 2026-12-10 (run ids 48466298661, 48467866585, 48469282969, 48471812383, 48476222971, 48486190634, 48487937584, 48491704705, 48493121328).
The figures are best of three per call, from the "Performance baseline" step's table.

| Call | Series | Min ms | Median ms | Max ms |
| --- | --- | ---: | ---: | ---: |
| 200x20 session-list | cold | 79.0 | 160.3 | 168.1 |
| 200x20 session-list | warm | 1.5 | 2.8 | 3.2 |
| 200x20 session-detail | cold | 2.4 | 4.1 | 4.6 |
| 200x20 session-detail | warm | 0.3 | 0.6 | 1.2 |
| 200x20 dashboard-insights | cold | 275.5 | 475.3 | 493.0 |
| 200x20 dashboard-insights | warm | 69.3 | 125.3 | 133.2 |
| 200x20 dashboard-cost-series | cold | 276.0 | 506.6 | 531.6 |
| 200x20 dashboard-cost-series | warm | 88.3 | 154.7 | 163.8 |
| 2000x20 session-list | cold | 845.8 | 1487.5 | 1575.9 |
| 2000x20 session-list | warm | 14.2 | 28.3 | 30.6 |
| 2000x20 session-detail | cold | 9.3 | 17.8 | 20.2 |
| 2000x20 session-detail | warm | 0.3 | 0.6 | 0.6 |
| 2000x20 dashboard-insights | cold | 1298.5 | 2319.6 | 2450.3 |
| 2000x20 dashboard-insights | warm | 238.0 | 416.2 | 440.2 |
| 2000x20 dashboard-cost-series | cold | 1330.5 | 2413.1 | 2532.4 |
| 2000x20 dashboard-cost-series | warm | 290.1 | 496.1 | 536.5 |

The rule is twice the slowest best, rounded up to 10 ms, with a 100 ms floor.
The warm guards were estimates from this PC (best times 3.2, then doubled); the CI figures replace them.

| Guard (ms) | 200x20 list | 200x20 detail | 200x20 insights | 200x20 cost series | 2000x20 list | 2000x20 detail | 2000x20 insights | 2000x20 cost series |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Warm, old | 100 | 100 | 320 | 450 | 100 | 100 | 1110 | 1370 |
| Warm, new | 100 | 100 | 270 | 330 | 100 | 100 | 890 | 1080 |
| Cold, old | 320 | 100 | 1330 | 1400 | 2900 | 100 | 15300 | 15500 |
| Cold, new | 340 | 100 | 990 | 1070 | 3200 | 100 | 4910 | 5070 |

The cold guards were twice the pre-cache CI figures of 2026-12-09.
The same nine runs show the cache also made cold calls faster (the 2000x20 dashboard calls 6.2 s before, 2.5 s at most after), and the cold session-list is slower than the old figure, so the cold guards follow the same rule.

Targets, owner decision 1 (option c), decided 2026-12-10:

- A warm call at 2000x20 that is not under its target fails `npm run perf:baseline -- --enforce`, with a message naming the call, the measured time and the target.
- A cold call over its target is shown as "missed (first call, not enforced)" and does not fail.
- All four warm targets pass with margin on the nine runs, so all four are enforced: list 30.6 ms of 1000, insights 440.2 of 2000, cost series 536.5 of 2000, detail 0.6 of 100 (slowest best).
- The cold figures are not under the list, insights and cost series targets in 6, 5 and 6 of the 9 runs, which is why they are only reported.
- The judgment uses the best of the script's three attempts, as the guard does, with no retry.
- The job summary and console print one table with a row per size and call, with the cold time, warm time, both guards, the target and a verdict: "ok", "regressed", "target missed" or "missed (first call, not enforced)".

### 11.5 Left for the next pull requests

- pi: its salt `pi1`, the system prompt sidecar as a dependency, one session per leaf branch, and its own "edit a log" tests. Done in §11.6.
- mitmproxy: the salt with the idle gap and decoder ids, and the two-idle-gap test. Done in §11.7.
- VS Code classic: the composite salt from the store rows, the subagent files and `agent-traces.db` as dependencies, the extension budget in `create-extension-api-service.ts`, and the §6.2.2 and §6.2.3 diagrams' `alt` blocks. Done in §11.8; the §6.2.3 diagram in §11.7.

### 11.6 Second part: pi

`PiAgentLogProvider` takes the port, on the same branch as the Claude Code part.

- Key: the session file. Value: one session per leaf branch, in leaf order; the summary tier strips `turns` as the uncached list does and keeps the tool inventory.
- Salt `pi1`. Declared dependency: the system prompt sidecar log when one is configured, stamped `absent` while it does not exist.
- Id index: the file hash (the part of the id before `__branch__`) to the file path, from each listing or one scan.
- Tests: `pi-agent-log-provider-cache.test.ts` (the six "edit a log" cases, with the sidecar as case 5; branches kept apart and a new branch shown; reuse; unknown usage; a differential test over every pi fixture and over the generated fixtures with their sidecar records, cold and warm, values frozen; a tiny budget; the provider contract with the cache on) and `pi-agent-log-provider-id-index.test.ts` (no scan and no hash on a warm read, one scan for an unknown id, a failed build retried, the scan on every read with the cache off).

| Design | Built | Why |
| --- | --- | --- |
| The id index maps session ids (§2.2) | It maps the file hash | A scan can hash files without parsing them, and a branch id needs a parse. The read then picks its branch by exact id. |
| `readSession` checks the found id and returns null otherwise (§2.2) | An id with no exact match in the file's sessions is resolved from the file as before the cache | The uncached provider answers a plain file hash for a forked file (its first branch) and a branch id for an unforked file whose leaf matches. Returning null would change those answers. |
| The sidecar is read once per list, before the builds | It is read on the first build of a call, and again by any later build of the call that sees a new sidecar stamp | A warm list reads no sidecar. A build never uses a sidecar older than the stamp in its version: without the check, a sidecar changed during a long cold list could be kept under its new stamp with the old records. |
| D also filled from `listSessions` (§2.2) | Not done | As for Claude Code: §7 candidate 2. |

- The turn and system prompt readers use the index too, checked by hashing the one indexed file, and keep reading the file (§2.4).
- With the cache off, `readSession` hashes every listed file and builds every branch of the found file, where it used to stop at the first match and build one branch. The answers are the same.
- An append to the sidecar makes every pi entry build again, because it is one log for every session. A finer key, such as a digest of each file's sidecar records, would read the sidecar on every call.

### 11.7 Third part: mitmproxy

`MitmproxyLogProvider` takes the port.

- Key: the `.har` file. Value: one session per idle-gap segment, in segment order; the summary tier strips `turns` as the uncached list does.
- Salt `mitm1`, joined per file by `<idleGapThresholdMs>:<decoder vendor ids>`, for example `mitm1:1800000:anthropic,openai`. No declared dependency.
- Id index: the file hash (the part of the id before the segment index) to the file path, from each listing or one scan.
- The port's `SessionFileRef` gained `variant`: a string the cache joins to its salt, with the same limits (256 characters in all, no `|`); a variant beyond them is built and not kept.
- Tests: `mitmproxy-log-provider-cache.test.ts` (the six "edit a log" cases, with four idle-gap and decoder settings over one shared cache as case 5; segments kept apart and odd segment ids answered as without the cache; reuse; unknown usage; a differential test over every capture fixture with the default decoders, no decoders and a 1 minute gap, cold and warm, values frozen, every turn's detail included; a tiny budget; the provider contract with the cache on) and `mitmproxy-log-provider-id-index.test.ts` (no scan, hash or read on a warm read, one scan for an unknown id, a failed build retried, the scan on every read with the cache off). `file-session-cache.test.ts` covers the variant.

| Design | Built | Why |
| --- | --- | --- |
| The salt is `mitm1:<idleGapThresholdMs>:<decoder ids>` (§2.3), one per cache | The cache's salt is `mitm1`; the provider adds the gap and decoder ids to each file reference as its `variant` | The provider, not the composition root, knows its gap and decoders. A cache shared by two providers with different gaps, or a provider given a cache built for another gap, still never serves the wrong cut. |
| The id index maps session ids (§2.2) | It maps the file hash | A scan can hash files without parsing them. The read takes the segment at the id's index, as the uncached provider does, so an id such as `<hash>-01` still finds segment 1. |
| `readSession` checks the found id (§2.2) | It checks the found segment's file hash | Segment ids are not unique strings for one segment (`-1` and `-01`); the file hash is what an edit changes. |
| Two idle-gap settings each stay cached (§8 case 5) | One version per file and tier: going back to an earlier gap builds again | The store keeps one entry per key (§9.6). The gap is a constructor option, so a running provider never switches. |

- Decoders are told apart by `vendorId` only, the one identifier the decoder interface has. Two decoder sets with the same vendor ids in the same order would share entries; the composition root has one set, `defaultMitmExchangeDecoders`.
- The turn reader uses the index too, checked by hashing the one indexed capture, and keeps reading the capture (§2.4).
- With the cache off, `readSession` hashes every listed capture where it used to stop at the first match. The answers are the same.
- The §6.2.3 sequence diagram in `architecture-reference.md` shows the cache in both the list and the read path.

### 11.8 Fourth part: VS Code classic

`VscodeLogProvider` takes the port for sessions of the classic store; Agent Host sessions are not cached.

- Key: the session's resolved `main.jsonl`. A change of the debug-logs folders that resolves it elsewhere is a new key.
- Value: the one session, list flavor in the summary tier and detail flavor in the detail tier, as each was built before the cache.
- Salt `vsc1`, joined per file by a SHA-256 of the store rows the build reads: the session row and its turn keys for the summary; the session row, its turns, its file rows and the `agent-traces.db` path for the detail.
- Declared dependencies (`classic-session-dependencies.ts`): the session folder and its subagent logs for the summary; the folder, every entry in it, `agent-traces.db`, its `-journal` and its `-wal` for the detail.
- No id index: an id resolves through one store query, never a scan. A listing still sweeps entries whose `main.jsonl` it no longer resolves.
- The standalone root caches it with the standalone budget; `createExtensionApiService` with the extension budget (500 detail entries, 128 MiB) and the same off switch, the variable or `sessionCache: false`.
- Tests: `vscode-log-provider-cache.test.ts` (the six "edit a log" cases; case 5 as a subagent log touched, rewritten at the same size and added, a prompt artifact and `agent-traces.db` changed with the summary not rebuilt, and store rows changed with no file changed; reuse; unknown AI Credits; a differential test over the usage log, every subagent case, a session with no log and every subagent audit case, cold and warm, values frozen, with every turn's detail, the request and cache-break traces and the system prompt text; a tiny budget; the provider contract with the cache on), `vscode-log-provider-cache-failure.test.ts` (a failed summary degrades and is built again; a failed detail is not kept), `classic-session-dependencies.test.ts`, and `create-extension-api-service.session-cache.test.ts` (the extension budget, the off switch, and every API answer equal with the cache on and off, cold and warm, with no build when warm).

What is not cached, and why:

| Part | Why |
| --- | --- |
| The store queries | Their rows are the variant. A stat of `session-store.db` would change on every Copilot write to any session, and its WAL holds rows the main file does not show. |
| A classic session with no `main.jsonl` | It has no file to key on, and its build reads only rows. |
| Agent Host sessions | A different store, not measured (§2.4). |
| Turn detail, traces, system prompt text | On-demand reads (§2.4); they keep reading the files. |

| Design | Built | Why |
| --- | --- | --- |
| Dependencies: the subagent files; for the detail `agent-traces.db` and its `-wal` (§2.3) | The summary declares the session folder and its subagent logs; the detail declares the folder, every entry in it, `agent-traces.db`, its `-journal` and its `-wal` | The detail also reads the prompt artifacts `main.jsonl` names, which can have any name in the folder. The folder's own stamp makes an added, removed or renamed entry a change. The rollback journal covers a read that waited out a long write: `agent-traces.db` then degrades to no traces, and a commit's last step only deletes the journal. |
| The salt is `vsc1:<SHA-256 of the session's store rows>` | The cache's salt is `vsc1`; the digest is the file reference's `variant`, one per tier | Each tier reads different rows. The detail digest also covers the `agent-traces.db` path, a provider option the build reads. |
| No id index for VS Code (§2.3) | As designed | Ids are UUIDs found by one store query; there is nothing to scan. |
| The extension's MCP server | Not cached | Not in the design's process table (§6); `create-copilot-mcp-services.ts` composes without a factory, so it reads every file as before. |

- The list resolves the debug-logs folders once per call instead of once per session; the function form (`debugLogsDirPaths` as a function) is still asked on every call.
- The detail and summary builds moved into their own methods unchanged; a failed summary build degrades after the cache, as §5 requires.
- The §6.2.2 sequence diagram in `architecture-reference.md` shows the cache in both paths, with the rows read on every call.

## 12. Weighing by built size, and the run cache (2026-12-18)

The MCP tool `get_project_cost` over every log source timed out on the owner's logs: 64 to 66 s cold against the MCP client's 60 s limit, and about 42 s warm.
A read-only probe found three causes; the owner approved a fix for each (A, B1, B2).
Only timings and counts were taken from those logs.

### 12.1 Causes

- **A.** D weighed an entry by its source bytes: the session file plus its subagent transcripts. On the Claude Code folder these were about 25 times the heap of the built detail sessions, so D kept 21 of 405 sessions and every warm call rebuilt the rest.
- **A, VS Code.** Each VS Code detail entry counted the shared `agent-traces.db` (hundreds of MiB) as its own weight, so no VS Code detail session was ever kept.
- **B1.** The Claude Code run-summary cache (`claude-code-run-cache.ts`) was bounded at 1,024 files and 200,000 lines. One listing read 2,352 run files and kept 252,039 lines, so the listing evicted its own entries before the detail reads that follow needed them (about 8 s of a cold call).
- **B2.** The run-summary reader parsed every line of a transcript, though after the first timestamp and agent id it keeps only assistant rounds.

### 12.2 What changed

| Fix | Change | Files |
| --- | --- | --- |
| A | A D entry weighs the estimated heap of its built sessions (§4). `FileSessionCache` takes the weigher as the `weighDetail` option, `estimateRetainedBytes` by default; a result is rounded up into 1 to `MAX_WEIGHT_LIMIT`, and NaN or a throw keeps nothing. The budgets keep their numbers, now of estimated heap | `session-cache/retained-size.ts`, `file-session-cache.ts`, `session-cache-budgets.ts` |
| B1 | The run cache holds 10,000 files and 400,000 lines (about 830 bytes of heap a line, so at most about 330 MiB). `ClaudeCodeLogProvider.listSessions` calls `startListing()`; an entry used since is never evicted for another, and past the bound the newcomer is returned and not kept. Entries of earlier listings go first, least recently used first. Before the first listing the cache is a plain LRU | `claude-code/claude-code-run-cache.ts`, `claude-code-log-provider.ts` |
| B2 | Once a transcript's first timestamp and agent id are known, the run reader skips a line whose leading key names a type other than `assistant` (`leadingRecordType`), without parsing it: such a line was dropped after parsing before | `claude-code/subagent-transcript-reader.ts`, `claude-code-jsonl-reader.ts` |

- Why this estimator: it needs no heap snapshot or `global.gc()`, is the same on every run, and costs one walk. Source bytes times a ratio would still count a shared dependency once per session, and the ratio differs between providers and between real logs and the fixture (§1.6).
- The extension does not compose the Claude Code provider, so the run cache's bound applies to the standalone server and the stdio MCP server only.
- B2 was also tried in the full session reader, keeping lines of unread types (`api-request-blob`, queue and data-flow records, file-history snapshots) as `{ type }` unparsed. Over all 2,762 session and run files it read in 14.5 s either way: those lines are long strings that `JSON.parse` handles quickly, and the guard scan for tree links costs about what the parse saved. It was not kept.

### 12.3 Measured

The probe (`get_project_cost` through an in-memory MCP client, every provider, read-only, one process) on the development PC, while other agents shared it.

| Call | Before | After |
| --- | ---: | ---: |
| Cold | 64 to 66 s | 54.1 to 54.5 s |
| Warm (second and third call) | 41.9 s | 3.3 to 3.7 s |
| Claude Code detail builds, cold | 34.6 to 37.2 s | 26.4 s |
| Detail entries kept, Claude Code / VS Code / pi | 21 of 405 / 0 of 119 / 464 of 464 | 405 of 405 / 119 of 119 / 464 of 464 |
| Run summary reader over 2,354 transcripts | 10.4 s | 9.1 s |

- Outputs are unchanged: on the same logs, the 2,354 run transcripts read the same with the old reader and the new one, and every unchanged session (406 of 408; two live files changed between the runs) built the same with unread lines skipped and parsed.
- The cold call stays close to the limit: the Claude Code list (about 26 s) and its detail builds (about 26 s) run one after the other. A cost-only read path and cached cost rows were not approved and are not part of this change.

Tests: `retained-size.test.ts`, `file-session-cache.test.ts` (the weigher, a dependency larger than the budget, rounding, NaN and a throw), `session-cache-budgets.test.ts`, `claude-code-run-cache.test.ts` (one listing of 2,352 files and 252,039 lines, no self-eviction past the bound, earlier listings first, a changed file), `claude-code-log-provider-subagents.test.ts` (`startListing` once per listing), `subagent-transcript-reader.test.ts` and `claude-code-jsonl-reader.test.ts` (`leadingRecordType`).

## 13. A cost-only read (2026-12-18)

After §12 a cold all-sessions cost request (`get_project_cost`, `get_repository_cost`, `get_cost_rollup`, the cost API, statements, estimates) took about 54 s against the MCP client's 60 s limit.
The Claude Code listing (about 26 s) parsed and built every file, then dropped the turns; the detail reads after it (about 26 s) parsed and built every file again, with the tool-call audit.
The cost answers read none of the audit. The owner approved a read that builds only what they need.

### 13.1 What a cost answer reads

The cost cube (`buildCostCube`) and the cost rollup (`buildCostRollup`) read the Insights dataset's session and turn rows.
Through attribution and pricing those read, per session: id, provider, title, model, start, workspace, capture, turn count, AI Credits, subagent and between-turns spend; per turn: index, usage (the subagent runs folded in), start, workspace and triggered event.
They read no tool-call row, no finding, no prompt or response text, no subagent audit field (`subagentRunsRead`, `subagentRunsByTime`, `subagentRunGaps`), no system prompt and no tool inventory.

### 13.2 What changed

| Part | Change | Files |
| --- | --- | --- |
| Cost shape | `costSessionOf` keeps every field above, empties the tool calls and text, marks each turn `toolCallsUnavailableReason` and `textUnavailableReason` (unknown, never empty), and drops the subagent audit, system prompt and inventory. Pure and idempotent | `log-providers/cost-session.ts` |
| Capability | `CostSessionReader.readCostSession(id)`, optional (ISP); `readCostSessionFrom` falls back to `readSession` for a provider without it (VS Code, mitmproxy) | `log-providers/log-provider.ts` |
| Claude Code | One build with a flavor: `cost` skips the tool-result index, tool calls, text, inventory and subagent audit, then ends in `costSessionOf`; `detail` is the build as before. A summary is the cost session without its turns | `claude-code/claude-code-log-provider.ts` |
| pi | The listing already builds the full sessions; it hands their cost shape to the cache. `readCostSession` builds the full session in cost shape only on a miss | `pi-agent/pi-agent-log-provider.ts` |
| Cache | Tier `cost` (C). A summary build may return `cost`: the cost sessions from the same parse, kept in C under the summary's stamps when the summary may be kept and no D value of those stamps is held or loading. A C read takes the D value held or loading for the same stamps (`LruSessionStore.find`), else loads under the version plus `\|cost`; a D read never matches that version, so a D build replaces a C entry. C shares D's slot per file, its budget and its sweep; `stats()` counts `details` and `costs` apart (`LruSessionStore.tally`) | `session-cache/file-session-cache.ts`, `lru-session-store.ts`, `session-cache.ts` |
| Dataset | `getDataset(filter, { projection: "cost" })` reads `readCostSessionFrom`, builds no tool-call rows and runs no finding detector (`toolCalls` and `findings` empty). `costCubeSourceOf` and `getCostRollup` ask for it; the Dashboard (`GET /api/insights`) and `list_findings` keep the full dataset | `insights/insights-service.ts`, `insights-dataset-builder.ts`, `cost-analysis/cost-analysis-service.ts`, `analysis/analysis-query-service.ts`, `composition/*` |

- One source of truth: a provider's cost build and the projection of its full read both end in `costSessionOf`. `cost-session-read.equivalence.test.ts` checks, for every Claude Code and pi fixture session with the cache on and off, that the cost read's cost fields equal the full read's and that the cost read equals `costSessionOf` of the full read; and, over the same fixtures plus a provider without a cost read, that the cost cube rows, the cost rollup and the session rows from the cost projection equal those from the full dataset, priced as of use and at today's prices.
- A cost row's `toolCallCount` is unknown (null) in the cost projection. No cost answer reads it.
- Rejected: a separate C store with its own budget (it would raise the bound per provider, and a file could hold a C and a D value at once); a cost read nested inside the summary build (each file counted as two builds, and a summary served from a D value would need the projection); a second, cost-only parser (two parsers drift); worker threads for the parse (§13.4).

### 13.3 Measured

The probe of §12.3, `get_project_cost` cold then warm in one process, before on a copy of the previous commit, after twice. Only timings and counts were taken from the logs.

| Call | Before | After |
| --- | ---: | ---: |
| Cold | 55.1 s | 23.6 s, 23.6 s |
| Warm (second call) | 3.4 s | 1.1 s, 1.2 s |
| Claude Code detail or cost reads, cold (406 sessions) | 27.0 s | 0.1 to 0.2 s (404 to 406 served from the listing) |
| Claude Code D and C weight after the call | 276 MiB (405 detail entries) | 17 MiB (407 cost entries) |
| pi D and C weight | 18 MiB (464 detail entries) | 2 MiB (464 cost entries) |
| Heap used after the call | 0.58 GiB | 0.30 GiB |

- Outputs are unchanged: every existing test and golden passed without change.
- A Dashboard call after a cost call builds the detail sessions as before, and they replace the cost entries; a cost call after a Dashboard call reads the detail entries.

### 13.4 What remains of the cold call

The cold call is now about 24 s of single-thread work, mostly the Claude Code listing (about 20 s of parse and build) overlapping the VS Code listing (about 15 s) and VS Code's detail reads (about 8 s), which have no cost read yet.

- A VS Code cost read: its detail build reads `agent-traces.db` and the debug logs for the tool calls, which cost answers do not need.
- Worker threads for the Claude Code parse: files are independent, and `JSON.parse` of about 2 GiB of JSONL dominates. Sessions would cross the thread boundary by structured clone; not trivial, not done.
- On-disk cost rows stay out of scope (§4).
