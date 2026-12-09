# AppHeader

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

The standalone app's top bar: brand, the Learn/Analyze mode switch, the source picker, the allowance meter and Settings.

- One row at desktop widths, wrapping below. The brand takes the free space, so controls sit right.
- Order follows scope, widest first: mode, then source, then the month's allowance.
- Theme and density live in Settings, not in the header. They are set once, and today's header spends three buttons on them.
- Status text such as "status: ok · v0.14.0" moves to Settings → About. A problem shows as a Banner instead.
- The meter appears only in Analyze mode and only when an allowance is set.
- VS Code and chat views have no AppHeader. The editor's title area, the Sessions view and the status bar do its job there.

Maps to: `AppHeader.tsx`, `ColorModeSwitch.tsx`.
