# SessionList

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

The left column of sessions, grouped by day, two lines per row.

- Line 1: the session title (the first prompt, truncated, with the full text in a tooltip). Line 2: `caption` meta, with provider and turn count left and cost right in tabular `color-text`.
- The current session gets `color-accent-tint` plus a 2px `color-accent` inset rule and `aria-current="true"`.
- Group headings ("Today", "Yesterday", ISO dates after a week) use `overline`.
- A session with no known cost says "cost unknown", never 0.00.
- A search input sits above the list, and the list scrolls inside its column.

Maps to: `SessionList.tsx`.
