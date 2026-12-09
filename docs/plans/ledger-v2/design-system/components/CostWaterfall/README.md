# CostWaterfall

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

Explains a change in spend as usage, price and model-mix effects, from the earlier total to the later one.

- Totals are `color-border-strong` columns. Increases are `color-cost-up` (rust) and decreases `color-cost-down` (blue). Never red/green. Dotted `color-border-strong` connectors carry the running total from step to step.
- Every step's value is written above it with its sign (+31.20, −9.80) in `color-cost-up-text` / `color-cost-down-text`, so color repeats the sign.
- The title is the net change with its sign and unit. Category labels say the cause in plain words ("More usage", "Prices", "Model mix").
- The `aria-label` reads the whole sequence.

Maps to: the price-versus-usage waterfall (replaces `--color-diverging-*` and `--view-text-rise/fall`).
