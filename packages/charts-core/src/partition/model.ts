// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { known, MAX_ABS_VALUE, partial, type ChartUnit, type Datum } from "../value/datum.js";
import { summarize, type ChartSummary } from "../value/summary.js";

// Partition (docs/plans/ledger-v2/charts-core.md §3.6): a whole split into
// named parts, drawn as one segmented bar. Used by the chat view's system
// prompt split (C02). The part left over once the known parts are taken from
// a known total is an "Other" row; a part with no figure is unknown, never 0.

export interface PartitionPartInput {
  readonly key: string;
  // What the part's legend and table row say.
  readonly label: string;
  // Known, or unknown with its reason; a part has no "partly known" form.
  readonly datum: Datum;
}

export interface PartitionInput {
  // Names the chart and captions its table.
  readonly title: string;
  readonly unit: ChartUnit;
  // Heads the table's first column ("Component").
  readonly partLabel: string;
  // Heads the table's figure column ("Tokens").
  readonly valueLabel: string;
  // What the part count counts; "component" by default.
  readonly coverageNoun?: string;
  // The whole, which may be unknown while some parts are known.
  readonly total: Datum;
  readonly parts: readonly PartitionPartInput[];
}

export interface PartitionRow {
  readonly key: string;
  readonly label: string;
  readonly datum: Datum;
}

export interface PartitionModel {
  readonly kind: "partition";
  readonly title: string;
  readonly unit: ChartUnit;
  readonly partLabel: string;
  readonly valueLabel: string;
  readonly coverageNoun: string;
  // The whole as the chart can vouch for it: partial when a part is unknown.
  readonly total: Datum;
  // The parts in the caller's order, then "Other" when there is a remainder.
  readonly rows: readonly PartitionRow[];
}

// More parts than any legend can show.
export const MAX_PARTS = 1_000;
// The key of the remainder row, so a caller's part cannot take it.
export const OTHER_KEY = "other";
const OTHER_LABEL = "Other";

function checkText(value: string, what: string): void {
  if (value.trim() === "") throw new RangeError(`${what} cannot be empty`);
}

// The whole, from what the parts and the given total say. A part with no
// figure may hold any share of the whole, so the total is only a floor then.
function totalOf(given: Datum, parts: readonly PartitionPartInput[], knownSum: number): Datum {
  if (parts.length === 0) return given;
  const knownCount = parts.filter(({ datum }) => datum.kind === "known").length;
  const estimated = given.kind !== "unknown" && given.estimated;
  if (knownCount === parts.length) return given.kind === "unknown" ? known(knownSum, { estimated }) : given;
  if (knownCount === 0 && given.kind === "unknown") return given;
  const floor = given.kind === "unknown" ? knownSum : Math.max(given.value, knownSum);
  return partial(floor, { ...(knownCount > 0 ? { coverage: { known: knownCount, total: parts.length } } : {}), estimated });
}

export function partition(input: PartitionInput): PartitionModel {
  checkText(input.title, "title");
  checkText(input.partLabel, "partLabel");
  checkText(input.valueLabel, "valueLabel");
  const coverageNoun = input.coverageNoun ?? "component";
  checkText(coverageNoun, "coverageNoun");
  if (input.parts.length > MAX_PARTS) throw new RangeError(`at most ${MAX_PARTS} parts, got ${input.parts.length}`);
  if (input.total.kind !== "unknown" && !(input.total.value >= 0 && input.total.value <= MAX_ABS_VALUE)) throw new RangeError(`total must be from 0 to ${MAX_ABS_VALUE}, got ${input.total.value}`);
  const seen = new Set<string>();
  let knownSum = 0;
  for (const part of input.parts) {
    checkText(part.key, "part key");
    if (part.key === OTHER_KEY || seen.has(part.key)) throw new RangeError(`part key ${part.key} is reserved or repeats`);
    seen.add(part.key);
    if (part.datum.kind === "partial") throw new RangeError(`part ${part.key} cannot be partly known`);
    if (part.datum.kind === "known") {
      if (part.datum.value < 0) throw new RangeError(`part ${part.key} cannot be negative, got ${part.datum.value}`);
      knownSum += part.datum.value;
    }
  }
  const remainder = input.total.kind === "unknown" ? 0 : input.total.value - knownSum;
  return {
    kind: "partition",
    title: input.title,
    unit: input.unit,
    partLabel: input.partLabel,
    valueLabel: input.valueLabel,
    coverageNoun,
    total: totalOf(input.total, input.parts, knownSum),
    rows: [...input.parts.map(({ key, label, datum }) => ({ key, label, datum })), ...(remainder > 0 ? [{ key: OTHER_KEY, label: OTHER_LABEL, datum: known(remainder, { estimated: input.total.kind !== "unknown" && input.total.estimated }) }] : [])],
  };
}

export type PartitionSummary = ChartSummary;

// Counts the caller's parts: the remainder is derived, not a part.
export function partitionSummary(model: PartitionModel): PartitionSummary {
  return summarize(model.rows.filter((row) => row.key !== OTHER_KEY));
}

