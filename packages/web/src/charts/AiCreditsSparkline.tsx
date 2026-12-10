// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { layoutLines, linesSummary, toTable, UNKNOWN_TEXT, type LinesFrame, type LinesModel, type LinePoint, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import type { Turn } from "@agent-cost-analyzer/domain";
import { aiCreditsLineModel } from "../lib/credits-line-model.js";
import { chartTableProps } from "./chart-table-props.js";
import { ViewAsTable } from "./ViewAsTable.js";

const WIDTH = 200;
const HEIGHT = 30;
// The plot sits this far in from the svg's edge, so a line at the top or bottom keeps its stroke.
export const SPARKLINE_MARGIN = 2;

// The plot is the svg less its margins; no axes, no labels. The layout, the
// scale and the missing-data rule come from the chart core.
export function sparklineFrame(): LinesFrame {
  return { width: WIDTH - 2 * SPARKLINE_MARGIN, height: HEIGHT - 2 * SPARKLINE_MARGIN, yAxis: "none" };
}

interface AiCreditsSparklineProps {
  turns: Turn[];
}

// Every turn's credits as the sparkline's own figures (2 decimals), unknown
// turns as "unknown".
const twoDecimals: ValueFormatter = (value) => value.toFixed(2);

// The sparkline with its "View as table" switch.
export function AiCreditsSparkline({ turns }: AiCreditsSparklineProps) {
  return <SparklineChart model={aiCreditsLineModel(turns)} format={twoDecimals} />;
}

// The accessible name says what a sighted reader sees: how many turns are unknown.
function chartName(model: LinesModel): string {
  const { unknownCount } = linesSummary(model);
  return unknownCount === 0 ? "AI Credits sparkline" : `AI Credits sparkline, ${unknownCount} ${unknownCount === 1 ? "turn" : "turns"} ${UNKNOWN_TEXT}`;
}

const at = (value: number) => Number(value.toFixed(3));
const drawn = (points: readonly LinePoint[]) => points.flatMap((point) => (point.kind === "unknown" ? [] : [point]));

// A thin renderer of the lines model in a compact frame: a path per run of
// known turns, a dot for a lone turn, a dashed band where turns are unknown
// (the line breaks there) and a hollow ring on a partly known point.
export function SparklineChart({ model, format }: { model: LinesModel; format: ValueFormatter }) {
  const layout = layoutLines(model, sparklineFrame());
  const series = layout.series[0]!;
  const table = chartTableProps(toTable(model, format));

  if (series.last === null) {
    return (
      <ViewAsTable table={table}>
        <svg role="img" aria-label="AI Credits sparkline: not enough data" width={WIDTH} height={HEIGHT}>
          <text data-testid="ai-credits-sparkline-empty" x={SPARKLINE_MARGIN} y={HEIGHT / 2} fill="var(--color-text-muted)">
            not enough credit data
          </text>
        </svg>
      </ViewAsTable>
    );
  }

  const m = SPARKLINE_MARGIN;
  return (
    <ViewAsTable table={table}>
      <svg role="img" aria-label={chartName(model)} data-chart={model.kind} data-compact="" width={WIDTH} height={HEIGHT}>
        {layout.gaps.map((gap) => (
          <g key={gap.keys[0]} data-unknown="">
            <title>{gap.label}</title>
            <rect x={m + gap.rect.x} y={m + gap.rect.y} width={gap.rect.width} height={gap.rect.height} className="cost-gap-band" />
          </g>
        ))}
        {series.runs.map((run) =>
          run.dot ? (
            <circle key={run.from} data-dot="" cx={m + at(run.points[0]!.x)} cy={m + at(run.points[0]!.y)} r={1.5} fill="var(--color-series-1)" />
          ) : (
            <path
              key={run.from}
              data-testid="ai-credits-sparkline-path"
              d={run.points.map((point, index) => `${index === 0 ? "M" : "L"}${at(m + point.x)},${at(m + point.y)}`).join("")}
              fill="none"
              stroke="var(--color-series-1)"
              strokeWidth={1.5}
            />
          ),
        )}
        {drawn(series.points).flatMap((point) =>
          point.kind === "partial" ? [<circle key={point.id} data-partial={point.id} cx={m + at(point.x)} cy={m + at(point.y)} r={3} className="cost-partial-point" stroke="var(--color-series-1)" />] : [],
        )}
      </svg>
    </ViewAsTable>
  );
}
