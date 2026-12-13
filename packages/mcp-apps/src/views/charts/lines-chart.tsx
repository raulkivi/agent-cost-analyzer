// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { layoutLines, scaleKit, UNKNOWN_TEXT, type DrawnPoint, type LineGapMarker, type LinesFrame, type LinesLayout, type LinesModel, type SeriesLayout, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import { useId } from "react";

// A thin renderer of the chart core's lines model for the chat views: it
// paints the layout (lines, dots and diamonds, gap bands, ticks, period
// labels, direct labels) and owns no scale, tick, label-thinning or
// missing-data rule. A series is a solid line with dots unless its style says
// dashed with diamonds, so two series differ without color.

export interface LineStyle {
  readonly dashed: boolean;
  readonly mark: "dot" | "diamond";
  // The series group's class and its direct label's, for the series color.
  readonly className?: string;
  readonly labelClassName?: string;
}

export interface LinesSpec {
  // The svg's view box.
  readonly width: number;
  readonly height: number;
  // The plot: its left edge and top, and the baseline's y. The right edge sits 4 units in from the view box.
  readonly left: number;
  readonly top: number;
  readonly base: number;
  // The axis labels sit this far left of the plot.
  readonly tickGap: number;
  // Where the period labels and the axis caption sit, and the room one label needs.
  readonly labelY: number;
  readonly labelWidth: number;
  readonly captionY: number;
  // Written at the right end of the view box, under the period labels ("turn").
  readonly caption: string;
  readonly frame: Omit<LinesFrame, "width" | "height">;
}

const RIGHT = 4;
const DOT = 2.3;
const DIAMOND = 3.4;

export const linesPlotOf = (spec: LinesSpec) => ({ width: spec.width - spec.left - RIGHT, height: spec.base - spec.top });

export function linesLayoutFor(model: LinesModel, spec: LinesSpec): LinesLayout {
  return layoutLines(model, { ...spec.frame, ...linesPlotOf(spec) });
}

interface LinesChartProps {
  model: LinesModel;
  // The axis ticks' text; the table's own formatter is the caller's business.
  tickFormat: ValueFormatter;
  spec: LinesSpec;
  styleOf: (seriesKey: string) => LineStyle;
  // The accessible name: role="img" hides the titles, so it carries the figures.
  name: string;
  // One point's tooltip, and one gap band's, in the chart's own words.
  pointTitle: (series: SeriesLayout, point: DrawnPoint) => string;
  gapTitle: (gap: LineGapMarker) => string;
}

const fixed = (value: number) => Number(value.toFixed(3));

export function LinesChart({ model, tickFormat, spec, styleOf, name, pointTitle, gapTitle }: LinesChartProps) {
  const hatchId = `hatch-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const layout = linesLayoutFor(model, spec);
  const { left, top, base } = spec;
  const count = model.periods.length;
  const step = count > 1 ? layout.width / (count - 1) : 0;
  const labeled = scaleKit.thinLabels({ count, step: Math.max(step, 1), labelWidth: spec.labelWidth, keepLast: true });
  const lasts = layout.series.flatMap((series) => (series.last === null ? [] : [{ series, last: series.last }]));
  // Direct labels sit at each line's last point: the highest line's above it, the others below, so they never cross.
  const highest = lasts.reduce<DrawnPoint | null>((best, { last }) => (best === null || last.value > best.value ? last : best), null);
  const labelY = (last: DrawnPoint) => Math.min(base - 3, Math.max(top - 2, top + last.y + (last === highest ? -8 : 15)));
  return (
    <svg className="view-chart" role="img" aria-label={name} data-chart={model.kind} viewBox={`0 0 ${spec.width} ${spec.height}`} width="100%">
      <defs>
        <pattern id={hatchId} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="2.5" y1="0" x2="2.5" y2="5" stroke="var(--color-text-muted)" strokeWidth="1.4" />
        </pattern>
      </defs>
      <line x1={left} x2={spec.width - RIGHT} y1={base} y2={base} stroke="var(--color-border-hairline)" />
      {layout.ticks.map((tick) => (
        <text key={tick.value} data-number="" x={left - spec.tickGap} y={fixed(top + tick.y + 3)} textAnchor="end" className="view-chart-axis">
          {tickFormat(tick.value)}
        </text>
      ))}
      {layout.gaps.map((gap) => (
        <g key={`${gap.series}:${gap.keys[0]}`} data-unknown="" data-series-gap={gap.series}>
          <rect x={fixed(left + gap.rect.x)} y={fixed(top + gap.rect.y)} width={fixed(gap.rect.width)} height={fixed(gap.rect.height)} fill={`url(#${hatchId})`}>
            <title>{gapTitle(gap)}</title>
          </rect>
          <text x={fixed(left + gap.rect.x + gap.rect.width / 2)} y={fixed(top - 2)} textAnchor="middle" className="view-chart-axis">
            {UNKNOWN_TEXT}
          </text>
        </g>
      ))}
      {layout.series.map((series) => {
        const style = styleOf(series.key);
        const place = (point: DrawnPoint) => ({ x: fixed(left + point.x), y: fixed(top + point.y) });
        return (
          <g key={series.key} data-series={series.key} className={style.className}>
            {series.runs.map((run) => (
              <g key={run.from}>
                {!run.dot && <polyline points={run.points.map((point) => `${place(point).x},${place(point).y}`).join(" ")} fill="none" strokeWidth="1.8" strokeDasharray={style.dashed ? "5 3" : undefined} />}
                {run.points.map((point) => {
                  const { x, y } = place(point);
                  // A partial point is hollow: its figure covers only some of the period.
                  const partial = point.kind === "partial" ? { "data-partial": point.id, fill: "var(--color-bg, transparent)" } : {};
                  return style.mark === "dot" ? (
                    <circle key={point.id} cx={x} cy={y} r={DOT} {...partial}>
                      <title>{pointTitle(series, point)}</title>
                    </circle>
                  ) : (
                    <path key={point.id} d={`M${x} ${fixed(y - DIAMOND)}l${DIAMOND} ${DIAMOND}-${DIAMOND} ${DIAMOND}-${DIAMOND}-${DIAMOND}z`} strokeWidth="1.3" {...partial}>
                      <title>{pointTitle(series, point)}</title>
                    </path>
                  );
                })}
              </g>
            ))}
          </g>
        );
      })}
      {lasts.map(({ series, last }) => (
        <text key={series.key} x={fixed(left + last.x)} y={fixed(labelY(last))} textAnchor="end" className={`view-chart-axis ${styleOf(series.key).labelClassName ?? ""}`.trim()} data-direct-label={series.key}>
          {series.label}
        </text>
      ))}
      {labeled.map((index) => (
        <text key={model.periods[index]!.key} x={fixed(left + (count > 1 ? index * step : layout.width / 2))} y={spec.labelY} textAnchor="middle" className="view-chart-axis">
          {model.periods[index]!.label}
        </text>
      ))}
      <text x={spec.width - RIGHT} y={spec.captionY} textAnchor="end" className="view-chart-axis">
        {spec.caption}
      </text>
    </svg>
  );
}
