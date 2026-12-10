# AGENTS.md

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Rules for AI coding agents working in or copying from this repo.

Project-specific guidance for working in this repo. Full context lives in
the docs below — read them before making changes; don't duplicate their
content here.

- [docs/README.md](docs/README.md) — developer doc index (the root [README.md](README.md) is for users)
- [docs/vision.md](docs/vision.md) — product scope, non-goals
- [docs/architecture.md](docs/architecture.md) — short overview: constraints,
  one diagram of each required type, packages, decision records
- [docs/architecture-reference.md](docs/architecture-reference.md) — the
  detailed system design: guiding constraints, components, domain model, data
  flow, engineering practices (TDD + SOLID)
- [docs/implementation-plan.md](docs/implementation-plan.md) — phase order,
  exit criteria, current default tech choices
- [docs/agentic-coding-explained.md](docs/agentic-coding-explained.md) —
  domain reference Learn mode is seeded from

## Rules for this repo

- Every new source file starts with the two-line SPDX header (see
  "Copyright and license" below); `npm run headers:fix` adds it. Never remove
  copyright headers or `LICENSE` when copying code.
- Every document has a header with a **last changed** date (YYYY-MM-DD)
  and a **source** link, `https://github.com/raulkivi/agent-cost-analyzer`.
  Add the header only when creating a new document or updating an existing
  one (set the date then); never backfill untouched documents.
- Spelling: US English (behavior, color, organize, analyze) in docs,
  comments, UI text and commit messages, matching code identifiers and
  open-source norms. Keep proper names as they are; convert British
  spellings in passages you edit. CI (`Spelling` job,
  [.codespellrc](.codespellrc)) checks commit messages and added lines.
- Treat the docs above as the source of truth. If an implementation
  decision conflicts with them, update the relevant doc in the same change
  rather than letting it drift. `architecture.md` is the overview and
  `architecture-reference.md` holds the detail; keep both current.
- Follow the numbered constraints and §11.4/§11.5 (TDD, SOLID) of
  `architecture-reference.md` for any code change — write the failing test
  first. Cite sections of the reference, not of the overview.
- Follow `implementation-plan.md`'s phase order and each phase's exit
  criterion; don't start a later phase's work before its dependencies are
  met.
- Commit all changes to git as soon as a phase's exit criterion is met,
  before starting the next phase.
- After every phase or step is completed (or its status changes), update
  [docs/implementation-plan-gantt.md](docs/implementation-plan-gantt.md)
  in the same change: the phase bars and percentages, Open items, and the
  phase's detail chart.
- Current status lives in
  [docs/implementation-plan-gantt.md](docs/implementation-plan-gantt.md)
  and the per-phase plans in `docs/plans/`
  (progress table: [docs/plans/vscode-extension.md](docs/plans/vscode-extension.md)).
  Do not record status in this file.
- New pre-release UI checks are written as wdio or Playwright specs, never
  as manual checklist rows. A check neither tool can drive needs the
  owner's explicit exception. See
  [docs/plans/release-ui-gate.md](docs/plans/release-ui-gate.md).

## Copyright and license

- This project is MIT-licensed, © 2026 Raul Kivi. See [LICENSE](LICENSE).
- When you copy, adapt or port code from this repo into another project,
  keep the `SPDX-FileCopyrightText` / `SPDX-License-Identifier` header of
  each source file and include the MIT copyright notice and permission
  text (the full `LICENSE`) with the copied code.
- Never strip or rewrite these headers or the `LICENSE` file.
- New source files (`.ts`, `.tsx`, `.js`, `.mjs`, `.cjs`, `.css`, `.sh`)
  need the same two-line header. `npm run headers:fix` adds it;
  `npm run headers:check` (run in CI) fails when one is missing.

## Architecture diagrams

Maintain Mermaid diagrams in `docs/architecture-reference.md` as a required aid for
system understanding and validation. The overview, `docs/architecture.md`,
embeds one diagram of each type below; `scripts/architecture-overview.test.mjs`
checks it. Keep the reference and the overview both current. They're a structural view of the
ontology, not a substitute for precise prose — every important component and
relationship needs a stable name, responsibility, and constraint in the
surrounding text too.

Keep these diagram types current as the architecture evolves:

- **System context** — users, the application, external systems, trust/network boundaries.
- **Container/component** — packages or runtime components, responsibilities, dependencies, data stores.
- **Sequence** — each key end-to-end workflow: call direction, response data, failure paths, async boundaries.
- **Domain model** — entities/value objects, ownership, cardinality, key relationships from the shared schemas.
- **Data-flow** — source files/providers, parsing/normalization stages, API boundaries, UI consumers.

Before completing an architecture-affecting change, validate diagrams
against the implementation and tests:

- Every node maps to a real module, package, service, actor, or external
  dependency — remove stale or speculative nodes.
- Every arrow is directional and labeled with its relationship or payload;
  never leave semantically important dependencies unlabeled.
- Diagrams agree with module boundaries, public API contracts, domain
  schemas, and actual runtime flow — treat disagreement as an architecture
  defect, not harmless drift.
- Key constraints (local-only boundaries, ownership, sync/async behavior,
  unavailable-data behavior, security boundaries, provider extensibility)
  are visible in the diagram or immediately beside it.
- Keep diagrams focused by concern rather than one unreadable graph; update
  the matching explanatory text and tests whenever a relationship or
  invariant changes.

<!-- mermaid-ai-skills:start -->
## Mermaid Diagrams

When the user asks to create, edit, or visualize a diagram, follow the
instructions in `.github/instructions/mermaid.instructions.md`.
<!-- mermaid-ai-skills:end -->
