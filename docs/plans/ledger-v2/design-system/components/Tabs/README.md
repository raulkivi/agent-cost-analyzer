# Tabs

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Switches between views of the same session or dataset: Turns, Tool audit, All sessions, Dashboard, Savings.

- Use Tabs when the content below changes to a different view. Use SegmentedControl when the same view changes unit, period or mode. Today's app uses segmented controls for both, which is why the Dashboard shows five rows of switches.
- The selected tab has `color-text`, weight 600 and a 2px `color-accent` underline. Others are muted, and hover shows a `color-border-strong` underline.
- An optional count sits after the label in tabular figures.
- The row scrolls sideways in narrow hosts and never wraps to two lines.
- `role="tablist"` with arrow keys between tabs. The selected tab is the only one in the tab order.

Maps to: the view switch in Analyze mode and the Dashboard's tab row.
