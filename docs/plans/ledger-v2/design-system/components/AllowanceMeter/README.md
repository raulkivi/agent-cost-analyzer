# AllowanceMeter

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Month-to-date AI Credits against the monthly allowance, for the app header, the extension's Sessions view and the status bar.

- The head line states the figure in full: "412 of 1,000 AI Credits". The bar repeats it and never stands alone.
- A tick marks the warning threshold (80% by default).
- **Normal:** `color-accent` fill, with days left in muted text.
- **Near the limit:** the fill switches to `color-text` and a bold note says "Near the limit". It deliberately avoids rust (cost went up) and the tool-status colors.
- **Over:** `color-danger-text` fill and a note with the overage ("Over by 64 AI Credits").
- It counts GitHub Copilot sessions on this machine only. Say so in the details dialog.
- `role="meter"` with the values, so a screen reader hears the same figure.

Maps to: `allowance/` in `packages/web` and the extension's status bar item.
