// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// Band layout for categorical chart axes, per the spec in
// docs/plans/ledger-v2/charts-core.md §6.3. Bands are the equal cells a
// category occupies; the bar is the visible column centered inside one.

export interface BandOptions {
  readonly count: number;
  // The width to share among the bands.
  readonly width: number;
  // Below it the bands stop shrinking and the content grows past width.
  readonly minStep?: number;
  // Bar width = min(step, max(minBar, min(maxBar, step × barFraction − barInset))).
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
  readonly bands: readonly Span[];
  readonly bars: readonly Span[];
}

const MAX_COUNT = 10000;
const MAX_WIDTH = 1e6;
const MAX_OPTION = 1e4;

// -0 and 0 compare equal, so results pass through here to honor the
// never-return-negative-zero rule.
function noNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}

export function bandLayout(options: BandOptions): BandLayout {
  const count = options.count;
  const width = options.width;
  const minStep = options.minStep ?? 0;
  const barFraction = options.barFraction ?? 1;
  const barInset = options.barInset ?? 0;
  const minBar = options.minBar ?? 0;
  const maxBar = options.maxBar ?? MAX_OPTION;
  // Checks run in signature order, before any arithmetic, per the general
  // rules. Each failure names the offending argument.
  if (!Number.isInteger(count) || count < 0 || count > MAX_COUNT) {
    throw new RangeError(`count must be an integer from 0 to ${MAX_COUNT}, got ${count}`);
  }
  if (!Number.isFinite(width) || width <= 0 || width > MAX_WIDTH) {
    throw new RangeError(
      `width must be a finite number above 0 and at most ${MAX_WIDTH}, got ${width}`,
    );
  }
  if (!Number.isFinite(minStep) || minStep < 0 || minStep > MAX_OPTION) {
    throw new RangeError(`minStep must be from 0 to ${MAX_OPTION}, got ${minStep}`);
  }
  if (!Number.isFinite(barFraction) || barFraction <= 0 || barFraction > 1) {
    throw new RangeError(`barFraction must be above 0 and at most 1, got ${barFraction}`);
  }
  if (!Number.isFinite(barInset) || barInset < 0 || barInset > MAX_OPTION) {
    throw new RangeError(`barInset must be from 0 to ${MAX_OPTION}, got ${barInset}`);
  }
  if (!Number.isFinite(minBar) || minBar < 0 || minBar > MAX_OPTION) {
    throw new RangeError(`minBar must be from 0 to ${MAX_OPTION}, got ${minBar}`);
  }
  if (!Number.isFinite(maxBar) || maxBar < minBar || maxBar > MAX_OPTION) {
    throw new RangeError(`maxBar must be from minBar (${minBar}) to ${MAX_OPTION}, got ${maxBar}`);
  }
  if (count === 0) {
    return { step: 0, contentWidth: 0, barWidth: 0, bands: [], bars: [] };
  }
  const step = Math.max(minStep, width / count);
  const contentWidth = step * count;
  // The clamps run inside out: barFraction shrinks the step, barInset
  // trims a fixed amount, minBar and maxBar keep the result sane, and the
  // step itself is the hard cap so a bar never covers its neighbor.
  const barWidth = Math.min(
    step,
    Math.max(minBar, Math.min(maxBar, step * barFraction - barInset)),
  );
  const bands: Span[] = [];
  const bars: Span[] = [];
  for (let i = 0; i < count; i += 1) {
    // i × step per band; adding steps up would accumulate drift.
    const x = noNegativeZero(i * step);
    bands.push({ x, width: noNegativeZero(step) });
    bars.push({ x: noNegativeZero(x + (step - barWidth) / 2), width: noNegativeZero(barWidth) });
  }
  return {
    step: noNegativeZero(step),
    contentWidth: noNegativeZero(contentWidth),
    barWidth: noNegativeZero(barWidth),
    bands,
    bars,
  };
}