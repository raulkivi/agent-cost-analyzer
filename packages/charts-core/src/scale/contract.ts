// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// The scale and tick functions the chart layouts depend on (dependency
// inversion). Task 4.1b implements them as pure, bounds-checked modules to
// the exact spec in docs/plans/ledger-v2/charts-core.md §6; until then the
// layouts use the small defaults in ./provisional.ts.

export interface LinearScale {
  readonly domain: readonly [number, number];
  readonly range: readonly [number, number];
  // Maps a value linearly; no clamping. A zero-width domain maps to the
  // middle of the range.
  map(value: number): number;
}

export interface BandOptions {
  readonly count: number;
  // The width to share among the bands.
  readonly width: number;
  // Below it the bands stop shrinking and the content grows past `width`.
  readonly minStep?: number;
  // Bar width = clamp(step × barFraction − barInset, minBar, maxBar), never wider than the step.
  readonly barFraction?: number;
  readonly barInset?: number;
  readonly minBar?: number;
  readonly maxBar?: number;
}

export interface Span {
  readonly x: number;
  readonly width: number;
}

export interface BandLayout {
  readonly step: number;
  readonly contentWidth: number;
  readonly barWidth: number;
  // One per band, left to right: the band and the bar centered in it.
  readonly bands: readonly Span[];
  readonly bars: readonly Span[];
}

export interface LabelOptions {
  readonly count: number;
  readonly step: number;
  // The widest label plus its gap, in the step's units; 0 when labels never collide.
  readonly labelWidth?: number;
  // At most this many labels; absent for no budget.
  readonly maxLabels?: number;
  // Always label the last band too (and drop a pick that would crowd it).
  readonly keepLast?: boolean;
}

export interface ScaleKit {
  linearScale(domain: readonly [number, number], range: readonly [number, number]): LinearScale;
  // Widens [start, stop] to round tick steps (d3's `nice`, default count 10).
  niceDomain(start: number, stop: number, count?: number): [number, number];
  // Round values from start to stop, about `count` of them (d3's `ticks`).
  ticks(start: number, stop: number, count: number): number[];
  bandLayout(options: BandOptions): BandLayout;
  // The indexes of the bands that get an axis label, ascending.
  thinLabels(options: LabelOptions): number[];
}
