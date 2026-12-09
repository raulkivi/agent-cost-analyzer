# Logos

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

- `product-icon-ledger.svg`: **the recommended icon.** The product glyph in white on a 24-unit square with a 5-unit radius, filled with `color-accent-fill` (`#4b607c`). It is a one-value change to the original, confirmed with the maintainer.
- `product-icon.svg`: today's extension and app icon on the Industry slate `#5980a6`, copied unchanged from `packages/vscode-extension/icon.svg`. Kept for reference until migration step 11 lands.
- `glyph.svg`: the bare glyph (three rising bars on a baseline, 1.5 stroke, round caps), copied unchanged from `resources/activity-bar.svg`. Its ink is `currentColor`, which an `<img>` renders black. Inline the SVG to color it with `color-text` or `color-accent`.

Don't redraw, stretch or recolour the glyph beyond the inks named here.
