// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { preferredSessionBasis, usageCostFigures, type CostBasis, type Currency, type Turn } from "@agent-cost-analyzer/domain";
import { formatAiCreditsValue } from "./format-ai-credits.js";
import { formatUsd } from "./ai-credits-usd.js";
import { scrubberColumns, scrubberLayout } from "./scrubber-columns.js";

// The timeline scrubber's per-turn cost strip (Ledger v2 step 10, owner
// decisions 2026-12-12). Pure, so the rules are tested without rendering:
// - one cost basis for the whole session (D3's order over all turns), so
//   heights compare fairly; a turn with no figure on it is unknown;
// - unknown is never 0: a hatched column at half the strip height;
// - every turn is visible; below 1px a turn, neighbors share a column that
//   shows the highest cost among them.

export interface ScrubberTurn {
  // On the session's basis and currency; null when unknown.
  cost: number | null;
  compaction: boolean;
}

export interface ScrubberSeries {
  basis: CostBasis | null;
  currency: Currency | null;
  turns: ScrubberTurn[];
}

export function scrubberSeries(turns: readonly Turn[]): ScrubberSeries {
  const rows = turns.map((turn) => usageCostFigures(turn.usage));
  const basis = preferredSessionBasis(rows);
  const figures = basis === null ? [] : rows.map((row) => row[basis]);
  const first = figures.find((figure) => figure.known);
  const currency = first?.known ? first.currency : null;
  return {
    basis,
    currency,
    turns: turns.map((turn, index) => {
      const figure = figures[index];
      // A figure in another currency is never put on the same scale.
      const cost = figure?.known && figure.currency === currency ? figure.amount : null;
      return { cost, compaction: turn.triggeredEvent === "compaction" };
    }),
  };
}

const UNKNOWN_TEXT = "cost unknown";
const COMPACTED_TEXT = "context compacted";

// "5.37 AI Credits", "$0.42 priced cost", or "cost unknown".
export function scrubberCostText(cost: number | null, series: Pick<ScrubberSeries, "basis" | "currency">): string {
  if (cost === null || series.basis === null) return UNKNOWN_TEXT;
  const amount = series.currency === "AI_CREDITS" ? `${formatAiCreditsValue(cost)} AI Credits` : formatUsd(cost);
  return series.basis === "billed" ? amount : `${amount} ${series.basis} cost`;
}

// The slider's value: "Turn 3 of 8: 5.37 AI Credits".
export function scrubberValueText(series: ScrubberSeries, turnIndex: number): string {
  const turn = series.turns[turnIndex];
  const cost = scrubberCostText(turn?.cost ?? null, series);
  return `Turn ${turnIndex + 1} of ${series.turns.length}: ${cost}${turn?.compaction ? `, ${COMPACTED_TEXT}` : ""}`;
}

export interface StripColumn {
  // The first and last turn (0-based) the column covers.
  first: number;
  last: number;
  kind: "known" | "unknown";
  height: number;
  compaction: boolean;
  title: string;
}

export interface ScrubberStrip {
  gap: number;
  turnsPerColumn: number;
  columns: StripColumn[];
}

function columnTitle(series: ScrubberSeries, first: number, last: number, cost: number | null, someUnknown: boolean, compaction: boolean): string {
  const extras = [compaction ? COMPACTED_TEXT : undefined];
  if (first === last) return [`Turn ${first + 1}: ${scrubberCostText(cost, series)}`, ...extras].filter(Boolean).join(", ");
  const range = `Turns ${first + 1}–${last + 1}`;
  if (cost === null) return [`${range}: ${UNKNOWN_TEXT}`, ...extras].filter(Boolean).join(", ");
  return [`${range}: highest ${scrubberCostText(cost, series)}`, someUnknown ? `some ${UNKNOWN_TEXT}` : undefined, ...extras].filter(Boolean).join(", ");
}

export function scrubberStrip(series: ScrubberSeries, stripWidth: number, stripHeight: number): ScrubberStrip {
  const count = series.turns.length;
  const { gap, turnsPerColumn } = scrubberLayout(count, stripWidth);
  const groups: { first: number; last: number; cost: number | null; someUnknown: boolean; compaction: boolean }[] = [];
  for (let first = 0; first < count; first += turnsPerColumn) {
    const last = Math.min(first + turnsPerColumn, count) - 1;
    let cost: number | null = null;
    let someUnknown = false;
    let compaction = false;
    for (let index = first; index <= last; index++) {
      const turn = series.turns[index]!;
      if (turn.cost === null) someUnknown = true;
      else if (cost === null || turn.cost > cost) cost = turn.cost;
      compaction ||= turn.compaction;
    }
    groups.push({ first, last, cost, someUnknown, compaction });
  }
  const heights = scrubberColumns(
    groups.map((group) => group.cost),
    stripHeight,
  );
  return {
    gap,
    turnsPerColumn,
    columns: groups.map((group, index) => ({
      first: group.first,
      last: group.last,
      kind: heights[index]!.kind,
      height: heights[index]!.height,
      compaction: group.compaction,
      title: columnTitle(series, group.first, group.last, group.cost, group.someUnknown, group.compaction),
    })),
  };
}

// Before the strip is measured (and where the host has no ResizeObserver).
const DEFAULT_STRIP_WIDTH = 600;
const MAX_STRIP_WIDTH = 10000;

// scrubberLayout takes whole pixels between 1 and 10,000; no width yet (or a
// hidden strip, which reports 0) takes the default.
export function scrubberStripWidth(measured: number | undefined): number {
  if (measured === undefined || !(measured > 0)) return DEFAULT_STRIP_WIDTH;
  return Math.min(MAX_STRIP_WIDTH, Math.max(1, Math.floor(measured)));
}

// The turn under a click `offset` pixels from the strip's left edge: the
// column there, or the first turn of a shared column; null for no strip.
export function turnAtOffset(offset: number, width: number, columnCount: number, turnsPerColumn: number, turnCount: number): number | null {
  if (columnCount <= 0 || turnCount <= 0 || !(width > 0)) return null;
  const column = Math.min(columnCount - 1, Math.max(0, Math.floor((offset / width) * columnCount)));
  return Math.min(column * turnsPerColumn, turnCount - 1);
}

// The slider's keys (WAI-ARIA slider pattern): the arrows move one turn, Home
// and End jump to the ends; null for any other key.
export function turnForKey(key: string, current: number, turnCount: number): number | null {
  if (turnCount <= 0) return null;
  const last = turnCount - 1;
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return Math.min(last, current + 1);
    case "ArrowLeft":
    case "ArrowDown":
      return Math.max(0, current - 1);
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return null;
  }
}
