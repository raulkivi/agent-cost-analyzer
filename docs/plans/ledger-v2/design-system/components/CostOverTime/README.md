# CostOverTime

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

A line per series over days, weeks or months, for trends of eight points or more.

- 2px lines in `color-series-N`, an end dot ringed in `color-bg`, `color-border` gridlines and a `color-border-strong` baseline. Axis text is `caption` muted, with short dates ("Aug 17").
- **A period with no known cost breaks the line.** A dashed `color-cost-unknown` box labeled "unknown" marks it. Never interpolate across it or draw it at 0.
- Price-change markers are outline tags above the plot area, connected by a 1px rule, and open a ChartTooltip.
- The kicker states period, unit and basis ("Weekly · AI Credits · as of use"). The footnote states the conversion.
- Past 8 series, the rest fold into "Other".

Maps to: the Dashboard's Cost over time tab.
