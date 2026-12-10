// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { type DrawnPoint, type LineGapMarker, type LinesModel, type SeriesLayout } from "@agent-cost-analyzer/charts-core";
import type { Currency } from "@agent-cost-analyzer/domain";
import { formatTick } from "@agent-cost-analyzer/ui-kit/lib/cost/cost-format";
import type { ReplayTurnRow } from "../../view-models/index.js";
import { AXIS_TO_PLOT, leftInsetFor } from "../cost-over-time/chart-model.js";
import { LinesChart, linesLayoutFor, type LineStyle, type LinesSpec } from "../charts/lines-chart.js";
import { MIN_LABEL_SPACING } from "../session-cost/TurnChart.js";
import { describeReplayChart, gapTitle, MEASURED, SIMULATED } from "./chart-model.js";
import "./replay.css";

// U12's per-turn chart (board Replay, plan §9.2 Q5), drawn from the chart
// core's lines model by the shared LinesChart. Measured is a solid line with
// filled dots, simulated a dashed line with open diamonds, so the two are
// told apart without color; each carries its own label in the chart, as the
// chart-marks rule asks (a legend alone does not count). A run of turns with
// no figure in a series is a hatched band in that series, and the line breaks.

const WIDTH = 566;
const HEIGHT = 156;
const TOP = 22;
const BASE = 118;

const STYLES: Record<string, LineStyle> = {
  [MEASURED]: { dashed: false, mark: "dot", className: "rp-series rp-series--measured", labelClassName: "rp-label rp-label--measured" },
  [SIMULATED]: { dashed: true, mark: "diamond", className: "rp-series rp-series--simulated", labelClassName: "rp-label rp-label--simulated" },
};
const styleOf = (key: string): LineStyle => STYLES[key] ?? { dashed: false, mark: "dot" };

// The left margin holds the widest tick text, which only the layout's ticks tell.
export function replaySpec(model: LinesModel, unit: Currency): LinesSpec {
  const spec: LinesSpec = { width: WIDTH, height: HEIGHT, left: 0, top: TOP, base: BASE, tickGap: AXIS_TO_PLOT, labelY: HEIGHT - 16, labelWidth: MIN_LABEL_SPACING, captionY: HEIGHT - 2, caption: "turn", frame: { yAxis: "data" } };
  const ticks = linesLayoutFor(model, { ...spec, width: 100 }).ticks.map((tick) => formatTick(tick.value, unit));
  return { ...spec, left: leftInsetFor(ticks) };
}

export function ReplayChart({ lines, turns, unit, model }: { lines: LinesModel; turns: readonly ReplayTurnRow[]; unit: Currency; model: string }) {
  const tickFormat = (value: number) => formatTick(value, unit);
  const figure = (series: SeriesLayout, point: DrawnPoint) => {
    const turn = turns[point.index]!;
    return `Turn ${turn.turnIndex}: ${series.key} ${(series.key === MEASURED ? turn.measured : turn.simulated).text}`;
  };
  const gap = (marker: LineGapMarker) => gapTitle(turns, marker.series === MEASURED ? MEASURED : SIMULATED, marker.keys);
  return <LinesChart model={lines} tickFormat={tickFormat} spec={replaySpec(lines, unit)} styleOf={styleOf} name={describeReplayChart(turns, unit, model)} pointTitle={figure} gapTitle={gap} />;
}
