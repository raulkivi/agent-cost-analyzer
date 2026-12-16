// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { columnsOverTime, known, lines, partial, runningTotal, smallMultiples, unknown, type ChartNote, type ChartUnit, type LinesModel, type SmallMultiplesModel, type ColumnMarker, type ColumnsOverTimeModel, type Datum, type Period } from "@agent-cost-analyzer/charts-core";
import { channelLabel, type CostBucket, type PriceChangeMarker, type PriceTokenType } from "@agent-cost-analyzer/domain";
import { formatUnitPrice } from "./cost-format.js";
import { bucketLongLabel, longDate } from "./date-ranges.js";
import type { ChartLine, ChartPoint, PriceMarkerGroup } from "./series-model.js";

// The cost-over-time charts (W15 to W19) as chart-core models. The series
// model's points carry the domain's counts; the core's datum constructors
// turn them into known, partly known or unknown figures, so the chart and its
// table follow the core's missing-data rules.

export const UNKNOWN_COST_REASON = "no known cost for these turns";

// An idle bucket is a known 0; a bucket whose turns have no known cost is
// unknown, never 0; one with some known is a lower bound.
export function pointDatum(point: ChartPoint): Datum {
  const coverage = { known: point.knownTurns, total: point.turns };
  const sessions = point.betweenTurnsSessions ?? 0;
  if (point.turns === 0 && sessions === 0) return known(0, { coverage: { known: 0, total: 0 } });
  // Spend between turns is a known amount even where no turn is known: each
  // session's counts as one known item beside the turns.
  if (sessions > 0 && point.value !== null) {
    const withSessions = { known: point.knownTurns + sessions, total: point.turns + sessions };
    return point.knownTurns < point.turns ? partial(point.value, { coverage: withSessions }) : known(point.value, { coverage });
  }
  if (point.value === null || point.knownTurns === 0) return unknown(UNKNOWN_COST_REASON, { coverage: { known: 0, total: point.turns } });
  return point.knownTurns < point.turns ? partial(point.value, { coverage }) : known(point.value, { coverage });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function axisLabel(point: ChartPoint, bucket: CostBucket): string {
  const month = MONTHS[Number(point.start.slice(5, 7)) - 1];
  return bucket === "month" ? `${month} ${point.start.slice(2, 4)}` : `${month} ${Number(point.start.slice(8, 10))}`;
}

export function costPeriods(points: readonly ChartPoint[], bucket: CostBucket): Period[] {
  return points.map((point) => ({ key: point.period, label: axisLabel(point, bucket), longLabel: bucketLongLabel(point, bucket) }));
}

export const periodLabelOf = (bucket: CostBucket): string => (bucket === "day" ? "Day" : bucket === "week" ? "Week" : "Month");

const TOKEN_TYPE_LABELS: Record<PriceTokenType, string> = {
  input: "Input",
  cachedInput: "Cached input",
  cacheWrite: "Cache write",
  extendedCacheWrite: "Extended cache write",
  output: "Output",
};

export function tokenTypeLabel(change: PriceChangeMarker["changes"][number]): string {
  const label = TOKEN_TYPE_LABELS[change.tokenType];
  return change.tier > 0 ? `${label} (tier ${change.tier + 1})` : label;
}

export function channelsOf(group: PriceMarkerGroup): string {
  if (group.observed) return channelLabel(group.observed.channel);
  return [...new Set(group.markers.map((marker) => channelLabel(marker.channel)))].join(" and ");
}

// Step 15.10: an observed change's sentence (inferred, never a price).
export function observedSentence(change: NonNullable<PriceMarkerGroup["observed"]>): string {
  return `billed ${Math.abs(change.percent)}% ${change.direction} the price book for ${change.weeks.length} weeks in a row`;
}

export function changeSentence(group: PriceMarkerGroup): string {
  const first = group.markers[0]!;
  return first.changes
    .map((change) => {
      const direction = change.percent === null ? "" : `, ${Math.abs(change.percent)} percent ${change.percent < 0 ? "lower" : "higher"}`;
      return `${tokenTypeLabel(change).toLowerCase()} ${formatUnitPrice(change.fromUsdPerM)} to ${formatUnitPrice(change.toUsdPerM)} per million tokens${direction}`;
    })
    .join("; ");
}

// A marker's key, which the chart also uses to find the tag's details.
export const markerKey = (group: PriceMarkerGroup): string => `${group.observed ? "observed" : "marker"}-${group.date}-${group.modelId}`;

// How the table writes a change: its header and its sentence.
function markerText(group: PriceMarkerGroup): { header: string; text: string } {
  return group.observed
    ? { header: `Observed change ${longDate(group.date)}`, text: `${group.modelId} (${channelsOf(group)}): ${observedSentence(group.observed)}; inferred, not documented` }
    : { header: `Price change ${longDate(group.date)}`, text: `${group.modelId} (${channelsOf(group)}): ${changeSentence(group)}` };
}

const DAY_MS = 86_400_000;

// Each change at its day inside its bucket, in periods from the axis' left
// edge. A change outside every bucket stays in the table as a note.
export function costMarkers(groups: readonly PriceMarkerGroup[], points: readonly ChartPoint[]): { markers: ColumnMarker[]; notes: ChartNote[] } {
  const markers: ColumnMarker[] = [];
  const notes: ChartNote[] = [];
  for (const group of groups) {
    const { header, text } = markerText(group);
    const index = points.findIndex((point) => point.start <= group.date && group.date <= point.end);
    if (index === -1) {
      notes.push({ key: markerKey(group), header, text });
      continue;
    }
    const point = points[index]!;
    const days = (Date.parse(point.end) - Date.parse(point.start)) / DAY_MS + 1;
    const offset = (Date.parse(group.date) - Date.parse(point.start)) / DAY_MS;
    markers.push({ key: markerKey(group), position: index + (offset + 0.5) / days, label: header, description: text, kind: group.observed ? "observed" : "documented" });
  }
  return { markers, notes };
}

// W15: one series as columns, with its price changes.
export function costColumnsModel(input: { title: string; line: ChartLine; bucket: CostBucket; unit: ChartUnit; unitLabel: string; markers?: readonly PriceMarkerGroup[] }): ColumnsOverTimeModel {
  const { line, bucket } = input;
  const periods = costPeriods(line.points, bucket);
  const { markers, notes } = costMarkers(input.markers ?? [], line.points);
  return columnsOverTime({
    title: input.title,
    unit: input.unit,
    periodLabel: periodLabelOf(bucket),
    valueLabel: `${line.label} (${input.unitLabel})`,
    columns: line.points.map((point, index) => ({ period: periods[index]!, datum: pointDatum(point) })),
    markers,
    notes,
  });
}

// W16: the running total of the known cost, as its own small chart (never a
// second axis). An unknown bucket is a gap, and from there on every total is
// a lower bound (the core's running total): nothing unknown is added as 0.
export function costRunningTotalModel(input: { title: string; line: ChartLine; bucket: CostBucket; unit: ChartUnit }): LinesModel {
  const { line, bucket } = input;
  return lines({
    title: input.title,
    unit: input.unit,
    periodLabel: periodLabelOf(bucket),
    periods: costPeriods(line.points, bucket),
    series: [{ key: line.key ?? "none", label: line.label, data: runningTotal(line.points.map(pointDatum)) }],
  });
}

// W17 (and W18's small multiples): a series per line, its price changes, and
// one coverage per bucket in the table, summed over the lines (a turn is in
// one group). The table heads each line's column with the unit. Null when
// there is nothing to draw: no line, or no bucket.
export function costLinesModel(input: { title: string; lines: readonly ChartLine[]; bucket: CostBucket; unit: ChartUnit; unitLabel: string; markers?: readonly PriceMarkerGroup[] }): LinesModel | null {
  const points = input.lines[0]?.points ?? [];
  if (points.length === 0) return null;
  const { markers, notes } = costMarkers(input.markers ?? [], points);
  return lines({
    title: input.title,
    unit: input.unit,
    periodLabel: periodLabelOf(input.bucket),
    periods: costPeriods(points, input.bucket),
    series: input.lines.map((line) => ({ key: line.key ?? "none", label: `${line.label} (${input.unitLabel})`, data: line.points.map(pointDatum) })),
    markers,
    notes,
    coverageBy: "period",
  });
}

// The look of each line, by the key its series has in the model.
export function costLooks(lines: readonly ChartLine[]): Record<string, { label: string; color: string; dash: string }> {
  return Object.fromEntries(lines.map((line) => [line.key ?? "none", { label: line.label, color: line.style.color, dash: line.style.dash }]));
}

// W19 (plan §8.2): each line indexed to its first bucket with a known,
// non-zero cost (= 100), so a large and a small group share one axis, with a
// reference line at 100. Before its base a line has not started: not
// unknown, so it starts there (the series' start), with no gap and no note.
// A partly known bucket indexes its lower bound, so it stays partial. Null
// when no line has a base.
export function costIndexedModel(input: { title: string; lines: readonly ChartLine[]; bucket: CostBucket }): LinesModel | null {
  const points = input.lines[0]?.points ?? [];
  const indexed = input.lines.map((line) => {
    const data = line.points.map(pointDatum);
    const baseIndex = data.findIndex((datum) => datum.kind !== "unknown" && datum.value > 0);
    if (baseIndex === -1) return null;
    const base = (data[baseIndex] as Exclude<Datum, { kind: "unknown" }>).value;
    return {
      key: line.key ?? "none",
      label: `${line.label} (index)`,
      start: baseIndex,
      // The data before the start is not read.
      data: data.map((datum): Datum => {
        if (datum.kind === "unknown") return datum;
        const options = datum.coverage === undefined ? {} : { coverage: datum.coverage };
        const value = (datum.value / base) * 100;
        return datum.kind === "partial" ? partial(value, options) : known(value, options);
      }),
    };
  });
  if (points.length === 0 || indexed.every((series) => series === null)) return null;
  return lines({
    title: input.title,
    unit: "index",
    periodLabel: periodLabelOf(input.bucket),
    periods: costPeriods(points, input.bucket),
    // A line with no base has nothing to index anywhere.
    series: indexed.map((series, index) => series ?? { key: input.lines[index]!.key ?? "none", label: `${input.lines[index]!.label} (index)`, data: points.map(() => unknown("no known, non-zero cost to index")) }),
    referenceLines: [{ key: "base", value: 100, label: "First period = 100" }],
    coverageBy: "period",
  });
}

// W18: five or more lines, each its own compact chart (named by
// `panelTitle`), with one table for all. Null when there is nothing to draw.
export function costSmallMultiplesModel(input: {
  title: string;
  lines: readonly ChartLine[];
  bucket: CostBucket;
  unit: ChartUnit;
  unitLabel: string;
  markers?: readonly PriceMarkerGroup[];
  panelTitle: (line: ChartLine) => string;
}): SmallMultiplesModel | null {
  const points = input.lines[0]?.points ?? [];
  if (points.length === 0) return null;
  const { markers, notes } = costMarkers(input.markers ?? [], points);
  return smallMultiples({
    title: input.title,
    unit: input.unit,
    periodLabel: periodLabelOf(input.bucket),
    periods: costPeriods(points, input.bucket),
    series: input.lines.map((line) => ({ key: line.key ?? "none", label: `${line.label} (${input.unitLabel})`, title: input.panelTitle(line), data: line.points.map(pointDatum) })),
    markers,
    notes,
    coverageBy: "period",
  });
}
