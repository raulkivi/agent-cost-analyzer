// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { noteOf, valueCell } from "../table/cells.js";
import type { ChartTable, TableCell, TableRow, ValueFormatter } from "../table/chart-table.js";
import type { Datum } from "../value/datum.js";
import { coverageText } from "../value/words.js";
import { layoutPartition } from "./layout.js";
import type { PartitionModel } from "./model.js";

const SHARE_HEADER = "Share";
const NOTE_HEADER = "Note";
const TOTAL_KEY = "total";

// Shares do not depend on the frame's size, so any valid frame gives them.
const SHARE_FRAME = { width: 100 };

const shareText = (share: number) => `${share.toFixed(1)}%`;

// The table twin of the partition (charts-core.md §4): the figure, share and
// note of each part in the model's order, then a Total row that reads as
// partly known, with how many parts are known, when a part is unknown.
export function partitionTable(model: PartitionModel, format: ValueFormatter): ChartTable {
  const shares = new Map(layoutPartition(model, SHARE_FRAME).slots.flatMap((slot) => (slot.kind === "known" ? [[slot.key, slot.share] as const] : [])));
  const noteFor = (datum: Datum) => [noteOf(datum), datum.coverage === undefined || datum.kind === "unknown" ? "" : coverageText(datum.coverage, model.coverageNoun)].filter((note) => note !== "").join("; ");
  const withNote = model.rows.some(({ datum }) => noteFor(datum) !== "") || noteFor(model.total) !== "";
  const note = (datum: Datum): TableCell[] => (withNote ? [{ text: noteFor(datum), state: "note" }] : []);
  const row = (key: string, header: string, datum: Datum, share: string): TableRow => ({
    key,
    header,
    cells: [valueCell(datum, format), { text: share, state: "note" }, ...note(datum)],
  });
  const hasShares = shares.size > 0;
  return {
    caption: model.title,
    rowHeader: model.partLabel,
    columns: [model.valueLabel, SHARE_HEADER, ...(withNote ? [NOTE_HEADER] : [])],
    rows: model.rows.map(({ key, label, datum }) => row(key, label, datum, shares.has(key) ? shareText(shares.get(key)!) : "")),
    footer: { ...row(TOTAL_KEY, "Total", model.total, hasShares ? shareText(100) : ""), state: model.total.kind },
    annotations: [],
  };
}
