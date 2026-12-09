# Dialog

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

A modal for a short, focused decision such as exporting advice, confirming a reset or naming a project.

- `color-surface-overlay` on `color-scrim`, with a `color-border-strong` edge and `shadow-overlay`. It is never transparent: this fixes the known `.card, .dialog { background: transparent }` bug.
- A `title`-style heading names the action. The body says what will happen and, for exports, **what stays local**.
- Actions sit right: secondary first, primary last, labeled with the verb ("Copy to clipboard", not "OK").
- Focus moves to the first control on open and is trapped. Escape and Cancel close it, and focus returns to the trigger.
- Max width 480px. Anything longer is a Drawer.

Maps to: `AdviceExportDialog.tsx`.
