// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// The table twin of a chart (docs/plans/ledger-v2/charts-core.md §4): the
// same figures as text, built from the same model object the renderer
// draws, so the chart and its "View as table" cannot disagree.

// known, partial and unknown are a figure's kind; note is any other text.
export type CellState = "known" | "partial" | "unknown" | "note";

export interface TableCell {
  readonly text: string;
  readonly state: CellState;
}

export interface TableRow {
  readonly key: string;
  // The row's label, rendered as its row header.
  readonly header: string;
  // One per entry of ChartTable.columns.
  readonly cells: readonly TableCell[];
  // The kind of the row's whole figure, when its first cell is only one part
  // of it (a stacked row); otherwise the first cell's state is the row's.
  readonly state?: CellState;
}

// A line under the rows that is not a period: a reference line or a marker.
export interface TableAnnotation {
  readonly key: string;
  readonly header: string;
  readonly text: string;
}

export interface ChartTable {
  // The chart's name.
  readonly caption: string;
  // The header of the first column, which holds each row's label.
  readonly rowHeader: string;
  readonly columns: readonly string[];
  // One per layout slot, in the same order and with the same key.
  readonly rows: readonly TableRow[];
  readonly footer?: TableRow;
  readonly annotations: readonly TableAnnotation[];
}

// Formats a figure in the chart's unit, with the chart's rounding. The
// caller passes ui-kit's formatter: the core depends on domain only.
export type ValueFormatter = (value: number) => string;
