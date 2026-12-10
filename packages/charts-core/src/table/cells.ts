// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Datum } from "../value/datum.js";
import { PARTLY_KNOWN_TEXT, UNKNOWN_TEXT } from "../value/words.js";
import type { StackPart, StackSeries } from "../value/stack.js";
import type { TableCell, ValueFormatter } from "./chart-table.js";

// The cells every chart table writes the same way (charts-core.md §4).

export function valueCell(datum: Datum, format: ValueFormatter): TableCell {
  return datum.kind === "unknown" ? { text: UNKNOWN_TEXT, state: "unknown" } : { text: format(datum.value), state: datum.kind };
}

// What the value alone does not say: why it is missing, that it is only
// partly known when no count says so, that it is an estimate or simulated.
export function noteOf(datum: Datum): string {
  const notes: string[] = [];
  if (datum.kind === "unknown") notes.push(datum.reason);
  if (datum.kind === "partial" && datum.coverage === undefined) notes.push(PARTLY_KNOWN_TEXT);
  if (datum.kind !== "unknown" && datum.estimated) notes.push("estimate");
  if (datum.simulated) notes.push("simulated");
  return notes.join("; ");
}


// A stacked row's note: why a part is missing, then what the whole adds to
// that. A column with no known part says only its own reason.
export function stackNote(series: readonly StackSeries[], datum: Datum, parts: readonly StackPart[] | undefined): string {
  const labelOf = (key: string) => series.find((item) => item.key === key)!.label;
  const missing = datum.kind === "unknown" ? [] : (parts ?? []).flatMap((part) => (part.datum.kind === "unknown" ? [`${labelOf(part.series)}: ${part.datum.reason}`] : []));
  return [noteOf(datum), ...missing].filter((note) => note !== "").join("; ");
}
