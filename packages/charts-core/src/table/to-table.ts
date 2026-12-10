// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { barsTable } from "../bars/table.js";
import type { BarsModel } from "../bars/model.js";
import type { ColumnsOverTimeModel } from "../columns-over-time/model.js";
import { columnsOverTimeTable } from "../columns-over-time/table.js";
import type { LinesModel } from "../lines/model.js";
import type { SmallMultiplesModel } from "../lines/small-multiples.js";
import { linesTable } from "../lines/table.js";
import type { PartitionModel } from "../partition/model.js";
import { partitionTable } from "../partition/table.js";
import type { TimelineModel } from "../timeline/model.js";
import { timelineTable } from "../timeline/table.js";
import type { WaterfallModel } from "../waterfall/model.js";
import { waterfallTable } from "../waterfall/table.js";
import type { ChartTable, ValueFormatter } from "./chart-table.js";

// Every chart model the core has. Tasks 4.3b (small multiples, waterfall) and 4.4 (partition, timeline) added the others; the
// exhaustive switch below then fails to compile until each has its table.
export type ChartModel = ColumnsOverTimeModel | BarsModel | LinesModel | SmallMultiplesModel | PartitionModel | TimelineModel | WaterfallModel;

// The table twin of any chart model, so a renderer or the renderer contract
// test can expose "View as table" without knowing the model's kind.
export function toTable(model: ChartModel, format: ValueFormatter): ChartTable {
  switch (model.kind) {
    case "columns-over-time":
      return columnsOverTimeTable(model, format);
    case "bars":
      return barsTable(model, format);
    case "lines":
    case "small-multiples":
      return linesTable(model, format);
    case "partition":
      return partitionTable(model, format);
    case "timeline":
      return timelineTable(model);
    case "waterfall":
      return waterfallTable(model, format);
  }
}
