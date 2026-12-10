// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// Round tick steps and domains, per docs/plans/ledger-v2/charts-core.md §6.
// Written from the spec, not copied from d3, so the bounds checks and the
// divide-never-multiply tick rule stay explicit.

// A step search result. In the power-negative branch a tick is k / scale
// (scale is `inv`); in the power-non-negative branch it is k * scale
// (scale is `inc`). The branch matters because the two rules are not
// algebraically identical in floating point.
interface TickStep {
  readonly negativePower: boolean;
  readonly scale: number;
  readonly i1: number;
  readonly i2: number;
}

const UPPER_BOUND = 1e15;
const MIN_SPAN = 1e-15;
const MAX_COUNT = 100;

// -0 and 0 compare equal, so results pass through here to honor the
// never-return-negative-zero rule.
function noNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}

// Checks run in signature order, before any arithmetic, per the general
// rules. Each failure names the offending argument.
function checkDomain(start: number, stop: number): void {
  if (!Number.isFinite(start) || Math.abs(start) > UPPER_BOUND) {
    throw new RangeError(`start must be a finite number within ±${UPPER_BOUND}`);
  }
  if (!Number.isFinite(stop) || Math.abs(stop) > UPPER_BOUND) {
    throw new RangeError(`stop must be a finite number within ±${UPPER_BOUND}`);
  }
  const span = Math.abs(stop - start);
  if (span !== 0 && span < MIN_SPAN) {
    throw new RangeError(`span |stop - start| must be 0 or at least ${MIN_SPAN}, got ${span}`);
  }
}

function checkCount(count: number): void {
  if (!Number.isInteger(count) || count < 0 || count > MAX_COUNT) {
    throw new RangeError(`count must be an integer from 0 to ${MAX_COUNT}, got ${count}`);
  }
}

// One pass of the step search, valid only for lo < hi and count > 0.
function searchOnce(lo: number, hi: number, count: number): TickStep {
  const step = (hi - lo) / count;
  const power = Math.floor(Math.log10(step));
  const error = step / 10 ** power;
  const factor =
    error >= Math.sqrt(50) ? 10 : error >= Math.sqrt(10) ? 5 : error >= Math.sqrt(2) ? 2 : 1;
  if (power < 0) {
    const inv = 10 ** -power / factor;
    let i1 = Math.round(lo * inv);
    let i2 = Math.round(hi * inv);
    if (i1 / inv < lo) i1 += 1;
    if (i2 / inv > hi) i2 -= 1;
    return { negativePower: true, scale: inv, i1, i2 };
  }
  const inc = 10 ** power * factor;
  let i1 = Math.round(lo / inc);
  let i2 = Math.round(hi / inc);
  if (i1 * inc < lo) i1 += 1;
  if (i2 * inc > hi) i2 -= 1;
  return { negativePower: false, scale: inc, i1, i2 };
}

// The spec's search: with count 1 the first pass may find no tick inside
// the domain (i2 < i1), so retry once with count 2.
function search(lo: number, hi: number, count: number): TickStep {
  const first = searchOnce(lo, hi, count);
  if (count === 1 && first.i2 < first.i1) {
    return searchOnce(lo, hi, 2);
  }
  return first;
}

// Walks the indexes from `first` to `last` inclusive, either direction.
function tickValues(found: TickStep, first: number, last: number): number[] {
  const values: number[] = [];
  const step = first <= last ? 1 : -1;
  for (let k = first; ; k += step) {
    // Divide in the negative-power branch: 3 * 0.1 is
    // 0.30000000000000004 while 3 / 10 is 0.3.
    values.push(found.negativePower ? noNegativeZero(k / found.scale) : noNegativeZero(k * found.scale));
    if (k === last) break;
  }
  return values;
}

export function ticks(start: number, stop: number, count: number): number[] {
  checkDomain(start, stop);
  checkCount(count);
  if (count === 0) return [];
  if (start === stop) return [noNegativeZero(start)];
  if (stop < start) {
    // Search ascending, then walk the indexes down so a loop that always
    // ascends cannot pass.
    const found = search(stop, start, count);
    if (found.i2 < found.i1) return [];
    return tickValues(found, found.i2, found.i1);
  }
  const found = search(start, stop, count);
  if (found.i2 < found.i1) return [];
  return tickValues(found, found.i1, found.i2);
}

export function niceDomain(start: number, stop: number, count = 10): [number, number] {
  checkDomain(start, stop);
  checkCount(count);
  if (count === 0 || start === stop) {
    return [noNegativeZero(start), noNegativeZero(stop)];
  }
  // Work on the ascending pair; reverse the result at the end when the
  // input was reversed.
  let currentLo = Math.min(start, stop);
  let currentHi = Math.max(start, stop);
  let previous: TickStep | undefined;
  let converged = false;
  // At most 10 passes; two equal steps in a row mean the domain sits on
  // the step and no further widening can help.
  for (let pass = 0; pass < 10; pass += 1) {
    const found = search(currentLo, currentHi, count);
    if (previous && previous.negativePower === found.negativePower && previous.scale === found.scale) {
      converged = true;
      break;
    }
    if (found.negativePower) {
      currentLo = Math.floor(currentLo * found.scale) / found.scale;
      currentHi = Math.ceil(currentHi * found.scale) / found.scale;
    } else {
      currentLo = Math.floor(currentLo / found.scale) * found.scale;
      currentHi = Math.ceil(currentHi / found.scale) * found.scale;
    }
    previous = found;
  }
  // Without two equal steps in a row the loop never converged, so the
  // input domain stands unchanged.
  if (!converged) {
    return [noNegativeZero(start), noNegativeZero(stop)];
  }
  return stop < start
    ? [noNegativeZero(currentHi), noNegativeZero(currentLo)]
    : [noNegativeZero(currentLo), noNegativeZero(currentHi)];
}