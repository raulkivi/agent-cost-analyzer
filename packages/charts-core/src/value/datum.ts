// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Currency } from "@agent-cost-analyzer/domain";

// The value model (docs/plans/ledger-v2/charts-core.md §2): one datum is
// known, partly known (a lower bound) or unknown (with a reason). Unknown
// has no value field at all, so no code path can read it as 0 (architecture
// constraint 6).

// A chart's unit is a tag on the model, never mixed within one scale. AI
// Credits and USD are the domain's currencies; the rest are plain measures.
export type ChartUnit = Currency | "tokens" | "count" | "percent" | "index";

// How many of the underlying items (turns by default) carry a figure.
export interface Coverage {
  readonly known: number;
  readonly total: number;
}

export interface KnownDatum {
  readonly kind: "known";
  readonly value: number;
  readonly coverage?: Coverage;
  // A token count behind it is a local-tokenizer estimate.
  readonly estimated: boolean;
  // A replay figure, not a measured one.
  readonly simulated: boolean;
}

// Known for some items only: `value` is what is known so far, a floor.
export interface PartialDatum {
  readonly kind: "partial";
  readonly value: number;
  readonly coverage?: Coverage;
  readonly estimated: boolean;
  readonly simulated: boolean;
}

export interface UnknownDatum {
  readonly kind: "unknown";
  readonly reason: string;
  readonly coverage?: Coverage;
  readonly simulated: boolean;
}

export type Datum = KnownDatum | PartialDatum | UnknownDatum;

export interface DatumOptions {
  readonly coverage?: Coverage;
  readonly estimated?: boolean;
  readonly simulated?: boolean;
}

// Far above any cost or token count the product reads, and well inside the
// integers a double holds exactly, so sums stay exact for whole counts.
export const MAX_ABS_VALUE = 1e15;
export const MAX_COUNT = 1e9;

function checkValue(value: number, what: string): void {
  if (!Number.isFinite(value) || Math.abs(value) > MAX_ABS_VALUE) {
    throw new RangeError(`${what} must be a finite number within ±${MAX_ABS_VALUE}, got ${value}`);
  }
}

function checkCoverage(coverage: Coverage): void {
  const { known, total } = coverage;
  // Range checks first, before any comparison between the two counts.
  for (const [name, count] of [
    ["known", known],
    ["total", total],
  ] as const) {
    if (!Number.isInteger(count) || count < 0 || count > MAX_COUNT) {
      throw new RangeError(`coverage.${name} must be an integer from 0 to ${MAX_COUNT}, got ${count}`);
    }
  }
  if (known > total) throw new RangeError(`coverage.known (${known}) cannot exceed coverage.total (${total})`);
}

function checkReason(reason: string): void {
  if (reason.trim() === "") throw new RangeError("an unknown figure needs a reason");
}

const withCoverage = (coverage: Coverage | undefined) => (coverage === undefined ? {} : { coverage: { known: coverage.known, total: coverage.total } });

export function known(value: number, options: DatumOptions = {}): KnownDatum {
  checkValue(value, "a known value");
  if (options.coverage !== undefined) {
    checkCoverage(options.coverage);
    if (options.coverage.known !== options.coverage.total) {
      throw new RangeError("a known figure covers every item; use partial() for some of them");
    }
  }
  return { kind: "known", value, ...withCoverage(options.coverage), estimated: options.estimated === true, simulated: options.simulated === true };
}

export function partial(value: number, options: DatumOptions = {}): PartialDatum {
  checkValue(value, "a partial value");
  if (value < 0) throw new RangeError(`a partial value is a lower bound and cannot be negative, got ${value}`);
  if (options.coverage !== undefined) {
    checkCoverage(options.coverage);
    if (!(options.coverage.known > 0 && options.coverage.known < options.coverage.total)) {
      throw new RangeError("a partial figure covers some items, not none and not all");
    }
  }
  return { kind: "partial", value, ...withCoverage(options.coverage), estimated: options.estimated === true, simulated: options.simulated === true };
}

export function unknown(reason: string, options: Omit<DatumOptions, "estimated"> = {}): UnknownDatum {
  checkReason(reason);
  if (options.coverage !== undefined) {
    checkCoverage(options.coverage);
    if (options.coverage.known !== 0) throw new RangeError("an unknown figure has no known items");
    // No items at all is an idle period: a known 0, not an unknown.
    if (options.coverage.total === 0) throw new RangeError("a period with no items is idle, a known 0; use known(0)");
  }
  return { kind: "unknown", reason, ...withCoverage(options.coverage), simulated: options.simulated === true };
}

export interface CoverageInput {
  // The sum over the known items; null when none is known.
  readonly value: number | null;
  readonly known: number;
  readonly total: number;
  // Said when no item is known.
  readonly reason: string;
  readonly estimated?: boolean;
  readonly simulated?: boolean;
}

// A domain MeasureTotal or CostTotal (value, knownTurns, turns) as a datum:
// no items is idle (a known 0), items with nothing known is unknown, some
// known is partial, all known is known.
export function fromCoverage(input: CoverageInput): Datum {
  const coverage = { known: input.known, total: input.total };
  checkCoverage(coverage);
  const flags = { estimated: input.estimated === true, simulated: input.simulated === true };
  if (input.total === 0) {
    if (input.value !== null && input.value !== 0) throw new RangeError(`a period with no items has no value, got ${input.value}`);
    return known(0, { coverage, ...flags });
  }
  if (input.known === 0) {
    if (input.value !== null) throw new RangeError(`no known item cannot sum to ${input.value}`);
    return unknown(input.reason, { coverage, simulated: flags.simulated });
  }
  if (input.value === null) throw new RangeError(`${input.known} known items need a value`);
  return input.known < input.total ? partial(input.value, { coverage, ...flags }) : known(input.value, { coverage, ...flags });
}

export function fromNullable(value: number | null, reason: string): Datum {
  return value === null ? unknown(reason) : known(value);
}

// The figure a renderer draws: the value, or the known part of a partial one.
export function drawnValue(datum: Datum): number | null {
  return datum.kind === "unknown" ? null : datum.value;
}

// A known 0 over no items: a period with no activity, which some renderers
// write as "0 turns" rather than draw.
export function isIdle(datum: Datum): boolean {
  return datum.kind === "known" && datum.coverage?.total === 0;
}

// The largest drawn figure; unknown data take no part, so a chart of
// unknowns has no maximum (null), not a maximum of 0.
export function maxOf(data: readonly Datum[]): number | null {
  let max: number | null = null;
  for (const datum of data) {
    const value = drawnValue(datum);
    if (value !== null && (max === null || value > max)) max = value;
  }
  return max;
}

// A total over parts. All known: known. None with a value: unknown with the
// first reason. Otherwise a partial lower bound. Coverage adds up only when
// every part has one; a total never guesses the items it cannot count.
export function sumOf(data: readonly Datum[]): Datum {
  let value = 0;
  let valued = 0;
  let allKnown = true;
  let firstReason: string | undefined;
  let coverage: { known: number; total: number } | undefined = { known: 0, total: 0 };
  let estimated = false;
  let simulated = false;
  for (const datum of data) {
    if (datum.kind === "unknown") {
      firstReason ??= datum.reason;
    } else {
      value += datum.value;
      valued += 1;
      estimated ||= datum.estimated;
    }
    if (datum.kind !== "known") allKnown = false;
    simulated ||= datum.simulated;
    coverage = coverage === undefined || datum.coverage === undefined ? undefined : { known: coverage.known + datum.coverage.known, total: coverage.total + datum.coverage.total };
  }
  const options = { ...(data.length > 0 && coverage !== undefined ? { coverage } : {}), estimated, simulated };
  if (allKnown) return known(value, options);
  // Idle parts carry a value (0) but no known item: with only those and
  // unknown parts, nothing is known, so the total is unknown, not 0.
  if (valued === 0 || options.coverage?.known === 0) {
    return unknown(firstReason!, { ...(options.coverage === undefined ? {} : { coverage: options.coverage }), simulated });
  }
  return partial(value, options);
}
