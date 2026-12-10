# 0008. Short overview with decision records

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- **Status:** Accepted (partly implemented: the decision records are written; the short overview (task 7.1) and the move of step-by-step history into the changelog (task 7.3) are not done)
- **Date:** 2026-12-09

## Context

`docs/architecture-reference.md` is one document, and the plan records it as 3,656 lines; it now has 4,295.
A reader cannot find the current design without reading its history.

## Decision

Replace the single architecture document with a short overview and one decision record per row of the plan's Decisions table, in `docs/decisions/`.
Step-by-step history moves into the changelog.

## Consequences

- Each record has the same shape and sits in `docs/decisions/`, with an index in `docs/decisions/README.md`.
- The overview has not been written yet, so `docs/architecture-reference.md` is still the full document.
- No test enforces the shape; the header and spelling rules in `AGENTS.md` apply to each record.

## Alternatives considered

- Keep the single document: not chosen, because a reader cannot separate the current design from its history.
