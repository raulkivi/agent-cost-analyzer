// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { layoutColumnsOverTime, toTable, type ColumnsFrame, type ColumnsOverTimeModel, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import { STATUS_META, type ChartedStatus } from "../lib/audit-format.js";
import { chartTableProps } from "./chart-table-props.js";
import { activateOnEnterOrSpace, ChartLegend, DATA_END_RADIUS, patternFillStyle, roundedTopRectPath, SeriesPatternDef } from "./chart-parts.js";
import { axisLabelRoom, ColumnGaps, columnsChartName } from "./column-marks.js";
import { ViewAsTable } from "./ViewAsTable.js";

interface StackedColumnsProps {
  // What to draw: stacked columns whose series keys are tool-call statuses,
  // built by the caller (lib/outcome-columns-model.ts).
  model: ColumnsOverTimeModel;
  format: ValueFormatter;
  selectedKey?: string;
  onSelect?: (key: string) => void;
  emptyText?: string;
  // Said under the chart: what it leaves out.
  note?: ReactNode;
}

const HEIGHT = 170;
export const STACKED_MARGIN = { top: 10, right: 8, bottom: 24, left: 34 };
const STEP = 28; // px per column; bars stay ≤ 20px so the band's leftover is air
const MAX_BAR = 20;
const BAR_INSET = STEP - MAX_BAR;
const GAP = 2; // surface gap between stacked segments
const MAX_X_LABELS = 24;
// A partly known column's remainder is hatched in a neutral color: it
// belongs to no status.
const REMAINDER = "var(--color-text-muted)";

// The frame the chart is laid out in: today's fixed step, bar and label
// limits. The scale, the ticks, the stacking and every missing-data rule
// come from the core's layout.
export function stackedFrame(model: ColumnsOverTimeModel): ColumnsFrame {
  return {
    width: Math.max(1, model.columns.length) * STEP,
    height: HEIGHT - STACKED_MARGIN.top - STACKED_MARGIN.bottom,
    minStep: STEP,
    bar: { fraction: 1, inset: BAR_INSET, max: MAX_BAR },
    labels: { width: axisLabelRoom(model.columns.map(({ period }) => period.label)), maxLabels: MAX_X_LABELS },
  };
}

const metaOf = (series: string) => STATUS_META[series as ChartedStatus];

// Per-turn (or per-day) tool-call outcomes as stacked columns: one shared
// count axis, status-coloured segments separated by a 2px surface gap,
// hover/focus tooltip, click/Enter to select, and "View as table" carrying
// the same numbers for anyone who can't use the chart. A thin renderer: the
// layout and the table come from the chart core.
export function StackedColumns({ model, format, selectedKey, onSelect, emptyText, note }: StackedColumnsProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const patternBase = useId().replace(/:/g, "");
  const tooltipId = `${patternBase}-tooltip`;

  if (model.columns.length === 0) {
    return <p className="text-muted chart-empty">{emptyText ?? "No data."}</p>;
  }

  const layout = layoutColumnsOverTime(model, stackedFrame(model));
  const table = toTable(model, format);
  const { left, right, top } = STACKED_MARGIN;
  const width = Math.max(320, left + layout.width + right);
  const plotBottom = top + layout.baselineY;
  const labelAt = new Set(layout.axisLabels.map((label) => label.index));
  const noun = model.periodLabel;
  const segmentsOf = (index: number) => {
    const slot = layout.slots[index]!;
    return slot.kind === "unknown" ? [] : (slot.segments ?? []);
  };
  const presentSeries = model.series.filter((series) => layout.slots.some((_, index) => segmentsOf(index).some((segment) => segment.series === series.key)));
  const labelOf = (key: string) => model.series.find((series) => series.key === key)!.label;
  const summary = (index: number) => {
    const parts = segmentsOf(index).map((segment) => `${format(segment.value)} ${labelOf(segment.series).toLowerCase()}`);
    return `${noun} ${model.columns[index]!.period.label}: ${parts.length > 0 ? parts.join(", ") : "no tool calls"}`;
  };
  const hoveredIndex = model.columns.findIndex(({ period }) => period.key === hoveredKey);
  const hovered = hoveredIndex < 0 ? null : model.columns[hoveredIndex]!;

  return (
    <ViewAsTable table={chartTableProps(table)} legend={<ChartLegend items={presentSeries.map((series) => ({ id: series.key, ...metaOf(series.key) }))} />}>
      <div className="chart-scroll">
        <div style={{ position: "relative", width }}>
          <svg role="group" aria-label={columnsChartName(model)} data-chart={layout.kind} width={width} height={HEIGHT} className="chart-svg">
            <defs>
              {model.series.map((series) => {
                const { pattern, color } = metaOf(series.key);
                return pattern === "solid" ? null : <SeriesPatternDef key={series.key} id={`${patternBase}-${series.key}`} color={color} pattern={pattern} />;
              })}
              <pattern id={`${patternBase}-remainder`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill="var(--color-bg)" />
                <line x1="0" y1="0" x2="0" y2="6" stroke={REMAINDER} strokeWidth="2" />
              </pattern>
            </defs>
            {layout.ticks.map((tick) => (
              <g key={tick.value}>
                <line x1={left} x2={width - right} y1={top + tick.y} y2={top + tick.y} className="chart-grid" />
                <text x={left - 6} y={top + tick.y} dy="0.32em" textAnchor="end" className="chart-axis-text" data-number="">
                  {format(tick.value)}
                </text>
              </g>
            ))}
            <ColumnGaps layout={layout} left={left} top={top} />
            {layout.slots.map((slot, index) => {
              const selected = slot.key === selectedKey;
              const select = () => onSelect?.(slot.key);
              const segments = segmentsOf(index);
              return (
                <g
                  key={slot.key}
                  data-column={slot.key}
                  role="button"
                  tabIndex={0}
                  aria-label={summary(index)}
                  aria-pressed={selected}
                  className="chart-column"
                  onClick={select}
                  aria-describedby={hoveredKey === slot.key ? tooltipId : undefined}
                  onKeyDown={(event) => {
                    // Escape closes the tooltip and stays with the chart; with none open it goes on to the page.
                    if (event.key === "Escape" && hoveredKey !== null) {
                      event.preventDefault();
                      event.stopPropagation();
                      setHoveredKey(null);
                      return;
                    }
                    activateOnEnterOrSpace(select)(event);
                  }}
                  onMouseEnter={() => setHoveredKey(slot.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onFocus={() => setHoveredKey(slot.key)}
                  onBlur={() => setHoveredKey(null)}
                >
                  <rect x={left + slot.band.x + 1} y={top + slot.band.y} width={slot.band.width - 2} height={slot.band.height} className={selected ? "chart-band chart-band--selected" : "chart-band"} />
                  {segments.map((segment, segmentIndex) => {
                    const isTop = segmentIndex === segments.length - 1;
                    const height = Math.max(1, segment.rect.height - (segmentIndex > 0 ? GAP : 0));
                    const { pattern, color } = metaOf(segment.series);
                    return (
                      <path
                        key={segment.series}
                        data-status={segment.series}
                        data-bar={slot.key}
                        d={roundedTopRectPath(left + segment.rect.x, top + segment.rect.y, segment.rect.width, height, isTop ? DATA_END_RADIUS : 0)}
                        fill={pattern === "solid" ? color : `url(#${patternBase}-${segment.series})`}
                      />
                    );
                  })}
                  {slot.kind === "partial" && (
                    <rect
                      data-partial={slot.key}
                      x={left + slot.remainder.x}
                      y={top + slot.remainder.y}
                      width={slot.remainder.width}
                      height={slot.remainder.height}
                      fill={`url(#${patternBase}-remainder)`}
                      stroke={REMAINDER}
                      strokeWidth={1}
                    />
                  )}
                  {labelAt.has(index) && (
                    <text x={left + slot.band.x + slot.band.width / 2} y={plotBottom + 15} textAnchor="middle" className="chart-axis-text">
                      {model.columns[index]!.period.label}
                    </text>
                  )}
                </g>
              );
            })}
            <line x1={left} x2={width - right} y1={plotBottom} y2={plotBottom} className="chart-baseline" />
          </svg>
          {hovered && (
            <div id={tooltipId} role="tooltip" className="chart-tooltip" style={{ left: Math.min(left + layout.slots[hoveredIndex]!.band.x + layout.slots[hoveredIndex]!.band.width, width - 150), top }}>
              <div className="chart-tooltip-title">
                {noun} {hovered.period.label}
              </div>
              {segmentsOf(hoveredIndex).map((segment) => (
                <div key={segment.series} className="chart-tooltip-row">
                  <span className="chart-legend-swatch" style={patternFillStyle(metaOf(segment.series).color, metaOf(segment.series).pattern)} aria-hidden="true" />
                  <span>{labelOf(segment.series)}</span>
                  <strong>{format(segment.value)}</strong>
                </div>
              ))}
              {segmentsOf(hoveredIndex).length === 0 && <div className="text-muted">No tool calls</div>}
              <div className="chart-tooltip-foot">Tool calls by outcome</div>
            </div>
          )}
        </div>
      </div>
      {note}
    </ViewAsTable>
  );
}
