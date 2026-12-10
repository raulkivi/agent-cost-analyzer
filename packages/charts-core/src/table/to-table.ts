// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ColumnsOverTimeModel } from "../columns-over-time/model.js";
import { columnsOverTimeTable } from "../columns-over-time/table.js";
import type { ChartTable, ValueFormatter } from "./chart-table.js";

// Every chart model the core has. Tasks 4.3a and 4.3b add the others; the
// exhaustive switch below then fails to compile until each has its table.
export type ChartModel = ColumnsOverTimeModel;

// The table twin of any chart model, so a renderer or the renderer contract
// test can expose "View as table" without knowing the model's kind.
export function toTable(model: ChartModel, format: ValueFormatter): ChartTable {
  switch (model.kind) {
    case "columns-over-time":
      return columnsOverTimeTable(model, format);
  }
}
