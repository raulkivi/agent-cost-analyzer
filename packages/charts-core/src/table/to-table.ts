// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { barsTable } from "../bars/table.js";
import type { BarsModel } from "../bars/model.js";
import type { ColumnsOverTimeModel } from "../columns-over-time/model.js";
import { columnsOverTimeTable } from "../columns-over-time/table.js";
import type { LinesModel } from "../lines/model.js";
import { linesTable } from "../lines/table.js";
import type { PartitionModel } from "../partition/model.js";
import { partitionTable } from "../partition/table.js";
import type { TimelineModel } from "../timeline/model.js";
import { timelineTable } from "../timeline/table.js";
import type { ChartTable, ValueFormatter } from "./chart-table.js";

// Every chart model the core has. Task 4.4 adds the partition and the timeline; 4.3b adds the others; the
// exhaustive switch below then fails to compile until each has its table.
export type ChartModel = ColumnsOverTimeModel | BarsModel | LinesModel | PartitionModel | TimelineModel;

// The table twin of any chart model, so a renderer or the renderer contract
// test can expose "View as table" without knowing the model's kind.
export function toTable(model: ChartModel, format: ValueFormatter): ChartTable {
  switch (model.kind) {
    case "columns-over-time":
      return columnsOverTimeTable(model, format);
    case "bars":
      return barsTable(model, format);
    case "lines":
      return linesTable(model, format);
    case "partition":
      return partitionTable(model, format);
    case "timeline":
      return timelineTable(model);
  }
}
