# 0006. Measure first, then cache parsed sessions

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- **Status:** Accepted (partly implemented: the cache is wired only into the Claude Code provider; pi, mitmproxy and VS Code classic, and the tightened regression guard, are task 6.2b, not done)
- **Date:** 2026-12-09

## Context

The phase 0 measurement found that the dashboard calls missed their 2 s target at 2,000 sessions.
The Claude Code provider already caches its parsed sessions, so the same pattern can be reused.

## Decision

Measure first with the performance baseline script (task 0.3a) and its budget (task 0.3b).
If a budget is missed, cache parsed sessions by file path, size and modified time, as the Claude Code cache does.

## Consequences

- The cache is a port, `SessionCache`, with `FileSessionCache` and `NoSessionCache` implementations under `packages/server/src/data-sources/log-providers/session-cache/`.
- The freshness key also uses the change time (ctime) and a 3 s settle window, which the decision does not name; `docs/architecture-reference.md` §6.2.7 records them.
- The `AGENT_COST_ANALYZER_SESSION_CACHE=off` switch turns the cache off.
- Only `ClaudeCodeLogProvider` takes a cache so far; the other providers are open under task 6.2b.
- Enforced by `packages/server/src/composition/session-cache-api.test.ts`, the tests beside the cache modules, and `packages/server/src/data-sources/claude-code/claude-code-log-provider-cache.test.ts`, which edits a log on disk and expects fresh data.

## Alternatives considered

- Cache now, without measuring: not chosen, because the plan measures first to confirm the need.
- Add a database: not chosen, because extending the existing in-memory cache pattern is cheap.
