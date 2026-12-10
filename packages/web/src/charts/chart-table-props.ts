// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ChartTable } from "@agent-cost-analyzer/charts-core";
import type { ChartDataTableProps } from "./ChartDataTable.js";

// The core's table twin as the props of ChartDataTable: the texts are the
// core's, so the table says what the model says (unknown stays "unknown").
// The footer follows the rows; annotations (reference lines, markers) come
// last, one row each, with their text in the first value column.
export function chartTableProps(table: ChartTable): ChartDataTableProps {
  const blanks = table.columns.slice(1).map(() => "");
  return {
    caption: table.caption,
    rowHeader: table.rowHeader,
    columns: [...table.columns],
    rows: [
      ...[...table.rows, ...(table.footer === undefined ? [] : [table.footer])].map((row) => ({ key: row.key, header: row.header, cells: row.cells.map((cell) => cell.text) })),
      ...table.annotations.map((note) => ({ key: note.key, header: note.header, cells: [note.text, ...blanks] })),
    ],
  };
}
