// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// Label thinning for category axes, per the spec in
// docs/plans/ledger-v2/charts-core.md §6.4. A stride picks every n-th
// index; keepLast trades a near-last pick for the last index itself so
// the final category always carries a label.

export interface LabelOptions {
  readonly count: number;
  // The on-screen spacing between adjacent category labels.
  readonly step: number;
  // The room one label needs; a stride keeps labels about this far apart.
  readonly labelWidth?: number;
  readonly maxLabels?: number;
  readonly keepLast?: boolean;
}

const MAX_COUNT = 10000;
const MAX_STEP = 1e6;
const MAX_LABEL_WIDTH = 1e6;
const MAX_LABELS = 10000;

export function thinLabels(options: LabelOptions): number[] {
  const count = options.count;
  const step = options.step;
  const labelWidth = options.labelWidth ?? 0;
  const maxLabels = options.maxLabels;
  const keepLast = options.keepLast ?? false;
  // Checks run in signature order, before any arithmetic, per the general
  // rules. Each failure names the offending argument.
  if (!Number.isInteger(count) || count < 0 || count > MAX_COUNT) {
    throw new RangeError(`count must be an integer from 0 to ${MAX_COUNT}, got ${count}`);
  }
  if (count === 0) {
    // With no labels to place, any finite step is harmless; only
    // NaN and Infinity are rejected.
    if (!Number.isFinite(step)) {
      throw new RangeError(`step must be a finite number when count is 0, got ${step}`);
    }
  } else if (!Number.isFinite(step) || step <= 0 || step > MAX_STEP) {
    throw new RangeError(
      `step must be a finite number above 0 and at most ${MAX_STEP} when count is above 0, got ${step}`,
    );
  }
  if (!Number.isFinite(labelWidth) || labelWidth < 0 || labelWidth > MAX_LABEL_WIDTH) {
    throw new RangeError(
      `labelWidth must be a finite number from 0 to ${MAX_LABEL_WIDTH}, got ${labelWidth}`,
    );
  }
  if (
    maxLabels !== undefined &&
    (!Number.isInteger(maxLabels) || maxLabels < 1 || maxLabels > MAX_LABELS)
  ) {
    throw new RangeError(
      `maxLabels must be an integer from 1 to ${MAX_LABELS} or absent, got ${maxLabels}`,
    );
  }
  if (count === 0) return [];
  // Both constraints feed the stride; each candidate applies only when
  // its option is present, and the larger stride wins.
  let stride = 1;
  if (maxLabels !== undefined) {
    stride = Math.max(stride, Math.ceil(count / maxLabels));
  }
  if (labelWidth > 0) {
    stride = Math.max(stride, Math.ceil(labelWidth / step));
  }
  const picks: number[] = [];
  if (!keepLast) {
    for (let index = 0; index < count; index += stride) {
      picks.push(index);
    }
    return picks;
  }
  // keepLast: a pick closer than one stride to the last is dropped in
  // favor of the last. With stride at least 1 the loop condition
  // index + stride <= count - 1 can never pick count - 1 itself, so the
  // appended last is never a duplicate.
  const last = count - 1;
  for (let index = 0; index < count && index + stride <= last; index += stride) {
    picks.push(index);
  }
  picks.push(last);
  return picks;
}