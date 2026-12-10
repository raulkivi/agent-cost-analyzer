// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useId, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import { scaleLinear } from "d3-scale";
import { columnsOverTimeSummary, coverageText, layoutColumnsOverTime, layoutLines, linesSummary, sharedTop, smallMultiplePanels, sumOf, toTable, UNKNOWN_TEXT, type ColumnsFrame, type ColumnsOverTimeModel, type GapMarker, type LinesFrame, type LinesModel, type SmallMultiplesModel, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import { channelLabel, type CostBucket } from "@agent-cost-analyzer/domain";
import { coverageNote, formatUnitPrice } from "../lib/cost/cost-format.js";
import { changeSentence, channelsOf, markerKey, observedSentence, tokenTypeLabel } from "../lib/cost/cost-time-model.js";
import { bucketLongLabel, longDate } from "../lib/cost/date-ranges.js";
import type { ChartLine, ChartPoint, PriceMarkerGroup } from "../lib/cost/series-model.js";
import { useContainerWidth } from "../lib/use-container-width.js";
import { chartTableProps } from "./chart-table-props.js";
import { ChartLegend, roundedTopRectPath } from "./chart-parts.js";
import type { ChartDataRow } from "./ChartDataTable.js";
import { ViewAsTable } from "./ViewAsTable.js";

// Phase 15 step 15.9 (plan §11.2, dataviz): cost per bucket over time. One
// series as columns, two to four as lines with a legend and a direct label
// at each line's end; small multiples reuse it compact. One y-axis only. A
// bucket with turns but no known cost is a gap with a visible "unknown"
// band, never a 0 (constraint 6); a partly covered column has a hatched cap.
// Documented price changes are a hairline plus a focusable tag whose tooltip
// gives the old and new unit prices and the source. The plot takes focus:
// arrows move a crosshair whose tooltip lists every series; "View as table"
// shows the same figures, price changes in rows of their own.

interface CostTimeChartProps {
  ariaLabel: string;
  lines: ChartLine[];
  bucket: CostBucket;
  format: (value: number) => string;
  formatTick: (value: number) => string;
  // The figures' unit, in the table's column headers ("AI Credits").
  unitLabel: string;
  markers?: PriceMarkerGroup[];
  // A shared y-scale (small multiples' "Shared scale").
  yMax?: number;
  // A reference line (the indexed chart's 100).
  reference?: number;
  compact?: boolean;
  directLabels?: boolean;
  emptyText?: string;
}

const FALLBACK_WIDTH = 720;
const AXIS_WIDTH = 52;
const LABEL_WIDTH = 132;
const TAG_ROW_HEIGHT = 28;
const TAG_CHAR_WIDTH = 6.6;
const MIN_LABEL_GAP = 16;

function percentText(percent: number | null): string {
  if (percent === null) return "";
  if (percent === 0) return "0%";
  return `${percent > 0 ? "+" : "−"}${Math.abs(percent)}%`;
}

// The marker's accessible name: the whole change, not only the tag's text.
export function priceMarkerDescription(group: PriceMarkerGroup): string {
  if (group.observed) {
    return `Observed on ${longDate(group.date)}: ${group.modelId} on ${channelsOf(group)} ${observedSentence(group.observed)}. Inferred, not documented: check the price book.`;
  }
  return `Price change on ${longDate(group.date)}: ${group.modelId} on ${channelsOf(group)}, ${changeSentence(group)}. Documented.`;
}

function segments(points: readonly ChartPoint[]): number[][] {
  const result: number[][] = [];
  let current: number[] = [];
  points.forEach((point, index) => {
    if (point.value === null) {
      if (current.length > 0) result.push(current);
      current = [];
    } else {
      current.push(index);
    }
  });
  if (current.length > 0) result.push(current);
  return result;
}

function lastKnown(points: readonly ChartPoint[]): number {
  for (let index = points.length - 1; index >= 0; index -= 1) {
    if (points[index]!.value !== null) return index;
  }
  return -1;
}

// Tags left to right in as few rows as fit without overlapping.
function tagRows(groups: readonly { x: number; width: number }[]): number[] {
  const rowEnds: number[] = [];
  return groups.map((group) => {
    const row = rowEnds.findIndex((end) => end + 6 <= group.x);
    const chosen = row === -1 ? rowEnds.length : row;
    rowEnds[chosen] = group.x + group.width;
    return chosen;
  });
}

// Direct labels at each line's end, spread so they never overlap: pushed
// down where they crowd, then back up from the bottom if that overflows.
export function labelPositions(ys: readonly number[], top: number, bottom: number, gap = 2 * MIN_LABEL_GAP): number[] {
  const order = ys.map((y, index) => ({ y, index })).sort((a, b) => a.y - b.y);
  const placed = order.map((item) => Math.max(top, Math.min(bottom, item.y)));
  for (let index = 1; index < placed.length; index += 1) placed[index] = Math.max(placed[index]!, placed[index - 1]! + gap);
  for (let index = placed.length - 1; index >= 0; index -= 1) {
    const limit = index === placed.length - 1 ? bottom : placed[index + 1]! - gap;
    placed[index] = Math.min(placed[index]!, limit);
  }
  const result = new Array<number>(ys.length);
  order.forEach((item, position) => {
    result[item.index] = placed[position]!;
  });
  return result;
}

export function CostTimeChart({
  ariaLabel,
  lines,
  bucket,
  format,
  formatTick,
  unitLabel,
  markers = [],
  yMax,
  reference,
  compact = false,
  directLabels,
  emptyText,
}: CostTimeChartProps) {
  const [measure, measuredWidth] = useContainerWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const [openMarker, setOpenMarker] = useState<number | null>(null);
  const baseId = useId();
  const points = lines[0]?.points ?? [];

  if (lines.length === 0 || points.length === 0) {
    return <p className="text-muted chart-empty">{emptyText ?? "No data."}</p>;
  }

  const width = Math.max(240, measuredWidth || FALLBACK_WIDTH);
  const showDirectLabels = (directLabels ?? (lines.length >= 2 && lines.length <= 4)) && !compact && width >= 480;
  const height = compact ? 120 : 240;
  const margin = { top: compact ? 10 : 20, right: showDirectLabels ? LABEL_WIDTH : 12, bottom: 22, left: compact ? 40 : AXIS_WIDTH };
  const plotWidth = Math.max(40, width - margin.left - margin.right);
  const plotBottom = height - margin.bottom;
  const step = plotWidth / points.length;
  const xOf = (index: number) => margin.left + (index + 0.5) * step;
  const values = lines.flatMap((line) => line.points.map((point) => point.value ?? 0));
  const max = Math.max(yMax ?? 0, reference ?? 0, ...values);
  const y = scaleLinear()
    .domain([0, max > 0 ? max : 1])
    .nice()
    .range([plotBottom, margin.top]);
  const ticks = y.ticks(compact ? 2 : 4);
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(plotWidth / (compact ? 70 : 64)))));
  const gapIndexes = points.map((_, index) => index).filter((index) => lines.some((line) => line.points[index]!.turns > 0 && line.points[index]!.value === null));

  const markerPositions = markers.map((group) => {
    const index = points.findIndex((point) => point.start <= group.date && group.date <= point.end);
    if (index === -1) return null;
    const point = points[index]!;
    const days = (Date.parse(point.end) - Date.parse(point.start)) / 86_400_000 + 1;
    const offset = (Date.parse(group.date) - Date.parse(point.start)) / 86_400_000;
    return margin.left + (index + (offset + 0.5) / days) * step;
  });
  const placedMarkers = markers.flatMap((group, index) => (markerPositions[index] === null ? [] : [{ group, index, x: markerPositions[index]! }]));
  const tagWidths = placedMarkers.map(({ group }) => group.label.length * TAG_CHAR_WIDTH + 18);
  const tagLefts = placedMarkers.map(({ x }, index) => Math.max(0, Math.min(width - tagWidths[index]!, x - 4)));
  const rows = tagRows(placedMarkers.map((_, index) => ({ x: tagLefts[index]!, width: tagWidths[index]! })));
  const tagAreaHeight = compact || placedMarkers.length === 0 ? 0 : (Math.max(...rows) + 1) * TAG_ROW_HEIGHT;

  const describePoint = (index: number) => {
    const point = points[index]!;
    return { title: bucketLongLabel(point, bucket), coverage: coverageNote(sumCoverage(lines, index)) };
  };

  function moveTo(index: number) {
    setActive(Math.max(0, Math.min(points.length - 1, index)));
  }

  function onPlotKey(event: KeyboardEvent) {
    const keys: Record<string, () => void> = {
      ArrowRight: () => moveTo((active ?? -1) + 1),
      ArrowLeft: () => moveTo((active ?? 1) - 1),
      Home: () => moveTo(0),
      End: () => moveTo(points.length - 1),
      Escape: () => setActive(null),
    };
    const action = keys[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  }

  function onPointer(event: PointerEvent<SVGRectElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    moveTo(Math.floor(((event.clientX - box.left) / box.width) * points.length));
  }

  const endYs = lines.map((line) => {
    const index = lastKnown(line.points);
    return index === -1 ? plotBottom : y(line.points[index]!.value!);
  });
  const labelYs = labelPositions(endYs, margin.top + 6, plotBottom - 6);
  const patternId = `${baseId}-hatch`;
  const tooltipId = `${baseId}-tooltip`;

  const table = costChartTable({ ariaLabel, lines, bucket, format, unitLabel, markers });

  const legend = lines.length >= 2 ? <ChartLegend items={lines.map((line) => ({ id: line.key ?? "none", label: line.label, color: line.style.color }))} /> : undefined;
  const activeInfo = active === null ? null : describePoint(active);
  const tooltipLeft = active === null ? 0 : Math.max(0, Math.min(width - 220, xOf(active) + 12));

  const chart = (
    <div ref={measure} className="cost-chart" style={{ position: "relative" }}>
      {tagAreaHeight > 0 && (
        <div className="cost-chart-tags" style={{ position: "relative", height: tagAreaHeight }}>
          {placedMarkers.map(({ group, index }, position) => {
            const open = openMarker === index;
            const markerTooltipId = `${baseId}-marker-${index}`;
            return (
              <div key={`${group.kind ?? "documented"}-${group.date}-${group.modelId}`}>
                <button
                  type="button"
                  className="cost-marker-tag"
                  style={{ left: tagLefts[position], top: rows[position]! * TAG_ROW_HEIGHT }}
                  aria-describedby={open ? `${baseId}-marker-${index}-text ${markerTooltipId}` : `${baseId}-marker-${index}-text`}
                  onFocus={() => setOpenMarker(index)}
                  onBlur={() => setOpenMarker(null)}
                  onMouseEnter={() => setOpenMarker(index)}
                  onMouseLeave={() => setOpenMarker(null)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && open) {
                      event.preventDefault();
                      event.stopPropagation();
                      setOpenMarker(null);
                    }
                  }}
                >
                  {group.label}
                </button>
                <span id={`${baseId}-marker-${index}-text`} className="sr-only">
                  {priceMarkerDescription(group)}
                </span>
                {open &&
                  (group.observed ? (
                    <ObservedMarkerTooltip id={markerTooltipId} group={group} left={Math.min(tagLefts[position]!, Math.max(0, width - 320))} top={tagAreaHeight + 4} />
                  ) : (
                    <PriceMarkerTooltip id={markerTooltipId} group={group} left={Math.min(tagLefts[position]!, Math.max(0, width - 320))} top={tagAreaHeight + 4} />
                  ))}
              </div>
            );
          })}
        </div>
      )}
      <div
        className="cost-chart-plot"
        role="group"
        tabIndex={0}
        aria-label={`${ariaLabel}. Arrow keys read each ${bucket}.`}
        aria-describedby={activeInfo ? tooltipId : undefined}
        onFocus={() => setActive((current) => current ?? 0)}
        onBlur={() => setActive(null)}
        onKeyDown={onPlotKey}
      >
        <svg width={width} height={height} className="chart-svg" aria-hidden="true">
          <defs>
            <pattern id={patternId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="var(--color-bg)" />
              <line x1="0" y1="0" x2="0" y2="6" stroke={lines[0]!.style.color} strokeWidth="2" />
            </pattern>
          </defs>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={margin.left} x2={margin.left + plotWidth} y1={y(tick)} y2={y(tick)} className="chart-grid" />
              <text x={margin.left - 6} y={y(tick)} dy="0.32em" textAnchor="end" className="chart-axis-text">
                {formatTick(tick)}
              </text>
            </g>
          ))}
          {reference !== undefined && <line x1={margin.left} x2={margin.left + plotWidth} y1={y(reference)} y2={y(reference)} className="chart-baseline" />}
          {points.map((point, index) =>
            index % labelEvery === 0 ? (
              <text key={point.period} x={xOf(index)} y={plotBottom + 15} textAnchor="middle" className="chart-axis-text">
                {axisLabel(point, bucket)}
              </text>
            ) : null,
          )}
          {gapIndexes.map((index) => (
            <g key={points[index]!.period} data-gap={points[index]!.period}>
              <rect x={xOf(index) - Math.min(step, 28) / 2} y={margin.top} width={Math.min(step, 28)} height={plotBottom - margin.top} className="cost-gap-band" />
              {!compact && (
                <text x={xOf(index)} y={margin.top - 6} textAnchor="middle" className="chart-axis-text">
                  unknown
                </text>
              )}
            </g>
          ))}
          {placedMarkers.map(({ group, x }) => (
            <line
              key={`${group.kind ?? "documented"}-${group.date}-${group.modelId}`}
              data-marker={group.date}
              x1={x}
              x2={x}
              y1={margin.top}
              y2={plotBottom}
              className={group.observed ? "cost-marker-line-observed" : "cost-marker-line"}
            />
          ))}
          {lines.map((line) => (
                <g key={line.key ?? "none"} data-line={line.key ?? "none"}>
                  {segments(line.points).map((run) =>
                    run.length === 1 ? (
                      <circle key={run[0]} cx={xOf(run[0]!)} cy={y(line.points[run[0]!]!.value!)} r={3} fill={line.style.color} />
                    ) : (
                      <path
                        key={run[0]}
                        d={run.map((index, position) => `${position === 0 ? "M" : "L"}${xOf(index).toFixed(1)},${y(line.points[index]!.value!).toFixed(1)}`).join(" ")}
                        fill="none"
                        stroke={line.style.color}
                        strokeWidth={2}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        style={{ strokeDasharray: line.style.dash }}
                      />
                    ),
                  )}
                  {line.points.map((point, index) =>
                    point.partial && point.value !== null ? (
                      <circle key={point.period} cx={xOf(index)} cy={y(point.value)} r={4} className="cost-partial-point" stroke={line.style.color} />
                    ) : null,
                  )}
                  {lastKnown(line.points) !== -1 && (
                    <circle cx={xOf(lastKnown(line.points))} cy={y(line.points[lastKnown(line.points)]!.value!)} r={4} fill={line.style.color} className="cost-end-dot" />
                  )}
                </g>
          ))}
          {showDirectLabels &&
            lines.map((line, index) => {
              const last = lastKnown(line.points);
              return (
                <g key={line.key ?? "none"} data-direct-label>
                  <text x={margin.left + plotWidth + 10} y={labelYs[index]} className="cost-direct-label">
                    {truncate(line.label, 18)}
                  </text>
                  <text x={margin.left + plotWidth + 10} y={labelYs[index]! + 13} className="cost-direct-value">
                    {last === -1 ? "unknown" : format(line.points[last]!.value!)}
                  </text>
                </g>
              );
            })}
          <line x1={margin.left} x2={margin.left + plotWidth} y1={plotBottom} y2={plotBottom} className="chart-baseline" />
          {active !== null && <line x1={xOf(active)} x2={xOf(active)} y1={margin.top} y2={plotBottom} className="cost-crosshair" />}
          <rect
            x={margin.left}
            y={margin.top}
            width={plotWidth}
            height={plotBottom - margin.top}
            fill="transparent"
            onPointerMove={onPointer}
            onPointerLeave={() => setActive(null)}
          />
        </svg>
        {activeInfo && active !== null && (
          <div id={tooltipId} role="tooltip" className="chart-tooltip cost-tooltip" style={{ left: tooltipLeft, top: tagAreaHeight + margin.top }}>
            <div className="chart-tooltip-title">{activeInfo.title}</div>
            {lines.map((line) => {
              const point = line.points[active]!;
              return (
                <div key={line.key ?? "none"} className="chart-tooltip-row">
                  <span className="cost-tooltip-key" style={{ background: line.style.color }} aria-hidden="true" />
                  <span>{line.label}</span>
                  <span>{point.value === null ? "unknown" : format(point.value)}</span>
                </div>
              );
            })}
            <div className="text-muted">Coverage: {activeInfo.coverage}</div>
            {lines
              .filter((line) => line.points[active]!.knownTurns < line.points[active]!.turns && lines.length > 1)
              .map((line) => (
                <div key={line.key ?? "none"} className="text-muted">
                  {line.label}: {coverageNote(line.points[active]!)}
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );

  if (compact) return chart;
  return (
    <ViewAsTable table={table} legend={legend}>
      {chart}
    </ViewAsTable>
  );
}

// The chart's "View as table" twin (also the small multiples' one): a row
// per bucket, a column per series in the shown unit, coverage, then each
// price change in a row of its own. Unknown cells read "unknown".
export function costChartTable({
  ariaLabel,
  lines,
  bucket,
  format,
  unitLabel,
  markers = [],
}: Pick<CostTimeChartProps, "ariaLabel" | "lines" | "bucket" | "format" | "unitLabel" | "markers">) {
  const points = lines[0]?.points ?? [];
  return {
    caption: ariaLabel,
    rowHeader: bucket === "day" ? "Day" : bucket === "week" ? "Week" : "Month",
    columns: [...lines.map((line) => `${line.label} (${unitLabel})`), "Coverage"],
    rows: [
      ...points.map(
        (point, index): ChartDataRow => ({
          key: point.period,
          header: bucketLongLabel(point, bucket),
          cells: [...lines.map((line) => (line.points[index]!.value === null ? null : format(line.points[index]!.value!))), coverageNote(sumCoverage(lines, index))],
        }),
      ),
      ...markers.map(
        (group): ChartDataRow =>
          group.observed
            ? {
                key: `observed-${group.date}-${group.modelId}`,
                header: `Observed change ${longDate(group.date)}`,
                cells: [`${group.modelId} (${channelsOf(group)}): ${observedSentence(group.observed)}; inferred, not documented`, ...lines.map(() => "")],
              }
            : {
                key: `marker-${group.date}-${group.modelId}`,
                header: `Price change ${longDate(group.date)}`,
                cells: [`${group.modelId} (${channelsOf(group)}): ${changeSentence(group)}`, ...lines.map(() => "")],
              },
      ),
    ],
  };
}

function sumCoverage(lines: readonly ChartLine[], index: number) {
  return lines.reduce((sum, line) => ({ turns: sum.turns + line.points[index]!.turns, knownTurns: sum.knownTurns + line.points[index]!.knownTurns }), { turns: 0, knownTurns: 0 });
}

function axisLabel(point: ChartPoint, bucket: CostBucket): string {
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(point.start.slice(5, 7)) - 1];
  return bucket === "month" ? `${month} ${point.start.slice(2, 4)}` : `${month} ${Number(point.start.slice(8, 10))}`;
}

function truncate(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

// Step 15.10: an observed change's evidence, week by week.
function ObservedMarkerTooltip({ id, group, left, top }: { id: string; group: PriceMarkerGroup; left: number; top: number }) {
  const change = group.observed!;
  return (
    <div id={id} role="tooltip" className="chart-tooltip cost-marker-tooltip" style={{ left, top }}>
      <div className="chart-tooltip-title">Observed change {"·"} {longDate(group.date)}</div>
      <div className="text-muted">
        {group.modelId} {"·"} {channelsOf(group)} {"·"} inferred, not documented
      </div>
      <table className="cost-marker-prices">
        <caption className="sr-only">Billed and priced AI Credits per week</caption>
        <thead>
          <tr>
            <th scope="col">Week</th>
            <th scope="col">Turns</th>
            <th scope="col">Billed</th>
            <th scope="col">Priced</th>
            <th scope="col">Ratio</th>
          </tr>
        </thead>
        <tbody>
          {change.weeks.map((week) => (
            <tr key={week.period}>
              <th scope="row">{week.period}</th>
              <td>{week.turns}</td>
              <td>{week.billedAiCredits.toFixed(2)}</td>
              <td>{week.pricedAiCredits.toFixed(2)}</td>
              <td>×{week.ratio.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="text-muted">Check the price book: a change it doesn't have yet?</div>
      <div className="text-muted">Escape closes</div>
    </div>
  );
}

function PriceMarkerTooltip({ id, group, left, top }: { id: string; group: PriceMarkerGroup; left: number; top: number }) {
  const sources = [...new Set(group.markers.flatMap((marker) => marker.sourceIds))];
  return (
    <div id={id} role="tooltip" className="chart-tooltip cost-marker-tooltip" style={{ left, top }}>
      <div className="chart-tooltip-title">Price change {"·"} {longDate(group.date)}</div>
      <div className="text-muted">
        {group.modelId} {"·"} documented
      </div>
      <table className="cost-marker-prices">
        <caption className="sr-only">Unit prices before and after, USD per million tokens</caption>
        <thead>
          <tr>
            <th scope="col">USD / 1M tokens</th>
            <th scope="col">Before</th>
            <th scope="col">After</th>
            <th scope="col">Change</th>
          </tr>
        </thead>
        {group.markers.map((marker) => (
          <tbody key={marker.channel}>
            <tr>
              <th scope="colgroup" colSpan={4}>
                {channelLabel(marker.channel)}
              </th>
            </tr>
            {marker.changes.map((change) => (
              <tr key={`${change.tier}-${change.tokenType}`}>
                <th scope="row">{tokenTypeLabel(change)}</th>
                <td>{formatUnitPrice(change.fromUsdPerM)}</td>
                <td>{formatUnitPrice(change.toUsdPerM)}</td>
                <td>{percentText(change.percent)}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      <div className="text-muted">
        Sources: {sources.slice(0, 2).join(", ")}
        {sources.length > 2 ? ` and ${sources.length - 2} more` : ""}
      </div>
      <div className="text-muted">Price version: {group.markers.map((marker) => marker.toVersionId).join(", ")}</div>
      <div className="text-muted">Escape closes</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ledger v2 task 4.3b: the cost-over-time charts as thin renderers over the
// chart core. The core lays out the scale, ticks, bars, gaps, remainders and
// markers and gives the table; these paint them and keep today's tags,
// crosshair, tooltip and keyboard.

const CHART_HEIGHT = 240;
const COMPACT_HEIGHT = 120;
// The partly known cap's height, kept free at the top of the plot.
const CAP_HEIGHT = 8;
const COLUMN_MAX = 24;

export interface CostMargin {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export function costMargin({ compact, directLabels }: { compact: boolean; directLabels: boolean }): CostMargin {
  return { top: compact ? 10 : 20, right: directLabels ? LABEL_WIDTH : 12, bottom: 22, left: compact ? 40 : AXIS_WIDTH };
}

const chartWidth = (measured: number | undefined) => Math.max(240, measured || FALLBACK_WIDTH);
const plotWidthOf = (width: number, margin: CostMargin) => Math.max(40, width - margin.left - margin.right);
// As many axis labels as fit at about 64 units each (70 in a compact chart).
const maxLabelsOf = (plotWidth: number, compact: boolean) => Math.max(2, Math.floor(plotWidth / (compact ? 70 : 64)));

// W15's frame: columns at most 24 wide with a 4-unit gap, round ticks.
export function costColumnsGeometry(measuredWidth: number | undefined) {
  const width = chartWidth(measuredWidth);
  const margin = costMargin({ compact: false, directLabels: false });
  const plotWidth = plotWidthOf(width, margin);
  const frame: ColumnsFrame = {
    width: plotWidth,
    height: CHART_HEIGHT - margin.top - margin.bottom,
    yAxis: "nice",
    tickCount: 4,
    bar: { fraction: 1, inset: 4, min: 2, max: COLUMN_MAX },
    capHeight: CAP_HEIGHT,
    labels: { maxLabels: maxLabelsOf(plotWidth, false) },
  };
  return { width, height: CHART_HEIGHT, margin, frame };
}

// How a series looks: its name in the legend and tooltip, and its paint.
export interface CostSeriesLook {
  readonly label: string;
  readonly color: string;
  readonly dash?: string;
}

interface PlacedMarker {
  readonly key: string;
  readonly kind: string;
  // In the svg's coordinates.
  readonly x: number;
  // The tag's details; a marker without them is drawn as a hairline only.
  readonly group: PriceMarkerGroup | undefined;
}

export interface CostTooltipContent {
  readonly title: string;
  readonly rows: readonly { readonly key: string; readonly label: string; readonly color: string; readonly value: string }[];
  readonly coverage: string;
  readonly notes: readonly string[];
}

// The word "unknown" over each run of unknown periods, kept inside the plot,
// and the run's dashed band. `data-gap` names the run's first period.
function CostGaps({ gaps, left, top, plotWidth, inLane = false, colorOf }: { gaps: readonly GapMarker[]; left: number; top: number; plotWidth: number; inLane?: boolean; colorOf?: (gap: GapMarker) => string | undefined }) {
  const wordWidth = UNKNOWN_TEXT.length * TAG_CHAR_WIDTH;
  return (
    <>
      {gaps.map((gap) => {
        const center = left + gap.rect.x + gap.rect.width / 2;
        const x = Math.min(Math.max(center, left + wordWidth / 2), left + plotWidth - wordWidth / 2);
        return (
          <g key={`${"series" in gap ? String(gap.series) : ""}${gap.keys[0]}`} data-unknown="" data-gap={gap.keys[0]}>
            {/* In a lane of its own the band takes its series' color, so it reads as that series' gap. */}
            <rect x={left + gap.rect.x} y={top + gap.rect.y} width={gap.rect.width} height={gap.rect.height} className="cost-gap-band" style={colorOf?.(gap) === undefined ? undefined : { stroke: colorOf(gap) }} />
            {/* Above the plot, as today; in a lane of its own (several series) or a compact chart's short margin, at its top inside it. */}
            <text x={x} y={inLane ? top + gap.rect.y + 11 : top + gap.rect.y - 6} textAnchor="middle" className="chart-axis-text">
              {gap.label}
            </text>
          </g>
        );
      })}
    </>
  );
}

interface CostChartShellProps {
  measure: (element: HTMLDivElement | null) => void;
  width: number;
  height: number;
  margin: CostMargin;
  compact: boolean;
  // The chart's kind for the contract's [data-chart].
  kind: string;
  name: string;
  description?: string;
  count: number;
  // The x of a period's center, in the svg's coordinates.
  xOf: (index: number) => number;
  markers: readonly PlacedMarker[];
  tooltip: (index: number) => CostTooltipContent;
  defs?: ReactNode;
  children: ReactNode;
}

// The frame every cost-over-time chart shares: the price tags above the plot,
// the focusable plot whose arrows move a crosshair, the tooltip, and the
// hairline of each marker.
function CostChartShell({ measure, width, height, margin, compact, kind, name, description, count, xOf, markers, tooltip, defs, children }: CostChartShellProps) {
  const [active, setActive] = useState<number | null>(null);
  const [openMarker, setOpenMarker] = useState<string | null>(null);
  const baseId = useId();
  const plotBottom = height - margin.bottom;
  const plotWidth = plotWidthOf(width, margin);
  const tagged = markers.flatMap((marker) => (marker.group === undefined ? [] : [{ ...marker, group: marker.group }]));
  const tagWidths = tagged.map(({ group }) => group.label.length * TAG_CHAR_WIDTH + 18);
  const tagLefts = tagged.map(({ x }, index) => Math.max(0, Math.min(width - tagWidths[index]!, x - 4)));
  const rows = tagRows(tagged.map((_, index) => ({ x: tagLefts[index]!, width: tagWidths[index]! })));
  const tagAreaHeight = compact || tagged.length === 0 ? 0 : (Math.max(...rows) + 1) * TAG_ROW_HEIGHT;
  const tooltipId = `${baseId}-tooltip`;

  const moveTo = (index: number) => setActive(Math.max(0, Math.min(count - 1, index)));
  function onPlotKey(event: KeyboardEvent) {
    const keys: Record<string, () => void> = {
      ArrowRight: () => moveTo((active ?? -1) + 1),
      ArrowLeft: () => moveTo((active ?? 1) - 1),
      Home: () => moveTo(0),
      End: () => moveTo(count - 1),
      Escape: () => setActive(null),
    };
    const action = keys[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  }
  function onPointer(event: PointerEvent<SVGRectElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    moveTo(Math.floor(((event.clientX - box.left) / box.width) * count));
  }
  const info = active === null ? null : tooltip(active);
  const tooltipLeft = active === null ? 0 : Math.max(0, Math.min(width - 220, xOf(active) + 12));

  return (
    <div ref={measure} className="cost-chart" style={{ position: "relative" }}>
      {tagAreaHeight > 0 && (
        <div className="cost-chart-tags" style={{ position: "relative", height: tagAreaHeight }}>
          {tagged.map(({ group, key }, position) => {
            const open = openMarker === key;
            const textId = `${baseId}-marker-${position}-text`;
            const markerTooltipId = `${baseId}-marker-${position}`;
            return (
              <div key={key}>
                <button
                  type="button"
                  className="cost-marker-tag"
                  style={{ left: tagLefts[position], top: rows[position]! * TAG_ROW_HEIGHT }}
                  aria-describedby={open ? `${textId} ${markerTooltipId}` : textId}
                  onFocus={() => setOpenMarker(key)}
                  onBlur={() => setOpenMarker(null)}
                  onMouseEnter={() => setOpenMarker(key)}
                  onMouseLeave={() => setOpenMarker(null)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && open) {
                      event.preventDefault();
                      event.stopPropagation();
                      setOpenMarker(null);
                    }
                  }}
                >
                  {group.label}
                </button>
                <span id={textId} className="sr-only">
                  {priceMarkerDescription(group)}
                </span>
                {open &&
                  (group.observed ? (
                    <ObservedMarkerTooltip id={markerTooltipId} group={group} left={Math.min(tagLefts[position]!, Math.max(0, width - 320))} top={tagAreaHeight + 4} />
                  ) : (
                    <PriceMarkerTooltip id={markerTooltipId} group={group} left={Math.min(tagLefts[position]!, Math.max(0, width - 320))} top={tagAreaHeight + 4} />
                  ))}
              </div>
            );
          })}
        </div>
      )}
      <div
        className="cost-chart-plot"
        role="group"
        tabIndex={0}
        data-chart={kind}
        {...(compact ? { "data-compact": "" } : {})}
        aria-label={name}
        {...(description === undefined ? {} : { "aria-description": description })}
        aria-describedby={info ? tooltipId : undefined}
        onFocus={() => setActive((current) => current ?? 0)}
        onBlur={() => setActive(null)}
        onKeyDown={onPlotKey}
      >
        <svg width={width} height={height} className="chart-svg" aria-hidden="true">
          {defs !== undefined && <defs>{defs}</defs>}
          {children}
          {markers.map((marker) => (
            <line
              key={marker.key}
              data-marker={marker.group?.date ?? marker.key}
              x1={marker.x}
              x2={marker.x}
              y1={margin.top}
              y2={plotBottom}
              className={marker.kind === "observed" ? "cost-marker-line-observed" : "cost-marker-line"}
            />
          ))}
          <line x1={margin.left} x2={margin.left + plotWidth} y1={plotBottom} y2={plotBottom} className="chart-baseline" />
          {active !== null && <line x1={xOf(active)} x2={xOf(active)} y1={margin.top} y2={plotBottom} className="cost-crosshair" />}
          <rect x={margin.left} y={margin.top} width={plotWidth} height={plotBottom - margin.top} fill="transparent" onPointerMove={onPointer} onPointerLeave={() => setActive(null)} />
        </svg>
        {info && (
          <div id={tooltipId} role="tooltip" className="chart-tooltip cost-tooltip" style={{ left: tooltipLeft, top: tagAreaHeight + margin.top }}>
            <div className="chart-tooltip-title">{info.title}</div>
            {info.rows.map((row) => (
              <div key={row.key} className="chart-tooltip-row">
                <span className="cost-tooltip-key" style={{ background: row.color }} aria-hidden="true" />
                <span>{row.label}</span>
                <span>{row.value}</span>
              </div>
            ))}
            <div className="text-muted">Coverage: {info.coverage}</div>
            {info.notes.map((note) => (
              <div key={note} className="text-muted">
                {note}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// The chart's name says how to read it, and how many periods are unknown.
function plotName(title: string, periodLabel: string): string {
  return `${title}. Arrow keys read each ${periodLabel.toLowerCase()}.`;
}
function unknownDescription(unknownCount: number, periodLabel: string): string | undefined {
  if (unknownCount === 0) return undefined;
  const noun = periodLabel.toLowerCase();
  return `${unknownCount} ${unknownCount === 1 ? noun : `${noun}s`} ${UNKNOWN_TEXT}`;
}

// The Y-axis ticks and grid, written by the tick formatter.
function CostTicks({ ticks, margin, plotWidth, formatTick }: { ticks: readonly { value: number; y: number }[]; margin: CostMargin; plotWidth: number; formatTick: ValueFormatter }) {
  return (
    <>
      {ticks.map((tick) => (
        <g key={tick.value}>
          <line x1={margin.left} x2={margin.left + plotWidth} y1={margin.top + tick.y} y2={margin.top + tick.y} className="chart-grid" />
          <text x={margin.left - 6} y={margin.top + tick.y} dy="0.32em" textAnchor="end" className="chart-axis-text" data-number="">
            {formatTick(tick.value)}
          </text>
        </g>
      ))}
    </>
  );
}

const placeMarkers = (markers: readonly { key: string; kind: string; x: number }[], groups: readonly PriceMarkerGroup[], left: number): PlacedMarker[] => {
  const byKey = new Map(groups.map((group) => [markerKey(group), group]));
  return markers.map((marker) => ({ key: marker.key, kind: marker.kind, x: left + marker.x, group: byKey.get(marker.key) }));
};

interface CostColumnsChartProps {
  model: ColumnsOverTimeModel;
  format: ValueFormatter;
  // The axis' numbers; default `format`.
  formatTick?: ValueFormatter;
  series: CostSeriesLook;
  // The tags' details, by the model's marker keys.
  markers?: readonly PriceMarkerGroup[];
  emptyText?: string;
}

// W15: one series as columns. A period with turns but no known cost is a gap
// labeled "unknown" (once per run); a partly known one has a hatched cap in
// room kept free at the top; price changes are hairlines with focusable tags.
export function CostColumnsChart({ model, format, formatTick = format, series, markers = [], emptyText }: CostColumnsChartProps) {
  const [measure, measured] = useContainerWidth<HTMLDivElement>();
  const patternId = `${useId()}-hatch`;
  if (model.columns.length === 0) return <p className="text-muted chart-empty">{emptyText ?? "No data."}</p>;
  const { width, height, margin, frame } = costColumnsGeometry(measured);
  const layout = layoutColumnsOverTime(model, frame);
  const { left, top } = margin;
  const plotBottom = height - margin.bottom;
  const summary = columnsOverTimeSummary(model);
  const xOf = (index: number) => left + layout.slots[index]!.band.x + layout.slots[index]!.band.width / 2;

  const tooltip = (index: number): CostTooltipContent => {
    const { period, datum } = model.columns[index]!;
    return {
      title: period.longLabel ?? period.label,
      rows: [{ key: period.key, label: series.label, color: series.color, value: datum.kind === "unknown" ? UNKNOWN_TEXT : format(datum.value) }],
      coverage: datum.coverage === undefined ? "" : coverageText(datum.coverage, model.coverageNoun),
      notes: [],
    };
  };

  return (
    <ViewAsTable table={chartTableProps(toTable(model, format))}>
      <CostChartShell
        measure={measure}
        width={width}
        height={height}
        margin={margin}
        compact={false}
        kind={layout.kind}
        name={plotName(model.title, model.periodLabel)}
        {...(unknownDescription(summary.unknownCount, model.periodLabel) === undefined ? {} : { description: unknownDescription(summary.unknownCount, model.periodLabel)! })}
        count={model.columns.length}
        xOf={xOf}
        markers={placeMarkers(layout.markers, markers, left)}
        tooltip={tooltip}
        defs={
          <pattern id={patternId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--color-bg)" />
            <line x1="0" y1="0" x2="0" y2="6" stroke={series.color} strokeWidth="2" />
          </pattern>
        }
      >
        <CostTicks ticks={layout.ticks} margin={margin} plotWidth={frame.width} formatTick={formatTick} />
        {layout.axisLabels.map((label) => (
          <text key={label.key} x={left + label.x} y={plotBottom + 15} textAnchor="middle" className="chart-axis-text">
            {label.label}
          </text>
        ))}
        <CostGaps gaps={layout.gaps} left={left} top={top} plotWidth={frame.width} />
        {layout.slots.map((slot) =>
          slot.kind === "unknown" ? null : (
            <g key={slot.key}>
              {slot.bar.height > 0 && (
                <g data-column={slot.key}>
                  <path d={roundedTopRectPath(left + slot.bar.x, top + slot.bar.y, slot.bar.width, slot.bar.height, 4)} fill={series.color} data-bar={slot.key} />
                </g>
              )}
              {slot.kind === "partial" && (
                <rect
                  data-partial={slot.key}
                  data-partial-cap=""
                  x={left + slot.remainder.x}
                  y={top + slot.remainder.y}
                  width={slot.remainder.width}
                  height={slot.remainder.height}
                  fill={`url(#${patternId})`}
                  stroke={series.color}
                  strokeWidth={1}
                />
              )}
            </g>
          ),
        )}
      </CostChartShell>
    </ViewAsTable>
  );
}

// W16 to W19: lines over the same periods, at band centers so they line up
// with the columns; each series' gaps in a lane of its own when there are
// several; round ticks, or two in a compact small multiple.
export function costLinesGeometry(model: LinesModel, measuredWidth: number | undefined, options: { compact?: boolean; directLabels?: boolean; minTop?: number } = {}) {
  const compact = options.compact === true;
  const width = chartWidth(measuredWidth);
  const count = model.series.length;
  const directLabels = (options.directLabels ?? (count >= 2 && count <= 4)) && !compact && width >= 480;
  const margin = costMargin({ compact, directLabels });
  const height = compact ? COMPACT_HEIGHT : CHART_HEIGHT;
  const plotWidth = plotWidthOf(width, margin);
  const frame: LinesFrame = {
    width: plotWidth,
    height: height - margin.top - margin.bottom,
    yAxis: "nice",
    tickCount: compact ? 2 : 4,
    x: "band",
    gapLanes: count > 1,
    labels: { maxLabels: maxLabelsOf(plotWidth, compact) },
    ...(options.minTop === undefined ? {} : { minTop: options.minTop }),
  };
  return { width, height, margin, frame, directLabels };
}

interface CostLinesChartProps {
  // Null when there is nothing to draw.
  model: LinesModel | null;
  format: ValueFormatter;
  formatTick?: ValueFormatter;
  // Each series' name and paint, by its key.
  looks: Readonly<Record<string, CostSeriesLook>>;
  markers?: readonly PriceMarkerGroup[];
  // A small multiple: shorter, two ticks, no tags, no table of its own.
  compact?: boolean;
  // Default: with two to four series.
  directLabels?: boolean;
  // The scale spans at least this (the small multiples' shared scale).
  minTop?: number;
  emptyText?: string;
}

const lookOf = (looks: Readonly<Record<string, CostSeriesLook>>, key: string, label: string): CostSeriesLook => looks[key] ?? { label, color: "var(--color-series-1)" };

export function CostLinesChart({ model, format, formatTick = format, looks, markers = [], compact = false, directLabels, minTop, emptyText }: CostLinesChartProps) {
  const [measure, measured] = useContainerWidth<HTMLDivElement>();
  if (model === null || model.periods.length === 0) return <p className="text-muted chart-empty">{emptyText ?? "No data."}</p>;
  const geometry = costLinesGeometry(model, measured, { compact, ...(directLabels === undefined ? {} : { directLabels }), ...(minTop === undefined ? {} : { minTop }) });
  const { width, height, margin, frame } = geometry;
  const layout = layoutLines(model, frame);
  const { left, top } = margin;
  const plotBottom = height - margin.bottom;
  const several = model.series.length > 1;
  const { unknownCount } = linesSummary(model);
  const xOf = (index: number) => left + layout.xs[index]!;
  const noun = several ? "value" : model.periodLabel.toLowerCase();
  const description = unknownCount === 0 ? undefined : `${unknownCount} ${unknownCount === 1 ? noun : `${noun}s`} ${UNKNOWN_TEXT}`;

  const tooltip = (index: number): CostTooltipContent => {
    const period = model.periods[index]!;
    const data = model.series.map((series) => ({ series, datum: series.data[index]! }));
    const coverage = sumOf(data.map(({ datum }) => datum)).coverage;
    return {
      title: period.longLabel ?? period.label,
      rows: data.map(({ series, datum }) => ({ key: series.key, label: lookOf(looks, series.key, series.label).label, color: lookOf(looks, series.key, series.label).color, value: datum.kind === "unknown" ? UNKNOWN_TEXT : format(datum.value) })),
      coverage: coverage === undefined ? "" : coverageText(coverage, model.coverageNoun),
      notes: several
        ? data.flatMap(({ series, datum }) => (datum.coverage !== undefined && datum.coverage.known < datum.coverage.total ? [`${lookOf(looks, series.key, series.label).label}: ${coverageText(datum.coverage, model.coverageNoun)}`] : []))
        : [],
    };
  };

  const endYs = layout.series.map((series) => (series.last === null ? plotBottom : top + series.last.y));
  const labelYs = labelPositions(endYs, top + 6, plotBottom - 6);
  const legend = several ? <ChartLegend items={model.series.map((series) => ({ id: series.key, label: lookOf(looks, series.key, series.label).label, color: lookOf(looks, series.key, series.label).color }))} /> : undefined;

  const chart = (
    <CostChartShell
      measure={measure}
      width={width}
      height={height}
      margin={margin}
      compact={compact}
      kind={layout.kind}
      name={plotName(model.title, model.periodLabel)}
      {...(description === undefined ? {} : { description })}
      count={model.periods.length}
      xOf={xOf}
      markers={placeMarkers(layout.markers, compact ? [] : markers, left)}
      tooltip={tooltip}
    >
      <CostTicks ticks={layout.ticks} margin={margin} plotWidth={frame.width} formatTick={formatTick} />
      {layout.referenceLines.map((line) => (
        <line key={line.key} data-reference={line.key} x1={left} x2={left + frame.width} y1={top + line.y} y2={top + line.y} className="chart-baseline" />
      ))}
      {layout.axisLabels.map((label) => (
        <text key={label.key} x={left + label.x} y={plotBottom + 15} textAnchor="middle" className="chart-axis-text">
          {label.label}
        </text>
      ))}
      <CostGaps
        gaps={layout.gaps}
        left={left}
        top={top}
        plotWidth={frame.width}
        inLane={several || compact}
        {...(several ? { colorOf: (gap: GapMarker) => ("series" in gap ? lookOf(looks, String(gap.series), String(gap.series)).color : undefined) } : {})}
      />
      {layout.series.map((series) => {
        const look = lookOf(looks, series.key, series.label);
        return (
          <g key={series.key} data-line={series.key}>
            {series.runs.map((run) =>
              run.dot ? (
                <circle key={run.from} cx={left + run.points[0]!.x} cy={top + run.points[0]!.y} r={3} fill={look.color} />
              ) : (
                <path
                  key={run.from}
                  d={run.points.map((point, position) => `${position === 0 ? "M" : "L"}${(left + point.x).toFixed(1)},${(top + point.y).toFixed(1)}`).join(" ")}
                  fill="none"
                  stroke={look.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  style={{ strokeDasharray: look.dash }}
                />
              ),
            )}
            {series.points.map((point) =>
              point.kind === "partial" ? <circle key={point.id} data-partial={point.id} cx={left + point.x} cy={top + point.y} r={4} className="cost-partial-point" stroke={look.color} /> : null,
            )}
            {series.last !== null && <circle cx={left + series.last.x} cy={top + series.last.y} r={4} fill={look.color} className="cost-end-dot" />}
          </g>
        );
      })}
      {geometry.directLabels &&
        layout.series.map((series, index) => (
          <g key={series.key} data-direct-label>
            <text x={left + frame.width + 10} y={labelYs[index]} className="cost-direct-label">
              {truncate(lookOf(looks, series.key, series.label).label, 18)}
            </text>
            {series.last === null ? (
              <text x={left + frame.width + 10} y={labelYs[index]! + 13} className="cost-direct-value">
                {UNKNOWN_TEXT}
              </text>
            ) : (
              <text x={left + frame.width + 10} y={labelYs[index]! + 13} className="cost-direct-value" data-number="">
                {format(series.last.value)}
              </text>
            )}
          </g>
        ))}
    </CostChartShell>
  );

  if (compact) return chart;
  return (
    <ViewAsTable table={chartTableProps(toTable(model, format))} legend={legend}>
      {chart}
    </ViewAsTable>
  );
}

interface CostSmallMultiplesProps {
  // Each panel's title, swatch and total, in the model's series order.
  lines: readonly ChartLine[];
  // Null when there is nothing to draw.
  model: SmallMultiplesModel | null;
  format: ValueFormatter;
  formatTick?: ValueFormatter;
  markers?: readonly PriceMarkerGroup[];
  // Every panel on the scale of the largest figure, or each on its own.
  sharedScale: boolean;
}

// W18: one compact lines chart per series and one table for all of them.
export function CostSmallMultiples({ lines, model, format, formatTick = format, markers = [], sharedScale }: CostSmallMultiplesProps) {
  if (model === null) return <p className="text-muted chart-empty">No data.</p>;
  const top = sharedScale ? sharedTop(model) : null;
  const panels = smallMultiplePanels(model);
  return (
    <ViewAsTable table={chartTableProps(toTable(model, format))}>
      <div className="cost-small-multiples">
        {lines.map((line, index) => (
          <section key={line.key ?? "none"} role="region" aria-label={`Small multiple: ${line.label}`} className="cost-small-multiple">
            <h5 className="cost-small-multiple-title">
              <span className="chart-legend-swatch" style={{ background: line.style.color }} aria-hidden="true" />
              <span className="truncate">{line.label}</span>
              <span className="text-muted cost-small-multiple-total">{format(line.total ?? 0)}</span>
            </h5>
            <CostLinesChart
              model={panels[index]!}
              format={format}
              formatTick={formatTick}
              looks={{ [panels[index]!.series[0]!.key]: { label: line.label, color: line.style.color, dash: line.style.dash } }}
              markers={markers}
              compact
              {...(top === null ? {} : { minTop: top })}
            />
          </section>
        ))}
      </div>
    </ViewAsTable>
  );
}
