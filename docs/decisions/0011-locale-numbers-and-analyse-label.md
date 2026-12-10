# 0011. Locale-following numbers and the "Analyse" label <!-- codespell:ignore analyse -->

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- **Status:** Accepted (decided by the owner on 2026-12-10; no code change needed)
- **Date:** 2026-12-10

## Context

Two small UI-text questions stayed open in the plan's open questions.
Numbers could be formatted in one fixed locale or in the reader's.
The chat views' button reads "Analyse", which conflicts with the repository's US spelling rule. <!-- codespell:ignore analyse -->

## Decision

- Number formatting follows the system locale. This is a feature, and tests pin a locale so they stay deterministic.
- The button label "Analyse" <!-- codespell:ignore analyse --> keeps its spelling. It is a literal label, exempt from the US spelling rule, and the ignore markers stay in the docs.

## Consequences

- A user sees separators and decimal marks in their own locale.
- A test that checks formatted numbers sets its locale explicitly.
- Docs that quote the label carry a `codespell:ignore` marker.

## Alternatives considered

- Format numbers in one fixed locale: not chosen, because the owner wants the reader's convention.
- Change the label to "Analyze": not chosen, because the label is a literal that the owner keeps.
