// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useId } from "react";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import {
  columnsOverTimeSummary,
  layoutColumnsOverTime,
  toTable,
  UNKNOWN_TEXT,
  type ColumnsFrame,
  type ColumnsOverTimeModel,
  type ValueFormatter,
} from "@agent-cost-analyzer/charts-core";
import { useContainerWidth } from "../lib/use-container-width.js";
import { chartTableProps } from "./chart-table-props.js";
import { roundedTopRectPath } from "./chart-parts.js";
import { ViewAsTable } from "./ViewAsTable.js";

interface TrendColumnsProps {
  // What to draw: built by the caller from the domain's figures with the
  // charts-core datum constructors, so a day with no known figure is an
  // unknown period, never left out and never 0.
  model: ColumnsOverTimeModel;
  format: ValueFormatter;
  selectedKeys?: readonly string[];
  onSelect?: (key: string, additive: boolean) => void;
  emptyText?: string;
  // Shown on the toolbar row beside "View as table".
  kicker?: ReactNode;
}

const HEIGHT = 120;
export const TREND_MARGIN = { top: 10, right: 8, bottom: 24, left: 40 };
// Below MIN_STEP columns scroll (.chart-scroll) rather than squeeze; above
// it the step grows to fill the panel so two days are not a 100px sliver.
const FALLBACK_STEP = 26;
const MIN_STEP = 14;
const MAX_BAR = 24;
const BAR_INSET = 6;
const MAX_X_LABELS = 20;
// .chart-axis-text is 10px with tabular figures: about 6px a character,
// plus a gap so neighbouring labels never touch.
const LABEL_CHAR_WIDTH = 6;
const LABEL_GAP = 6;
// An identity colour, not the accent: the accent is the button background,
// black like the page in High Contrast (step 10.17 G7, check 1.8).
const COLOR = "var(--color-series-1)";

// The frame the chart is laid out in: the measured panel width (unmeasured,
// meaning no ResizeObserver or first paint, keeps the fixed step), today's
// step, bar and label limits. The scale, ticks and every missing-data rule
// come from the core's layout.
export function trendFrame(containerWidth: number | undefined, model: ColumnsOverTimeModel): ColumnsFrame {
  const count = model.columns.length;
  const widest = Math.max(0, ...model.columns.map(({ period }) => period.label.length));
  return {
    width: containerWidth === undefined ? Math.max(1, count) * FALLBACK_STEP : Math.max(1, containerWidth - TREND_MARGIN.left - TREND_MARGIN.right),
    height: HEIGHT - TREND_MARGIN.top - TREND_MARGIN.bottom,
    minStep: MIN_STEP,
    bar: { fraction: 1, inset: BAR_INSET, max: MAX_BAR },
    labels: { width: widest * LABEL_CHAR_WIDTH + LABEL_GAP, maxLabels: MAX_X_LABELS },
  };
}

// The accessible name says what a sighted reader sees: how many periods
// are unknown.
function chartName(model: ColumnsOverTimeModel): string {
  const { unknownCount } = columnsOverTimeSummary(model);
  if (unknownCount === 0) return model.title;
  const noun = model.periodLabel.toLowerCase();
  return `${model.title}, ${unknownCount} ${unknownCount === 1 ? noun : `${noun}s`} ${UNKNOWN_TEXT}`;
}

// One measure over time as columns: click (Ctrl/⌘ to add) selects a column
// — a selection surface like a QlikView chart — plus "View as table". A
// thin renderer: the layout and the table come from the chart core.
export function TrendColumns({ model, format, selectedKeys = [], onSelect, emptyText, kicker }: TrendColumnsProps) {
  // Hooks run before the empty-state return to keep their order stable.
  const [scrollRef, containerWidth] = useContainerWidth<HTMLDivElement>();
  const hatchId = `${useId().replace(/:/g, "")}-hatch`;
  if (model.columns.length === 0) {
    return (
      <>
        {kicker !== undefined && <div className="card-kicker">{kicker}</div>}
        <p className="text-muted chart-empty">{emptyText ?? "No data."}</p>
      </>
    );
  }
  const layout = layoutColumnsOverTime(model, trendFrame(containerWidth, model));
  const table = toTable(model, format);
  const { left, right, top } = TREND_MARGIN;
  const width = left + right + layout.width;
  const plotBottom = top + layout.baselineY;
  const labelAt = new Map(layout.axisLabels.map((label) => [label.index, label.label]));
  const describe = (index: number) => {
    const row = table.rows[index]!;
    const [value, ...rest] = row.cells;
    const extra = rest.map((cell) => cell.text).filter((text) => text !== "").join("; ");
    return `${row.header}: ${value!.text}${extra === "" ? "" : ` (${extra})`}`;
  };
  const wordWidth = UNKNOWN_TEXT.length * LABEL_CHAR_WIDTH;

  return (
    <ViewAsTable kicker={kicker} table={chartTableProps(table)}>
      <div className="chart-scroll" ref={scrollRef}>
        <svg role="group" aria-label={chartName(model)} data-chart={layout.kind} width={width} height={HEIGHT} className="chart-svg">
          <defs>
            <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="var(--color-bg)" />
              <line x1="0" y1="0" x2="0" y2="6" stroke={COLOR} strokeWidth="2" />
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
          {layout.gaps.map((gap) => {
            // The word sits in the margin above the run, kept inside the plot's sides.
            const center = left + gap.rect.x + gap.rect.width / 2;
            const x = Math.min(Math.max(center, left + wordWidth / 2), left + layout.width - wordWidth / 2);
            return (
              <g key={gap.keys[0]} data-unknown="">
                <rect x={left + gap.rect.x} y={top + gap.rect.y} width={gap.rect.width} height={gap.rect.height} className="cost-gap-band" />
                <text x={x} y={top - 2} textAnchor="middle" className="chart-axis-text">
                  {gap.label}
                </text>
              </g>
            );
          })}
          {layout.slots.map((slot, index) => {
            const selected = selectedKeys.includes(slot.key);
            const select = (event: MouseEvent | KeyboardEvent) => onSelect?.(slot.key, event.ctrlKey || event.metaKey);
            const label = labelAt.get(index);
            return (
              <g
                key={slot.key}
                role="button"
                tabIndex={0}
                aria-label={describe(index)}
                aria-pressed={selected}
                className="chart-column"
                onClick={select}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    select(event);
                  }
                }}
              >
                <rect
                  x={left + slot.band.x + 1}
                  y={top + slot.band.y}
                  width={slot.band.width - 2}
                  height={slot.band.height}
                  className={selected ? "chart-band chart-band--selected" : "chart-band"}
                />
                {slot.kind !== "unknown" && slot.bar.height > 0 && (
                  <path d={roundedTopRectPath(left + slot.bar.x, top + slot.bar.y, slot.bar.width, slot.bar.height, 4)} fill={COLOR} data-bar={slot.key} />
                )}
                {slot.kind === "partial" && (
                  <rect
                    data-partial={slot.key}
                    x={left + slot.remainder.x}
                    y={top + slot.remainder.y}
                    width={slot.remainder.width}
                    height={slot.remainder.height}
                    fill={`url(#${hatchId})`}
                    stroke={COLOR}
                    strokeWidth={1}
                  />
                )}
                {label !== undefined && (
                  <text x={left + slot.band.x + slot.band.width / 2} y={plotBottom + 15} textAnchor="middle" className="chart-axis-text">
                    {label}
                  </text>
                )}
              </g>
            );
          })}
          <line x1={left} x2={width - right} y1={plotBottom} y2={plotBottom} className="chart-baseline" />
        </svg>
      </div>
    </ViewAsTable>
  );
}
