// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

export interface ScrubberColumn {
  kind: "known" | "unknown";
  height: number;
}

export interface ScrubberLayout {
  columnWidth: number;
  gap: number;
  turnsPerColumn: number;
}

export const SCRUBBER_GAP = 2;
export const MIN_GAPPED_COLUMN_WIDTH = 3;
export const MIN_KNOWN_HEIGHT = 2;

const MAX_STRIP_HEIGHT = 200;
const MIN_STRIP_HEIGHT = 8;
const MAX_TURNS = 100000;
const MAX_STRIP_WIDTH = 10000;
const MIN_STRIP_WIDTH = 1;
const MAX_COST = 1e12;

export function scrubberColumns(
  costs: readonly (number | null)[],
  stripHeight: number,
): ScrubberColumn[] {
  // Bounds are checked before any arithmetic so an out-of-range input can never
  // produce a silently wrong layout.
  if (
    !Number.isInteger(stripHeight) ||
    stripHeight < MIN_STRIP_HEIGHT ||
    stripHeight > MAX_STRIP_HEIGHT
  ) {
    throw new RangeError(
      `stripHeight must be an integer between ${MIN_STRIP_HEIGHT} and ${MAX_STRIP_HEIGHT}, got ${stripHeight}`,
    );
  }
  if (costs.length > MAX_TURNS) {
    throw new RangeError(
      `costs must have at most ${MAX_TURNS} entries, got ${costs.length}`,
    );
  }

  // Spread-based max would blow the argument stack at 100000 entries.
  let max = 0;
  for (let i = 0; i < costs.length; i++) {
    const cost = costs[i];
    if (cost === null) continue;
    if (!Number.isFinite(cost) || cost < 0 || cost > MAX_COST) {
      throw new RangeError(
        `costs[${i}] must be null or a finite number between 0 and ${MAX_COST}, got ${cost}`,
      );
    }
    if (cost > max) max = cost;
  }

  const unknownHeight = Math.round(stripHeight / 2);
  const columns: ScrubberColumn[] = [];
  for (const cost of costs) {
    if (cost === null) {
      columns.push({ kind: "unknown", height: unknownHeight });
    } else if (max === 0 || cost === 0) {
      columns.push({ kind: "known", height: 0 });
    } else {
      // Divide before multiplying so 1e12 keeps precision in the ratio.
      const scaled = Math.round((cost / max) * stripHeight);
      columns.push({
        kind: "known",
        height: Math.max(MIN_KNOWN_HEIGHT, scaled),
      });
    }
  }
  return columns;
}

export function scrubberLayout(
  turnCount: number,
  stripWidth: number,
): ScrubberLayout {
  if (
    !Number.isInteger(stripWidth) ||
    stripWidth < MIN_STRIP_WIDTH ||
    stripWidth > MAX_STRIP_WIDTH
  ) {
    throw new RangeError(
      `stripWidth must be an integer between ${MIN_STRIP_WIDTH} and ${MAX_STRIP_WIDTH}, got ${stripWidth}`,
    );
  }
  if (!Number.isInteger(turnCount) || turnCount < 0 || turnCount > MAX_TURNS) {
    throw new RangeError(
      `turnCount must be an integer between 0 and ${MAX_TURNS}, got ${turnCount}`,
    );
  }
  if (turnCount === 0) {
    return { columnWidth: 0, gap: 0, turnsPerColumn: 1 };
  }

  // Gaps only fit while the remaining column stays visible; unrounded widths
  // keep the strip fully used even when the result is fractional.
  const gapped = (stripWidth - SCRUBBER_GAP * (turnCount - 1)) / turnCount;
  if (gapped >= MIN_GAPPED_COLUMN_WIDTH) {
    return { columnWidth: gapped, gap: SCRUBBER_GAP, turnsPerColumn: 1 };
  }
  const plain = stripWidth / turnCount;
  if (plain >= 1) {
    return { columnWidth: plain, gap: 0, turnsPerColumn: 1 };
  }
  return {
    columnWidth: 1,
    gap: 0,
    turnsPerColumn: Math.ceil(turnCount / stripWidth),
  };
}
