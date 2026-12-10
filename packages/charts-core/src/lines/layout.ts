// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { GapMarker } from "../columns-over-time/layout.js";
import type { ScaleKit } from "../scale/contract.js";
import { scaleKit } from "../scale/scale-kit.js";
import { maxOf, type Coverage } from "../value/datum.js";
import { UNKNOWN_TEXT } from "../value/words.js";
import { startedData, startOf, type LinesModel } from "./model.js";

// The geometry of a lines chart in abstract plot units: origin at the plot's
// top left, y growing downward. The first period sits on the left edge and
// the last on the right, as a sparkline's do, or each at its band's center. A renderer adds its margins,
// paints and text; it computes no scale and no missing-data rule of its own
// (docs/plans/ledger-v2/charts-core.md §3.3).

export interface LinesFrame {
  // The plot area, without any margin.
  readonly width: number;
  readonly height: number;
  // "none" (no ticks, for a sparkline), "nice" (round ticks) or "data" (0 and
  // the largest figure). Default "nice".
  readonly yAxis?: "none" | "nice" | "data";
  // About this many ticks in "nice" mode; default 4.
  readonly tickCount?: number;
  // The domain spans at least this.
  readonly minTop?: number;
  // "edge" (default): the first period on the left edge, the last on the
  // right, as a sparkline. "band": each period at its band's center, as
  // columns sit, so lines and columns over the same periods line up.
  readonly x?: "edge" | "band";
  // Each series' gaps in a lane of their own, an equal share of the plot's
  // height in series order, so runs of two series never draw over each other.
  readonly gapLanes?: boolean;
  // Which periods get an axis label, as the columns' frame says (§3.1).
  readonly labels?: { readonly width?: number; readonly maxLabels?: number; readonly keepLast?: boolean };
}

interface PointBase {
  // `series:period`, unique in the chart.
  readonly id: string;
  // The period's key.
  readonly key: string;
  readonly index: number;
}

export interface DrawnPoint extends PointBase {
  readonly kind: "known" | "partial";
  readonly x: number;
  readonly y: number;
  readonly value: number;
  readonly coverage?: Coverage;
  readonly estimated: boolean;
  readonly simulated: boolean;
}

// No x and no y: an unknown point is not drawn, and is never 0.
export interface UnknownPoint extends PointBase {
  readonly kind: "unknown";
  readonly reason: string;
  readonly coverage?: Coverage;
}

export type LinePoint = DrawnPoint | UnknownPoint;

// A maximal sequence of points that are not unknown. A line is drawn within a
// run and never joins two; a run of one point is a dot.
export interface LineRun {
  readonly from: number;
  readonly to: number;
  readonly points: readonly DrawnPoint[];
  readonly dot: boolean;
}

export interface SeriesLayout {
  readonly key: string;
  readonly label: string;
  // One per period from the series' start, in the periods' order.
  readonly points: readonly LinePoint[];
  readonly runs: readonly LineRun[];
  // The last point that is drawn, for a direct label; null when none is.
  readonly last: DrawnPoint | null;
}

export interface LineGapMarker extends GapMarker {
  readonly series: string;
}

export interface LinesLayout {
  readonly kind: "lines";
  readonly width: number;
  readonly height: number;
  readonly baselineY: number;
  readonly domain: readonly [number, number];
  readonly ticks: readonly { readonly value: number; readonly y: number }[];
  readonly series: readonly SeriesLayout[];
  // One per run of adjacent unknown points of a series, series by series.
  readonly gaps: readonly LineGapMarker[];
  readonly referenceLines: readonly { readonly key: string; readonly label: string; readonly value: number; readonly y: number }[];
  // At `position × step` from the left in "band" mode; in "edge" mode a
  // period's center (index + 0.5) is its point, clamped to the plot.
  readonly markers: readonly { readonly key: string; readonly kind: string; readonly label: string; readonly x: number }[];
  // Every period's x, drawn or not: where a crosshair or tooltip sits.
  readonly xs: readonly number[];
  // The periods that get a label, at their points' x.
  readonly axisLabels: readonly { readonly index: number; readonly key: string; readonly label: string; readonly x: number }[];
}

const MAX_EXTENT = 1e6;
const MAX_TICKS = 20;
const MAX_TOP = 1e15;
// The smallest axis span the scale kit accepts (charts-core.md §6).
const MIN_SPAN = 1e-15;

function checkRange(value: number | undefined, what: string, min: number, max: number, { minExclusive = false, integer = false } = {}): void {
  if (value === undefined) return;
  const below = minExclusive ? !(value > min) : !(value >= min);
  if (!Number.isFinite(value) || below || value > max || (integer && !Number.isInteger(value))) {
    throw new RangeError(`${what} must be ${integer ? "an integer " : ""}${minExclusive ? "above" : "from"} ${min} ${minExclusive ? "and at most" : "to"} ${max}, got ${value}`);
  }
}

// Every bound is checked before any arithmetic on the frame.
function checkFrame(frame: LinesFrame): void {
  checkRange(frame.width, "width", 0, MAX_EXTENT, { minExclusive: true });
  checkRange(frame.height, "height", 0, MAX_EXTENT, { minExclusive: true });
  checkRange(frame.tickCount, "tickCount", 0, MAX_TICKS, { integer: true });
  checkRange(frame.minTop, "minTop", 0, MAX_TOP);
}

export function layoutLines(model: LinesModel, frame: LinesFrame, kit: ScaleKit = scaleKit): LinesLayout {
  checkFrame(frame);
  const { width, height } = frame;
  const count = model.periods.length;
  const band = frame.x === "band";
  // One step between neighbors; a lone period takes the whole width and sits
  // in the middle. In band mode a step is a band's width.
  const step = band ? width / Math.max(1, count) : count > 1 ? width / (count - 1) : width;
  const xOf = (index: number) => (band ? (index + 0.5) * step : count > 1 ? index * step : width / 2);
  // A marker's position counts periods from the axis' left edge, so a period's
  // center is at index + 0.5: in "edge" mode that is the period's point.
  const markerX = (position: number) => (band ? position * step : count > 1 ? Math.min(width, Math.max(0, (position - 0.5) * step)) : width / 2);
  const laneHeight = frame.gapLanes === true ? height / model.series.length : height;

  // Unknown points take no part in the axis; reference lines do, so they stay on it.
  const dataMax = maxOf(model.series.flatMap(startedData));
  const spanning = [...(dataMax === null ? [] : [dataMax]), ...model.referenceLines.map((line) => line.value), ...(frame.minTop === undefined ? [] : [frame.minTop])];
  const top = spanning.reduce<number | null>((max, value) => (max === null || value > max ? value : max), null);
  const usable = top !== null && top >= MIN_SPAN ? top : null;
  const span = usable ?? 1;
  const axis = frame.yAxis ?? "nice";
  const domain: [number, number] = axis === "nice" ? kit.niceDomain(0, span) : [0, span];
  const rawTicks = axis === "none" ? [] : axis === "nice" ? kit.ticks(domain[0], domain[1], frame.tickCount ?? 4) : usable === null ? [0] : [0, usable];
  // A count is whole: the in-between ticks of a small axis are not.
  const ticks = model.unit === "count" ? rawTicks.filter(Number.isInteger) : rawTicks;
  const y = kit.linearScale(domain, [height, 0]);

  const gaps: LineGapMarker[] = [];
  const series = model.series.map((input, seriesIndex): SeriesLayout => {
    const { key: seriesKey, label, data } = input;
    // A series that has not started has no point there, not an unknown one.
    const points = data.flatMap((datum, index): LinePoint[] => (index < startOf(input) ? [] : [pointOf(datum, index)]));
    function pointOf(datum: (typeof data)[number], index: number): LinePoint {
      const base = { id: `${seriesKey}:${model.periods[index]!.key}`, key: model.periods[index]!.key, index };
      const coverage = datum.coverage === undefined ? {} : { coverage: datum.coverage };
      if (datum.kind === "unknown") return { kind: "unknown", ...base, reason: datum.reason, ...coverage };
      return { kind: datum.kind, ...base, x: xOf(index), y: y.map(datum.value), value: datum.value, ...coverage, estimated: datum.estimated, simulated: datum.simulated };
    }
    const runs: LineRun[] = [];
    let run: DrawnPoint[] = [];
    let unknownRun: UnknownPoint[] = [];
    const closeRun = () => {
      if (run.length > 0) runs.push({ from: run[0]!.index, to: run[run.length - 1]!.index, points: run, dot: run.length === 1 });
      run = [];
    };
    const closeGap = () => {
      const first = unknownRun[0];
      const last = unknownRun[unknownRun.length - 1];
      if (first !== undefined && last !== undefined) {
        // From half a step before the first unknown point to half a step after the last.
        const left = Math.max(0, xOf(first.index) - step / 2);
        const right = Math.min(width, xOf(last.index) + step / 2);
        gaps.push({ series: seriesKey, from: first.index, to: last.index, keys: unknownRun.map((point) => point.key), rect: { x: left, y: frame.gapLanes === true ? seriesIndex * laneHeight : 0, width: right - left, height: laneHeight }, label: UNKNOWN_TEXT });
      }
      unknownRun = [];
    };
    for (const point of points) {
      if (point.kind === "unknown") {
        closeRun();
        unknownRun.push(point);
      } else {
        closeGap();
        run.push(point);
      }
    }
    closeRun();
    closeGap();
    const lastRun = runs[runs.length - 1];
    return { key: seriesKey, label, points, runs, last: lastRun === undefined ? null : lastRun.points[lastRun.points.length - 1]! };
  });

  return {
    kind: "lines",
    width,
    height,
    baselineY: height,
    domain,
    ticks: ticks.map((value) => ({ value, y: y.map(value) })),
    series,
    gaps,
    referenceLines: model.referenceLines.map((line) => ({ key: line.key, label: line.label, value: line.value, y: y.map(line.value) })),
    markers: model.markers.map((marker) => ({ key: marker.key, kind: marker.kind, label: marker.label, x: markerX(marker.position) })),
    xs: model.periods.map((_, index) => xOf(index)),
    axisLabels:
      count === 0
        ? []
        : kit
            .thinLabels({ count, step: width / count, labelWidth: frame.labels?.width ?? 0, ...(frame.labels?.maxLabels === undefined ? {} : { maxLabels: frame.labels.maxLabels }), keepLast: frame.labels?.keepLast ?? false })
            .map((index) => ({ index, key: model.periods[index]!.key, label: model.periods[index]!.label, x: xOf(index) })),
  };
}
