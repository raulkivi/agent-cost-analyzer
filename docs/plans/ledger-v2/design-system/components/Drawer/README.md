# Drawer

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

A side panel for settings that edit the view behind it, such as the column chooser, the projects editor or the price overrides.

- `size-drawer` (420px) wide from the right, full width below 720px. Same ground, edge and shadow as Dialog.
- Fixed head (title and Close), a body that scrolls, and a fixed foot with Reset and Apply.
- Changes apply on Apply, unless a change is instantly reversible and previewed live (column toggles may apply live, and then the foot shows only Done).
- Same focus rules as Dialog.

Maps to: `ui/Drawer.tsx`, `ColumnChooser.tsx`, `projects/`.
