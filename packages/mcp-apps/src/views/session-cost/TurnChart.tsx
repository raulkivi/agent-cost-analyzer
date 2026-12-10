// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { columnsOverTime, known, unknown, type ColumnMarker, type ColumnSlot, type ColumnsOverTimeModel } from "@agent-cost-analyzer/charts-core";
import type { TurnChart as TurnChartModel } from "../../view-models/index.js";
import { ColumnsChart, type ColumnsSpec, type MarkContext } from "../charts/columns-chart.js";
import { formatFromTexts } from "../charts/format.js";
import { TwinChart } from "../charts/chart-twin.js";

// One column per turn, drawn from the chart core's columns model. An unknown
// turn is a hatched gap, not a zero column (constraint 6), and a turn with a
// compaction or model switch carries a diamond marker. The axis labels 0 and
// the maximum only (`yAxis: "data"`, charts-core.md §8 decision 5).

const WIDTH = 566;
const HEIGHT = 120;
const LEFT = 26;
const BASE = 100;
const MARKER = 4;
// Room above the tallest bar for the diamond of an event on it.
const PLOT_TOP = 10 + MARKER * 2;
// In viewBox units. Narrow hosts enlarge the label font to 18 units (views.css)
// so it stays readable after the chart scales down; "100" is then ~32 units
// wide, and 48 leaves a gap at every width.
export const MIN_LABEL_SPACING = 48;

// Which columns get a turn-number label: every Nth, so labels never crowd,
// plus the first and last so the reader can see the range. A pick that would
// land within N of the last is dropped in favour of the last.
export function selectLabelIndices(count: number, step: number, minSpacing: number): number[] {
  if (count <= 0) return [];
  const stride = Math.max(1, Math.ceil(minSpacing / step));
  const last = count - 1;
  const picked: number[] = [];
  for (let index = 0; index + stride <= last; index += stride) picked.push(index);
  picked.push(last);
  return picked;
}

// The chart's accessible name (A14): role="img" hides each column's <title>
// from assistive tech, so the name says what a sighted reader takes from the
// chart: its size, its peak and how much of it is unknown.
export function describeTurnChart(chart: TurnChartModel): string {
  const { points } = chart;
  const parts = [`${chart.title}, ${points.length} ${points.length === 1 ? "turn" : "turns"}`];
  const peak = points.reduce<TurnChartModel["points"][number] | undefined>((best, point) => (point.value !== null && (best === undefined || point.value > (best.value ?? -Infinity)) ? point : best), undefined);
  if (peak !== undefined) parts.push(`highest ${peak.text} at turn ${peak.turnIndex}`);
  const unknown = points.filter((point) => point.value === null).length;
  if (unknown > 0) parts.push(`${unknown} ${unknown === 1 ? "turn" : "turns"} unknown`);
  return parts.join("; ");
}

export const TURN_SPEC: ColumnsSpec = {
  width: WIDTH,
  height: HEIGHT,
  left: LEFT,
  top: PLOT_TOP,
  base: BASE,
  tickGap: 5,
  labelY: BASE + 13,
  // Duplicates the accessible name's turn list, so assistive tech skips it.
  labelProps: { "data-turn-label": "", "aria-hidden": "true" },
  zeroStub: true,
  frame: { yAxis: "data", bar: { fraction: 0.7, min: 0.5, max: 14 }, labels: { width: MIN_LABEL_SPACING, keepLast: true } },
};

// A turn's events are core markers named after the turn, so a diamond finds its column by key.
function turnModel(chart: TurnChartModel): ColumnsOverTimeModel {
  const markers = chart.points.flatMap((point, index): ColumnMarker[] =>
    point.eventLabels.length === 0 ? [] : [{ key: String(point.turnIndex), position: index + 0.5, label: point.eventLabels.join(", "), description: `Turn ${point.turnIndex}: ${point.eventLabels.join(", ")}`, kind: "event" }],
  );
  return columnsOverTime({
    title: chart.title,
    unit: chart.unitLabel === "AI Credits" ? "AI_CREDITS" : "tokens",
    periodLabel: "Turn",
    valueLabel: chart.unitLabel,
    columns: chart.points.map((point) => ({
      period: { key: String(point.turnIndex), label: String(point.turnIndex), longLabel: `Turn ${point.turnIndex}` },
      datum: point.value === null ? unknown("not recorded for this turn") : known(point.value, { estimated: point.estimate }),
    })),
    markers,
  });
}

// A diamond above the column of a turn with a compaction or model switch.
function eventMarks({ layout, spec }: MarkContext) {
  return layout.markers.map((marker) => {
    const slot = layout.slots.find((candidate) => candidate.key === marker.key);
    if (slot === undefined || slot.kind === "unknown") return null;
    const x = spec.left + marker.x;
    const barTop = spec.top + slot.bar.y + slot.bar.height - Math.max(1, slot.bar.height);
    const y = barTop - MARKER * 2;
    return <path key={marker.key} data-event="" d={`M${x} ${y} l${MARKER} ${MARKER} l${-MARKER} ${MARKER} l${-MARKER} ${-MARKER} z`} fill="var(--brand-accent-strong)" />;
  });
}

export function TurnChart({ chart }: { chart: TurnChartModel }) {
  const { points } = chart;
  if (points.length === 0) return <p className="text-muted chart-empty">No turns.</p>;
  const model = turnModel(chart);
  const format = formatFromTexts([[0, "0"], ...points.flatMap((point) => (point.value === null ? [] : [[point.value, point.text] as const])), ...(chart.maxValue === null ? [] : [[chart.maxValue, chart.maxText ?? ""] as const])]);
  // The core asks for 0 and the maximum; a turn at the same value would otherwise lend its own text.
  const tickFormat = formatFromTexts([[0, "0"], ...(chart.maxValue === null ? [] : [[chart.maxValue, chart.maxText ?? ""] as const])]);
  const slotTitle = (slot: ColumnSlot, index: number) => {
    const point = points[index]!;
    const label = `Turn ${point.turnIndex}`;
    if (slot.kind === "unknown") return `${label}: Unknown`;
    return [`${label}: ${point.text} ${chart.unitLabel}${point.estimate ? " (estimate)" : ""}`, ...point.eventLabels].join(", ");
  };
  return (
    <TwinChart model={model} format={format}>
      <ColumnsChart model={model} format={format} tickFormat={tickFormat} spec={TURN_SPEC} name={describeTurnChart(chart)} slotTitle={slotTitle} marks={eventMarks} />
    </TwinChart>
  );
}
