# 0008. Short overview with decision records

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- **Status:** Accepted (partly implemented: the decision records and the short overview are written; the move of step-by-step history (task 7.3) is not done; see 0010)
- **Date:** 2026-12-09

## Context

The architecture document was one file, and the plan records it as 3,656 lines; it had 4,295.
A reader cannot find the current design without reading its history.

## Decision

Replace the single architecture document with a short overview and one decision record per row of the plan's Decisions table, in `docs/decisions/`.
Step-by-step history moves out of it; 0010 names `docs/history.md` as the target, not the changelog.

## Consequences

- Each record has the same shape and sits in `docs/decisions/`, with an index in `docs/decisions/README.md`.
- The overview is `docs/architecture.md`; the full document is now `docs/architecture-reference.md` (0010).
- No test enforces the shape; the header and spelling rules in `AGENTS.md` apply to each record.

## Alternatives considered

- Keep the single document: not chosen, because a reader cannot separate the current design from its history.
