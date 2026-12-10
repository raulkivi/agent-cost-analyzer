// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { maxOf } from "../value/datum.js";
import { checkedLines, lines, startedData, type LineSeriesInput, type LinesInput, type LinesModel } from "./model.js";

// Small multiples (charts-core.md §7, W18): one compact lines chart per
// series over the same periods, on a scale shared by all or each on its own,
// with one table for all of them. More series than one lines chart can show
// apart, because each is drawn alone.

export interface SmallMultipleSeries extends LineSeriesInput {
  // The panel's own name (its chart's accessible name).
  readonly title: string;
}

export interface SmallMultiplesInput extends Omit<LinesInput, "series" | "referenceLines"> {
  readonly series: readonly SmallMultipleSeries[];
}

export interface SmallMultiplesModel extends Omit<LinesModel, "kind" | "series"> {
  readonly kind: "small-multiples";
  readonly series: readonly SmallMultipleSeries[];
}

// A grid past this is a list, not a chart.
export const MAX_PANELS = 100;

export function smallMultiples(input: SmallMultiplesInput): SmallMultiplesModel {
  for (const series of input.series) {
    if (series.title.trim() === "") throw new RangeError(`series ${series.key} title cannot be empty`);
  }
  return { ...checkedLines(input, MAX_PANELS), kind: "small-multiples", series: input.series };
}

// One single-series lines chart per series, with the shared periods and markers.
export function smallMultiplePanels(model: SmallMultiplesModel): LinesModel[] {
  return model.series.map((series) =>
    lines({
      title: series.title,
      unit: model.unit,
      periodLabel: model.periodLabel,
      coverageNoun: model.coverageNoun,
      periods: model.periods,
      series: [{ key: series.key, label: series.label, data: series.data, ...(series.start === undefined ? {} : { start: series.start }) }],
      markers: model.markers,
      coverageBy: model.coverageBy,
    }),
  );
}

// The shared scale's top: the largest drawn figure of every series (a panel's
// frame takes it as `minTop`); null when nothing is known, never 0.
export function sharedTop(model: SmallMultiplesModel): number | null {
  return maxOf(model.series.flatMap(startedData));
}
