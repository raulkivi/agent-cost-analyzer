// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ChartTable } from "../table/chart-table.js";
import type { TimelineModel } from "./model.js";

// The table twin of the timeline (charts-core.md §4): a row per event, oldest
// first, with its kind and full description. Events have no figure, so there
// is no formatter to take.
export function timelineTable(model: TimelineModel): ChartTable {
  return {
    caption: model.title,
    rowHeader: model.dateLabel,
    columns: ["Kind", "Description"],
    rows: model.events.map((event) => ({
      key: event.key,
      header: event.label,
      cells: [
        { text: event.kind, state: "note" },
        { text: event.description, state: "note" },
      ],
    })),
    annotations: [],
  };
}
