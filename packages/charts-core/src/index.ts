// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// @agent-cost-analyzer/charts-core: the chart models, the missing-data
// model and the table data that every chart renderer draws from
// (docs/plans/ledger-v2/charts-core.md). No React, no DOM, no styles.

export {
  drawnValue,
  fromCoverage,
  fromNullable,
  isIdle,
  known,
  maxOf,
  partial,
  sumOf,
  unknown,
  type ChartUnit,
  type Coverage,
  type CoverageInput,
  type Datum,
  type DatumOptions,
  type KnownDatum,
  type PartialDatum,
  type UnknownDatum,
} from "./value/datum.js";
export { coverageText, PARTLY_KNOWN_TEXT, UNKNOWN_TEXT } from "./value/words.js";
export { alignToPeriods, type AbsentRule, type AlignedDatum, type Period } from "./value/align.js";
export type { StackPart, StackSeries } from "./value/stack.js";
export type { ChartSummary } from "./value/summary.js";
export {
  columnsOverTime,
  columnsOverTimeSummary,
  type ChartNote,
  type ColumnMarker,
  type ColumnsOverTimeInput,
  type ColumnsOverTimeModel,
  type ColumnsOverTimeSummary,
  type ModelColumn,
  type ReferenceLine,
  type StackedPeriod,
} from "./columns-over-time/model.js";
export {
  layoutColumnsOverTime,
  type ColumnSlot,
  type ColumnsFrame,
  type ColumnsLayout,
  type GapMarker,
  type KnownSlot,
  type PartialSlot,
  type Rect,
  type Segment,
  type UnknownSlot,
} from "./columns-over-time/layout.js";
export { columnsOverTimeTable } from "./columns-over-time/table.js";
export {
  bars,
  barsSummary,
  type BarRowInput,
  type BarRowModel,
  type BarsInput,
  type BarsModel,
  type BarsSummary,
} from "./bars/model.js";
export { layoutBars, type BarSlot, type BarsFrame, type BarsLayout, type KnownBarSlot, type PartialBarSlot, type UnknownBarSlot } from "./bars/layout.js";
export { barsTable } from "./bars/table.js";
export { lines, linesSummary, runningTotal, startedData, startOf, type LineSeriesInput, type LinesInput, type LinesModel, type LinesSummary } from "./lines/model.js";
export { layoutLines, type DrawnPoint, type LineGapMarker, type LinePoint, type LineRun, type LinesFrame, type LinesLayout, type SeriesLayout, type UnknownPoint } from "./lines/layout.js";
export { linesTable } from "./lines/table.js";
export { partition, partitionSummary, OTHER_KEY, type PartitionInput, type PartitionModel, type PartitionPartInput, type PartitionRow, type PartitionSummary } from "./partition/model.js";
export { layoutPartition, type KnownPartSlot, type PartitionFrame, type PartitionLayout, type PartitionSlot, type UnknownPartSlot } from "./partition/layout.js";
export { partitionTable } from "./partition/table.js";
export { timeline, timelineSummary, type TimelineEventInput, type TimelineInput, type TimelineModel, type TimelineSummary } from "./timeline/model.js";
export { layoutTimeline, type TimelineFrame, type TimelineLayout, type TimelineMark } from "./timeline/layout.js";
export { timelineTable } from "./timeline/table.js";
export { sharedTop, smallMultiplePanels, smallMultiples, type SmallMultipleSeries, type SmallMultiplesInput, type SmallMultiplesModel } from "./lines/small-multiples.js";
export { waterfall, waterfallSummary, waterfallValueText, type WaterfallInput, type WaterfallModel, type WaterfallStepInput, type WaterfallSummary } from "./waterfall/model.js";
export {
  layoutWaterfall,
  type KnownWaterfallSlot,
  type PartialWaterfallSlot,
  type UnknownWaterfallSlot,
  type WaterfallConnector,
  type WaterfallDirection,
  type WaterfallFrame,
  type WaterfallLayout,
  type WaterfallSlot,
} from "./waterfall/layout.js";
export { waterfallTable } from "./waterfall/table.js";
export { toTable, type ChartModel } from "./table/to-table.js";
export type { CellState, ChartTable, TableAnnotation, TableCell, TableRow, ValueFormatter } from "./table/chart-table.js";
export type { BandLayout, BandOptions, LabelOptions, LinearScale, ScaleKit, Span } from "./scale/contract.js";
export { scaleKit } from "./scale/scale-kit.js";
export { periodsBetween, type BucketSize } from "./scale/periods.js";
