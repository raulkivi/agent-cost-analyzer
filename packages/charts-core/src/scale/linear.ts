// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// The scale contract the chart layouts depend on (contract.ts declares the
// same shape for ScaleKit); declared here so this module stands alone per
// the spec in docs/plans/ledger-v2/charts-core.md §6.2.
export interface LinearScale {
  readonly domain: readonly [number, number];
  readonly range: readonly [number, number];
  // Maps a value linearly; no clamping. A zero-width domain maps to the
  // middle of the range.
  map(value: number): number;
}

const DOMAIN_BOUND = 1e15;
const RANGE_BOUND = 1e6;

// -0 and 0 compare equal, so results pass through here to honor the
// never-return-negative-zero rule.
function noNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function checkPair(name: string, pair: readonly [number, number], bound: number): void {
  for (const [index, label] of [[0, `${name}[0]`], [1, `${name}[1]`]] as const) {
    const value = pair[index];
    if (!Number.isFinite(value) || Math.abs(value) > bound) {
      throw new RangeError(
        `${label} must be a finite number within ±${bound}, got ${String(value)}`,
      );
    }
  }
}

export function linearScale(
  domain: readonly [number, number],
  range: readonly [number, number],
): LinearScale {
  checkPair("domain", domain, DOMAIN_BOUND);
  checkPair("range", range, RANGE_BOUND);
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const domainSpan = d1 - d0;
  const rangeSpan = r1 - r0;
  return {
    // Copies, not aliases: the caller must not be able to move the scale
    // after construction.
    domain: [d0, d1],
    range: [r0, r1],
    map(value: number): number {
      if (!Number.isFinite(value) || Math.abs(value) > DOMAIN_BOUND) {
        throw new RangeError(
          `value must be a finite number within ±${DOMAIN_BOUND}, got ${String(value)}`,
        );
      }
      // A zero-width domain has no slope; the midpoint keeps the result
      // finite instead of dividing by zero.
      if (domainSpan === 0) {
        return noNegativeZero((r0 + r1) / 2);
      }
      return noNegativeZero(r0 + ((value - d0) / domainSpan) * rangeSpan);
    },
  };
}