// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ReactNode } from "react";
import { barsSummary, layoutBars, toTable, UNKNOWN_TEXT, type BarsFrame, type BarsModel, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import { chartTableProps } from "./chart-table-props.js";
import { activateOnEnterOrSpace, ChartLegend, patternFillStyle, patternFor, type LegendItem, type SeriesPattern } from "./chart-parts.js";
import { ViewAsTable } from "./ViewAsTable.js";

interface HorizontalBarsProps {
  // What to draw: built by the caller from the domain's figures with the
  // charts-core datum constructors, so a row with no known figure is an
  // unknown row, never a 0-length bar.
  model: BarsModel;
  // How each series looks (color, pattern, icon), by the model's series keys.
  series: LegendItem[];
  // How a value reads (bar tip, accessible name, table).
  format: ValueFormatter;
  // A row's own color, over its series' (an identity color per group, stable
  // under filtering). Its legend is `legend`, not the series.
  rowColors?: Readonly<Record<string, string>>;
  // A row's own pattern, parallel to rowColors, so groups differ by more than
  // color (WCAG 1.4.1). A row without one uses its series' pattern.
  rowPatterns?: Readonly<Record<string, SeriesPattern>>;
  legend?: readonly LegendItem[];
  // Whether a row's accessible name lists its parts after the total; default
  // true. A chart of one series per row says the total alone.
  partsInName?: boolean;
  selectedKey?: string;
  onSelect?: (key: string) => void;
  emptyText?: string;
  // Shown on the toolbar row beside "View as table".
  kicker?: ReactNode;
}

// The frame the bars are laid out in: percent units across the track (the
// bars are HTML, so the layout's x and width are written as percents), a
// 24-high row with today's 12-high segments, and an axis that spans at least
// 1 as today's bars do. Scale and missing-data rules come from the core.
export function barsFrame(): BarsFrame {
  return { width: 100, rowHeight: 24, barHeight: 12, axis: "none", minTop: 1, capWidth: 4, gapWidth: 8 };
}

// A percent of the track, without the noise of binary arithmetic.
const percent = (value: number): string => `${Number(value.toFixed(4))}%`;
const box = (rect: { x: number; y: number; width: number; height: number }): string => `${rect.x} ${rect.y} ${rect.width} ${rect.height}`;

// The accessible name says what a sighted reader sees: how many rows are unknown.
function chartName(model: BarsModel): string {
  const { unknownCount } = barsSummary(model);
  return unknownCount === 0 ? model.title : `${model.title}, ${unknownCount} ${unknownCount === 1 ? "row" : "rows"} ${UNKNOWN_TEXT}`;
}

// Ranked horizontal bars (magnitude by category): one shared scale, value
// at the bar tip, segments separated by a 2px surface gap. HTML rather than
// SVG so long labels truncate with a native title instead of colliding. A
// thin renderer: the layout and the table come from the chart core.
export function HorizontalBars({ model, series: plainSeries, format, rowColors, rowPatterns, legend: legendItems, partsInName = true, selectedKey, onSelect, emptyText, kicker }: HorizontalBarsProps) {
  // Stacked series differ by a fill pattern as well as colour (check 1.8); a
  // lone series stays solid, and a series may name its own (a status keeps its
  // pattern in every chart).
  const series = plainSeries.map((s, index) => ({ ...s, pattern: s.pattern ?? (plainSeries.length > 1 ? patternFor(index) : "solid") }));
  const styleOf = (key: string) => series.find((s) => s.id === key)!;
  const legend = legendItems !== undefined ? <ChartLegend items={[...legendItems]} /> : series.length > 1 ? <ChartLegend items={series} /> : undefined;

  return (
    <div role="group" aria-label={chartName(model)} data-chart={model.kind}>
      {model.rows.length === 0 ? (
        // Nothing to key a legend to, so the empty state is one muted line.
        <>
          {kicker !== undefined && <div className="card-kicker">{kicker}</div>}
          <p className="text-muted chart-empty">{emptyText ?? "No data."}</p>
        </>
      ) : (
        <Rows model={model} format={format} legend={legend} partsInName={partsInName} {...(rowColors === undefined ? {} : { rowColors })} {...(rowPatterns === undefined ? {} : { rowPatterns })} {...(selectedKey === undefined ? {} : { selectedKey })} {...(onSelect === undefined ? {} : { onSelect })} {...(kicker === undefined ? {} : { kicker })} styleOf={styleOf} />
      )}
    </div>
  );
}

function Rows({
  model,
  format,
  legend,
  kicker,
  selectedKey,
  onSelect,
  rowColors,
  rowPatterns,
  partsInName,
  styleOf,
}: Pick<HorizontalBarsProps, "model" | "format" | "kicker" | "selectedKey" | "onSelect" | "rowColors" | "rowPatterns"> & { partsInName: boolean; legend: ReactNode; styleOf: (key: string) => LegendItem & { pattern: NonNullable<LegendItem["pattern"]> } }) {
  const layout = layoutBars(model, barsFrame());
  const table = chartTableProps(toTable(model, format));
  return (
    <ViewAsTable table={table} legend={legend} kicker={kicker}>
      <div className="hbars">
        {layout.slots.map((slot, index) => {
          const row = model.rows[index]!;
          const selected = slot.key === selectedKey;
          const select = () => onSelect?.(slot.key);
          // Starts with the visible text, label then total (WCAG 2.5.3); the
          // parts follow unless the only one is the row itself.
          const present = row.parts.flatMap((part) => (part.datum.kind === "unknown" ? [] : [{ label: model.series.find((s) => s.key === part.series)!.label, value: part.datum.value }]));
          const parts = !partsInName || (present.length === 1 && present[0]!.label === row.label) ? "" : `: ${present.map((p) => `${format(p.value)} ${p.label}`).join(", ")}`;
          const label = slot.kind === "unknown" ? `${row.label} ${UNKNOWN_TEXT}` : `${row.label} ${format(slot.value)}${parts}`;
          return (
            <div
              key={slot.key}
              role="button"
              tabIndex={0}
              aria-label={label}
              aria-pressed={selected}
              title={label}
              className={selected ? "hbar-row hbar-row--selected" : "hbar-row"}
              onClick={select}
              onKeyDown={activateOnEnterOrSpace(select)}
            >
              <span className="hbar-label truncate">{row.label}</span>{" "}
              <span className="hbar-track">
                {slot.kind === "unknown" ? (
                  <span data-unknown="" data-box={box(slot.gap)} className="hbar-unknown">
                    <span className="hbar-gap" aria-hidden="true" style={{ width: percent(slot.gap.width) }} /> {UNKNOWN_TEXT}
                  </span>
                ) : (
                  <>
                    {slot.segments.map((segment) => (
                      <span
                        key={segment.series}
                        data-segment={segment.series}
                        data-bar={slot.key}
                        className="hbar-segment"
                        style={{ width: percent(segment.rect.width), ...patternFillStyle(rowColors?.[slot.key] ?? styleOf(segment.series).color, rowPatterns?.[slot.key] ?? styleOf(segment.series).pattern) }}
                      />
                    ))}
                    {slot.kind === "partial" && <span data-partial={slot.key} className="hbar-remainder" aria-hidden="true" style={{ width: percent(slot.remainder.width) }} />}{" "}
                    <span className="hbar-value" data-number="">
                      {format(slot.value)}
                    </span>
                  </>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </ViewAsTable>
  );
}
