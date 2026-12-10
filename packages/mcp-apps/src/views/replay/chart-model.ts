// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { known, lines, unknown, type ChartTable, type Datum, type LinesModel, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import type { Currency } from "@agent-cost-analyzer/domain";
import type { ReplayFigure, ReplayTurnRow } from "../../view-models/index.js";

// What U12's per-turn chart draws, as the chart core's lines model (board
// Replay, plan §9.2 Q5): measured and simulated over the same turns. A turn
// with no figure is unknown in that series, never 0 (constraint 6); the core
// breaks the line there and marks the run. Pure.

export const MEASURED = "measured";
export const SIMULATED = "simulated";
const UNIT_LABEL: Record<Currency, string> = { AI_CREDITS: "AI Credits", USD: "USD" };
const CACHE_HEADER = "Cache";

export const unitLabelOf = (unit: Currency): string => UNIT_LABEL[unit];

// Why a turn has no figure in a series; a datum's reason cannot be empty.
function reasonOf(turn: ReplayTurnRow, series: typeof MEASURED | typeof SIMULATED): string {
  const figure = series === MEASURED ? turn.measured : turn.simulated;
  if (series === SIMULATED && !turn.replayed) return `not replayed: ${turn.notReplayedReason ?? "no reason given"}`;
  return figure.unknownNote ?? "no figure for this turn";
}

function datumOf(turn: ReplayTurnRow, series: typeof MEASURED | typeof SIMULATED): Datum {
  const figure: ReplayFigure = series === MEASURED ? turn.measured : turn.simulated;
  return figure.amount === null ? unknown(reasonOf(turn, series)) : known(figure.amount);
}

export function replayModel(turns: readonly ReplayTurnRow[], unit: Currency): LinesModel {
  return lines({
    title: `${UNIT_LABEL[unit]} per turn`,
    unit,
    periodLabel: "Turn",
    periods: turns.map((turn) => ({ key: String(turn.turnIndex), label: String(turn.turnIndex), longLabel: `Turn ${turn.turnIndex}` })),
    series: [
      { key: MEASURED, label: "Measured", data: turns.map((turn) => datumOf(turn, MEASURED)) },
      { key: SIMULATED, label: "Simulated", data: turns.map((turn) => datumOf(turn, SIMULATED)) },
    ],
  });
}

// The figures' own text, so the chart, its tooltips and its table cannot round differently.
export function replayFormat(turns: readonly ReplayTurnRow[]): ValueFormatter {
  const texts = new Map(turns.flatMap((turn) => [turn.measured, turn.simulated].flatMap((figure) => (figure.amount === null ? [] : [[figure.amount, figure.text] as const]))));
  return (value) => texts.get(value) ?? String(value);
}

// The core's table plus the Cache column the view keeps: each replayed turn's
// cache outcome. The core's table has no per-row free text, so the column is
// added here, after the core's own columns (charts-core.md §3.1a).
export function replayTable(table: ChartTable, turns: readonly ReplayTurnRow[]): ChartTable {
  const outcomes = new Map(turns.map((turn) => [String(turn.turnIndex), turn.replayed ? (turn.outcomeText ?? "") : ""]));
  return {
    ...table,
    columns: [...table.columns, CACHE_HEADER],
    rows: table.rows.map((row) => ({ ...row, cells: [...row.cells, { text: outcomes.get(row.key) ?? "", state: "note" as const }] })),
  };
}

// A gap band's tooltip: the turns, then why they have no figure in that series.
export function gapTitle(turns: readonly ReplayTurnRow[], series: typeof MEASURED | typeof SIMULATED, keys: readonly string[]): string {
  const missing = turns.filter((turn) => keys.includes(String(turn.turnIndex)));
  const first = missing[0]!.turnIndex;
  const last = missing[missing.length - 1]!.turnIndex;
  const label = missing.length === 1 ? `Turn ${first}` : missing.length === 2 ? `Turns ${first} and ${last}` : `Turns ${first} to ${last}`;
  const word = series === SIMULATED ? "not replayed" : "measured unknown";
  const reasons = [...new Set(missing.map((turn) => (series === SIMULATED && !turn.replayed ? (turn.notReplayedReason ?? "") : reasonOf(turn, series))))];
  return `${label}: ${word}, ${reasons.length === 1 ? reasons[0] : `for ${reasons.length} reasons`}`;
}

// The chart's accessible name: role="img" hides each point's <title> from
// assistive tech, so the name carries the series, the size, the peak, the
// turns not replayed and how many figures are unknown.
export function describeReplayChart(turns: readonly ReplayTurnRow[], unit: Currency, model: string): string {
  const parts = [`${UNIT_LABEL[unit]} per turn, measured and simulated on ${model}`, `${turns.length} ${turns.length === 1 ? "turn" : "turns"}`];
  const peak = turns.reduce<ReplayTurnRow | undefined>((best, turn) => (turn.measured.amount !== null && (best === undefined || turn.measured.amount > (best.measured.amount ?? -Infinity)) ? turn : best), undefined);
  const anyKnown = turns.some((turn) => turn.measured.amount !== null || turn.simulated.amount !== null);
  if (!anyKnown) parts.push("no figure known");
  if (peak !== undefined) parts.push(`highest measured ${peak.measured.text} at turn ${peak.turnIndex}`);
  const missed = turns.filter((turn) => !turn.replayed).length;
  if (missed > 0) parts.push(`${missed} ${missed === 1 ? "turn" : "turns"} not replayed`);
  const figures = turns.filter((turn) => turn.measured.amount === null).length + turns.filter((turn) => turn.simulated.amount === null).length;
  if (figures > 0) parts.push(`${figures} ${figures === 1 ? "figure" : "figures"} unknown`);
  return parts.join("; ");
}
