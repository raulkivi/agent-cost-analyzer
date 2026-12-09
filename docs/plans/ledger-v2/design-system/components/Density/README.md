# Density

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

The same content in Dense (default) and Comfortable, the one per-user setting that changes size.

- **Dense:** 28px rows and controls, 13px text, 24px tile figures. Built for scanning many turns.
- **Comfortable:** 36px rows, 32px controls, 15px text, 28px tile figures, roomier tiles, tags, bars and list rows. Built for long reading sessions and for people who need larger type.
- Colors, spacing tokens, layout and column order never change with density. Only sizes do.
- Set `data-density="comfortable"` on `<html>`. Components read it from CSS, with no per-component prop.
- In VS Code, Dense follows the editor's font size. In chat views, density follows the host and the setting is hidden.

Maps to: a new Density setting in Config (migration step 9).
