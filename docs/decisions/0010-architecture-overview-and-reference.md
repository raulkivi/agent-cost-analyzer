# 0010. Architecture overview and reference

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- **Status:** Accepted (partly implemented: the overview and the reference file exist; moving step-by-step history into `docs/history.md` (task 7.3) is not done)
- **Date:** 2026-12-10

## Context

Decision 0008 replaced the single architecture document with a short overview and decision records.
The detailed text is still needed: the code, the tests and the plans cite its section numbers, such as `architecture-reference.md` section 6.2.2 and constraint 6.

## Decision

`docs/architecture.md` is the short overview, about 200 lines: the guiding constraints, one diagram of each required type, the packages, a map to the reference and a table of every decision record.
The former long document moved unchanged to `docs/architecture-reference.md` with `git mv`, keeping its section numbers and anchors, and every reference to a section points there.
Step-by-step history goes to `docs/history.md`, not into the changelog, which records releases; this replaces the changelog target in 0008.

## Consequences

- A reader gets the design from one short file and follows a link for the detail.
- `AGENTS.md` names both files: the overview and the reference must both stay current, and the diagrams stay in the reference with one of each type embedded in the overview.
- `scripts/architecture-overview.test.mjs` fails when the overview passes 250 lines, misses a decision record or a diagram type, or links to a file or anchor that does not exist.
- Until task 7.3 is done, the reference still holds history passages.

## Alternatives considered

- Split the reference into one file per section: not chosen, because section numbers and anchors cited across the repo would break.
- Put history in the changelog: not chosen, because the changelog records releases, not how the design was reached.
