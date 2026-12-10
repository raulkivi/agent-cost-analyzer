# Ledger v2: chart core

**Last changed:** 2026-12-10 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

The design of `packages/charts-core` for phase 4 of [architecture-plan.md](architecture-plan.md). Task 4.1a built the package, the value model and one complete chart model, columns over time. This document is the source of truth for tasks 4.1b to 4.5.

Inputs: the 37 charts in [chart-register.csv](chart-register.csv), the design system's chart rules ([design-system/README.md](design-system/README.md), components BarChart, CostOverTime, CostWaterfall, ChartTooltip and CompositionBar), and the chart code in `packages/web/src/charts` and `packages/mcp-apps/src/views` at commit `7be74157`.

## 1. Scope and principles

| The core owns | The core does not own |
| --- | --- |
| The value model: known, partly known and unknown figures, their totals and maxima | React, JSX and any component |
| The missing-data rule: what an unknown or partly known slot is, its label and its extent | SVG, HTML and the DOM (`lib` has no `DOM`, so `document` and `window` fail to compile) |
| Scales and tick layout (task 4.1b) | Colors, patterns, fonts, CSS and design tokens |
| Geometry in abstract plot units, y growing downward | Interaction state: hover, focus, selection, zoom |
| The table twin of every chart | Number formatting: the caller passes ui-kit's formatter as a function |
| The inputs of each chart's accessible name (counts, peak) | The wording of accessible names and tooltips |

Principles:

- **One model per geometry kind.** A renderer takes a model and its layout and paints them. It computes no scale, no tick and no missing-data rule.
- **The core depends on domain only.** It imports domain's types (`Currency`) and, from task 4.1b, domain's `bucketsBetween`. It may not import ui-kit, so a formatter comes in as `(value: number) => string`.
- **Unknown has no value.** An unknown datum has no `value` field, so no code path can read it as 0.
- **Range checks come first.** Every public function checks every numeric input before any arithmetic and throws `RangeError` outside the bounds.
- **The table and the drawing come from one model object.** Table rows and layout slots have the same keys in the same order, so they cannot disagree.

**Hatched gap or dashed outline.** The plan says an unknown period is "a hatched gap labeled unknown". The design system says it is "a dashed `color-cost-unknown` outline labeled unknown". The core resolves this in model terms: a layout says "this slot is unknown, here is its extent, and its label is `unknown`". How the extent is painted is the renderer's business and phase 5's. The renderer contract (§5) checks the marker, its extent and the word, never the paint. Section 8 asks the owner for the paint.

## 2. The value model

Implemented in `packages/charts-core/src/value/datum.ts`.

```ts
export type ChartUnit = Currency | "tokens" | "count" | "percent" | "index"; // Currency: "AI_CREDITS" | "USD"

export interface Coverage { readonly known: number; readonly total: number }

export interface KnownDatum {
  readonly kind: "known";
  readonly value: number;
  readonly coverage?: Coverage; // complete: known === total
  readonly estimated: boolean;  // a local-tokenizer estimate
  readonly simulated: boolean;  // a replay figure
}
export interface PartialDatum {
  readonly kind: "partial";
  readonly value: number;       // what is known so far: a lower bound
  readonly coverage?: Coverage; // 0 < known < total
  readonly estimated: boolean;
  readonly simulated: boolean;
}
export interface UnknownDatum {
  readonly kind: "unknown";
  readonly reason: string;      // never empty
  readonly coverage?: Coverage; // known === 0 < total
  readonly simulated: boolean;
}
export type Datum = KnownDatum | PartialDatum | UnknownDatum;
```

Constructors and their bounds:

| Function | Accepts | Throws `RangeError` for |
| --- | --- | --- |
| `known(value, { coverage?, estimated?, simulated? })` | finite `value` within ±1e15, negative allowed (waterfall effects) | NaN, ±Infinity, \|value\| > 1e15, an incomplete coverage |
| `partial(value, { coverage?, ... })` | finite `value` from 0 to 1e15 | a negative value, coverage with `known` 0 or `known` ≥ `total` |
| `unknown(reason, { coverage?, simulated? })` | a non-blank reason | a blank reason, coverage with `known` > 0 or `total` 0 |
| `fromCoverage({ value, known, total, reason, estimated?, simulated? })` | a domain `MeasureTotal` or `CostTotal` | a value that contradicts the counts |
| `fromNullable(value, reason)` | `number \| null` | as `known` and `unknown` |

Coverage counts are integers from 0 to 1e9.

Rules:

- **Idle is a known 0.** A period with no items (no turns) is `known(0, { coverage: { known: 0, total: 0 } })`. `isIdle` tells it apart, so a renderer may write "0 turns" (C04).
- **Unknown is never 0.** A period with items but no known figure is `unknown`. A period the source cannot read at all is `unknown` with no coverage.
- **Partial is a floor plus a marker.** A partly known figure is drawn as its known value from the baseline plus a fixed-size remainder marker on top. The marker means "more, amount unknown", so its size never encodes an amount.
- **Maxima skip unknown.** `maxOf(data)` is the largest drawn value (known or the known part of partial). It is `null` when nothing is known, never 0. A partial value counts at its known part; the layout reserves room for its marker instead.
- **Totals never guess.** `sumOf(data)`: all known gives known; no part with a known item gives unknown with the first reason; anything else gives a partial lower bound. Coverage adds up only when every part has one. `estimated` and `simulated` carry over from any part.
- **No interpolation.** Nothing in the core fills an unknown slot from its neighbors. Lines break at unknown points (§3.3).
- **One unit per scale.** The unit is a tag on the model, not on the datum, so a model cannot mix AI Credits and USD on one axis. A chart that shows both draws two models (the waterfall does this today, one per currency).
- **Absent entries are a decision.** `alignToPeriods(periods, entries, rule)` puts sparse entries on the full axis. The caller states whether a period with no entry is idle or unknown. An entry whose key is not on the axis throws, so no figure is left out silently.

Stacked and multi-series data (tasks 4.3a and 4.3b) reuse `Datum`:

```ts
export interface Series { readonly key: string; readonly label: string; readonly data: readonly Datum[] } // one per period, axis order
export interface StackPart { readonly series: string; readonly datum: Datum }
```

- A stacked column's total is `sumOf(parts)`. An unknown or partial part makes the total partial, and the column gets one remainder marker on top of its known parts.
- The stacked maximum is the largest drawn total.
- A category that is named "unknown" (a tool call's unknown outcome) is a known count, not missing data. Its legend says "unknown outcome".

## 3. The chart models

### 3.0 Inventory and grouping

The table lists every chart in the register with how today's code draws it. File references are to `packages/web/src` and `packages/mcp-apps/src`.

| ID | Geometry | Data shape today | Scale, ticks and layout today | Missing data today | Table today | Duplicate |
| --- | --- | --- | --- | --- | --- | --- |
| W01 | line, sparkline | `Turn[]` | `AiCreditsSparkline.tsx:51-61` d3 linear, no ticks | text "AI Credits: unavailable" unless every turn is known (`App.tsx:793-797`) | yes | C01 shows the same data as columns Implemented in 4.3a; its table also gains a Note column with each unknown turn's reason (§4 puts a reason in Note), and the header's test now looks for "any turn known" instead of "every turn known". |
| W02 | stacked columns | `{key, label, counts}` | `StackedColumns.tsx:63-69` d3 nice, `ticks(4)` integers only, fixed 28 step | unknown outcome is a segment | yes | |
| W03 | horizontal bars, stacked | `{key, label, values}` | `HorizontalBars.tsx:34-35` max of totals, widths in percent | panel hidden without subagent runs | yes | |
| W04 | horizontal bars | as W03 | as W03 | empty text | yes | |
| W05 | horizontal bars, stacked | as W03 | as W03 | empty text | yes | |
| W06 | stacked columns | as W02 | as W02 | calls without a time left out; unknown outcome is a segment | yes | C05 shows failed calls of the same days |
| W07 | horizontal bars, stacked | as W03 | as W03 | panel hidden without origin data | yes | |
| W08 | horizontal bars | as W03 | as W03 | empty text | yes | |
| W09 | horizontal bars, stacked | as W03 | as W03 | empty text | yes | |
| W10 | columns over time | `{key, label, value, note}` | `TrendColumns.tsx:72-82` d3 nice, `ticks(4)`, label thinning by width | day with no known figure left out (`InsightsDashboard.tsx:576-585`) | yes | C03 |
| W11 | horizontal bars, stacked | token sums per type | as W03 | partial sums drawn as complete (`measures.ts:125-133`) | yes | |
| W12 | horizontal bars, stacked | as W03 | as W03 | unknown outcome is a segment | yes | |
| W13 | horizontal bars | as W03 | as W03 | empty text | yes | |
| W14 | horizontal bars | as W03 | as W03 | empty text | yes | |
| W15 | columns over time, markers | `ChartLine` of `ChartPoint` | `CostTimeChart.tsx:181-191` d3 nice, `ticks(4)` | band labeled unknown, hatched cap (`:327-358`); unknown counted as 0 in the max (`:183`) | yes | C04 |
| W16 | line, running total | as W15 | as W15 | unknown adds 0, line holds level (`series-model.ts:112-121`) | yes | |
| W17 | multi-line | as W15 | as W15 | line breaks, band (`CostTimeChart.tsx:99-112`) | yes | |
| W18 | small multiples | as W15 | as W15, `ticks(2)`, shared `yMax` | band, no word in compact mode (`:330`) | shared | |
| W19 | indexed line, reference | as W15 | as W15, reference line in the max | periods before the base are a band | yes | |
| W20 | horizontal bars, share | share per group | as W03 | no known share drawn as 0 (`CompareTab.tsx:202`) | yes | |
| W21 | horizontal bars | cost per vendor | as W03 | unknown cost drawn as 0 (`ProjectTab.tsx:180`) | yes | |
| W22 | horizontal bars | cost per model | as W03 | unknown cost drawn as 0 | yes | |
| W23 | horizontal bars | tokens per type | as W03 | unknown counts summed as 0 (`ProjectTab.tsx:183`) | yes | |
| W24 | waterfall | `WaterfallStep[]` | `Waterfall.tsx:32-39` own linear map, no ticks | no chart without priced turns; note lists unexplained turns | yes | the chat view's cost-change waterfall paints the same model (task 4.4) |
| W25 | range bar | p50, p90 | `EstimatePanel.tsx:85-95` percent of a max | reason text instead of a range | no | chat estimate `RangeBar` (`estimate/range-bar.ts`, not in the register) |
| W26 | horizontal bars, reference | `{value \| null}` per model | `ReplayCompareBars.tsx:31-39` own `niceScale` (1, 2, 5 steps) | the word unknown and its reason | yes | chat `replay/CompareRows.tsx` (not in the register) Implemented in 4.3a with one addition: the number of ticks asked of the shared spec is five, or fewer (2 to 4) when the plot is too narrow for their labels, so a narrow chart keeps the old 0 to 15 look (seven labels of a top of 11.69 ran into each other at about 130 px). The measured line is `data-reference`; an unknown measured total is no line and a table note. |
| W27 | icicle | prompt tree | d3-hierarchy sums, flex rows | malformed prompts flagged | yes | |
| W28 | meter | month-to-date and allowance | `AllowanceMeter.tsx` percent | "at least" open end, hatched and dashed | no | |
| W29 | range input, not a chart | turn index | native input | not applicable | no | |
| C01 | columns with markers | `TurnPoint[]` | `TurnChart.tsx:25-33,53-59` own step, axis 0 and data max | hatched gap per turn | no | W01 data |
| C02 | segmented bar | component token counts | `ContextOverhead.tsx:26-34` percent of span | unknown component has no segment, "Unknown" in the legend | no | |
| C03 | columns over time | `DayPoint[]` | `DailyChart.tsx:39-45` own step, axis 0 and data max, 6 labels | hatched gap per day | no | W10 |
| C04 | columns over time, markers | `ChartBar[]` | `CostChart.tsx:49-56`, `chart-model.ts:62-116` | known, partial cap, hatched gap, "0 turns" | no | W15 |
| C05 | columns over time | `DayPoint[]` | `FailedPerDayChart.tsx:37-43` as C03 | hatched gap; a day with no calls is also a gap (`audit.ts:216`) | yes | W06 data |
| C06 | two-line | `ReplayChartModel` | `ReplayChart.tsx:31-38` own linear | band "not replayed"; line breaks | yes | W17 geometry |
| C07 | timeline with markers | change dates | `timeline-model.ts` | not applicable | no | |
| C08 | range bar in a row | low, high | `SavingsRow.tsx:72-74` percent | not applicable | no | W25 geometry |

Three tick algorithms exist today: d3's `nice` and `ticks` (W02, W10, W15 to W19), `niceScale` (W26) and `niceMax` (chat estimate). The chat charts label 0 and the data maximum only.

The smallest set of core models that covers all 37:

| Model | Charts | Status |
| --- | --- | --- |
| `columns-over-time` (one series, or stacked parts) | W02, W06, W10, W15, W18 (columns), C01, C03, C04, C05 | one series implemented in 4.1a; stacked parts in 4.3a (implemented) |
| `lines` | W01, W16, W17, W18 (lines), W19, C06 | 4.3a (sparkline), 4.3b |
| `bars` (horizontal, one series or stacked, optional reference line) | W03 to W05, W07 to W09, W11 to W14, W20 to W23, W26 | 4.3a (implemented) |
| `waterfall` | W24 | 4.3b |
| `partition` (segmented bar, icicle) | C02, W27 | C02 implemented in 4.4 (`src/partition/`, flat parts only), W27 later |
| `range` (a span on one axis, optional open end) | W25, W28, C08 | later |
| `timeline` (dated events) | C07 | implemented in 4.4 (`src/timeline/`) |
| none | W29 is a native range input | |

Merges considered and rejected: `range` into `bars` (no axis, no categories) and `timeline` into `columns-over-time` (no values).

### 3.1 Columns over time (implemented)

Files: `src/columns-over-time/model.ts`, `layout.ts`, `table.ts`.

```ts
export interface Period { readonly key: string; readonly label: string; readonly longLabel?: string }
export interface AlignedDatum { readonly period: Period; readonly datum: Datum }
export interface ReferenceLine { readonly key: string; readonly value: number; readonly label: string }
export interface ColumnMarker {
  readonly key: string;
  readonly position: number;    // 0 = left edge of the first period, count = right edge of the last
  readonly label: string;       // the short tag
  readonly description: string; // the full sentence, for the table and the accessible name
  readonly kind: string;        // "documented", "observed", "event": a styling hook
}
export interface ColumnsOverTimeInput {
  readonly title: string;          // the chart's name and the table's caption
  readonly unit: ChartUnit;
  readonly periodLabel: string;    // "Day", "Turn"
  readonly valueLabel: string;     // "AI Credits"
  readonly coverageNoun?: string;  // default "turn"
  readonly columns: readonly AlignedDatum[];
  readonly referenceLines?: readonly ReferenceLine[];
  readonly markers?: readonly ColumnMarker[];
  readonly totalsRow?: boolean;
}
export function columnsOverTime(input: ColumnsOverTimeInput): ColumnsOverTimeModel; // kind: "columns-over-time"
```

Model rules: titles are non-blank; period, reference and marker keys are unique; at most 10,000 columns; values are 0 or more (columns grow from a zero baseline); a reference value is finite from 0 to 1e15; a marker sits from 0 to the column count.

```ts
export interface ColumnsFrame {
  readonly width: number;        // plot width, above 0, at most 1e6
  readonly height: number;       // plot height, above 0, at most 1e6
  readonly minStep?: number;     // default 0; above it the content grows past width and the renderer scrolls
  readonly bar?: { fraction?: number; inset?: number; min?: number; max?: number }; // defaults 0.7, 0, 1, 20
  readonly yAxis?: "nice" | "data"; // "nice" (default): round ticks; "data": 0 and the data maximum only
  readonly tickCount?: number;   // integer 0 to 20, default 4
  readonly capHeight?: number;   // remainder marker height, 0 to height / 2, default 8
  readonly minBarHeight?: number; // a value above 0 is never shorter, default 1
  readonly labels?: { width?: number; maxLabels?: number; keepLast?: boolean };
}
export function layoutColumnsOverTime(model, frame, kit = scaleKit): ColumnsLayout;

export type ColumnSlot =
  | { kind: "known"; key; index; band: Rect; bar: Rect; value; idle: boolean; estimated; simulated }
  | { kind: "partial"; key; index; band; bar: Rect; remainder: Rect; value; coverage?; estimated; simulated }
  | { kind: "unknown"; key; index; band; gap: Rect; reason; coverage? };
export interface GapMarker { from: number; to: number; keys: string[]; rect: Rect; label: "unknown" }
export interface ColumnsLayout {
  kind: "columns-over-time";
  width: number;      // the frame's width, or more when minStep needs it
  height: number;
  baselineY: number;  // = height
  domain: [number, number];
  ticks: { value: number; y: number }[];
  slots: ColumnSlot[];  // one per period, model order
  gaps: GapMarker[];    // one per run of adjacent unknown periods
  axisLabels: { index: number; key: string; label: string; x: number }[];
  referenceLines: { key; label; value; y }[];
  markers: { key; kind; label; x }[];
}
```

Layout rules:

- Orientation is vertical; the baseline is 0 at `y = height`.
- The domain top is the largest of the drawn values and the reference lines. Unknown slots take no part. With no top, or a top below 1e-15, the domain is `[0, 1]`.
- `yAxis: "nice"` widens the top with `niceDomain(0, top)` and takes `ticks(0, niceTop, tickCount)`. `yAxis: "data"` keeps `[0, top]` and ticks `[0, top]`, or `[0]` with no top.
- When any slot is partial, the top `capHeight` units are kept free, so every remainder marker fits inside the plot.
- A known or partial bar runs from the baseline to its value, at least `minBarHeight` tall when the value is above 0. A known 0 is a zero-height bar.
- An unknown slot's gap is the bar's width and the full plot height. Adjacent unknown slots also form one `GapMarker`, labeled once.
- Axis labels come from `thinLabels` and sit at each band's center. Markers sit at `position × step`.

Time axes: the caller builds the periods. `alignToPeriods` states how a period with no entry reads: `idle` when the source covers it and nothing ran, `unknown` when the source cannot say. Task 4.1b adds `periodsBetween` (§6.6) to list day, week or month buckets.

Markers implemented in task 4.3b (W15): the model, layout and table had them; 4.3b adds their contract. L9 says the layout has the model's markers, once each, in order and inside the plot; D9 says the DOM has one `[data-marker]` per layout marker (today's cost chart writes the change's date in it). `contractMarkedColumnsModel()` is the fixture: a marker on each edge of the axis and one inside a period. W15 places a price change at its day inside its bucket (`index + (day + 0.5) / days`); a change outside every bucket is a note in the table, off the axis. W15's frame keeps today's columns (`bar: { fraction: 1, inset: 4, max: 24 }`) and today's label stride through `labels.maxLabels` (one label per 64 units of plot).

The inputs of an accessible name: `columnsOverTimeSummary(model)` returns `count`, `peak` (the first highest drawn value, or `null`), `knownCount`, `partialCount`, `unknownCount`, `idleCount`, `estimatedCount` and `simulatedCount`. Renderers word them ("Daily AI Credits, 7 days; highest 4.10 on Oct 3; 2 days unknown").

### 3.1a Chat columns charts (task 4.4: C01, C03, C04, C05)

Implemented in task 4.4 as thin renderers over §3.1 in `packages/mcp-apps/src/views/charts/` (`ColumnsChart`, `useTableToggle`, `daily-spec.ts`), with no change to charts-core:

- Each chart passes a view box, a plot (its left edge, top and baseline) and frame options (`yAxis: "data"`, bar fraction and width bounds, label rule, `capHeight` 12 for C04). The renderer paints the layout and owns no scale, tick or missing-data rule.
- C01's compaction and model-switch events are `ColumnMarker`s of kind `event` named after the turn's key at `position` index + 0.5; the renderer draws a diamond above the column with that key. C04's price changes are markers of kind `documented` and `observed` and the renderer draws a line and a diamond at each one's `x`. Columns needed no marker change in the core.
- A known 0 is still drawn as a 1-unit stub in C01, C03 and C05 (`zeroStub`), as today; C04 draws none. An idle period (`slot.idle`, C04's "0 turns") draws no bar.
- The chat views carry figures already formatted, so the formatter handed to the core is a lookup of each figure's own text (`formatFromTexts`): the axis, the tooltips and the table cannot round differently.
- The gap marker is a `data-unknown` group holding the run's box, each unknown period's hatched bar and the word "unknown" above the plot, so adjacent unknown periods share one word.
- The toggle is the views' own `view-link` button ("View as table", then "Hide table") and the table is the core's `ChartTable` with a screen-reader caption. C05 keeps its toggle in the section head; the other three have it on a row above the chart.
- C05 gains `outcomes` on a day point of the view model (known and total calls) so a day with some outcomes unknown is partial, and a listed day with no calls is a known 0. C04's money views gain `coverage` (known and total turns) for the partial cap's "n of m turns known".
- The contract test is `src/views/charts/columns-chart.contract.test.tsx`: L1 to L5 and D1 to D8 with the table twin, for each chart's own view box.

### 3.3a Chat replay chart (task 4.4: C06)

Implemented in task 4.4 as a thin renderer over §3.3 in `packages/mcp-apps/src/views/charts/lines-chart.tsx` (`LinesChart`) and `views/replay/ReplayChart.tsx`, with no change to charts-core:

- The model has two series, `measured` and `simulated`, over the turns. A turn not replayed is an unknown simulated datum whose reason is "not replayed: <reason>"; a turn with no measured figure is an unknown measured datum.
- The renderer paints the layout (ticks, runs, gap markers, last points) and calls the core's `scaleKit.thinLabels` for the turn labels; the component holds no scale, tick, label-thinning or missing-data rule, and `selectLabelIndices` is gone.
- The core makes gap markers per series. The band for turns not replayed therefore no longer spans both series, and a turn whose measured figure is unknown gets a band of its own: the fixture's turn 5 now has one, where today's chart only broke the line. The band covers the plot (it no longer reaches 8 units above it).
- The table is the core's table of the model with one extra column, `Cache` (each replayed turn's cache outcome), added by `replayTable` after the core's own columns. This deviates from the contract's D6, which compares the headers and rows with the core's table exactly: the core has no per-row free text, so the column cannot come from it without changing the core's rules. The contract test therefore runs the table twin over the core's table alone (`TwinChart`) and the Cache column is tested in `chart-model.test.ts`. The old `TurnTable` is deleted.
- The axis ticks use the money formatter and the table the figures' own text (`replayFormat`), so a tick at a value a turn also has is not given that turn's text.
- The legend's hatched swatch now reads "unknown, for example not replayed". The chart's name adds "n figures unknown" so D5 holds.
- The contract test is `views/replay/ReplayChart.contract.test.tsx`: L1 to L5 and D1 to D8 over a replay with turns not replayed and unknown figures, and over the lines fixture.

### 3.2 Stacked parts (task 4.3a)

`columnsOverTime` gains a second column form, `{ period, parts: StackPart[] }`, next to `{ period, datum }`. The series order is fixed by a `series: { key, label }[]` list on the model.

- A part's segment runs from the running total of the parts below it, in series order.
- Unknown parts draw no segment. The column then has a remainder marker on top and its total is partial.
- Every segment after the first is shortened by the renderer's gap (2 units today), as `StackedColumns` does.
- A count unit (`"count"`) keeps integer ticks only, as `StackedColumns.tsx:67` does today.
- The table has one column per series plus "Total", and a cell per part with the words of §4.

Implemented in task 4.3a (W02, W06), as specified, with these additions:

- The model keeps `series` and, per column, `parts` next to the total `datum`; the layout adds `segments` (one per drawn part, with its rect and kind) to a known or partial slot. The renderer's 2-unit gap between segments stays the renderer's.
- The "Total" column is optional (`totalColumn`, default false) so a port that has no total today keeps its table; the row's `state` (a new optional field of `TableRow`) is the whole figure's kind, because the first cell is only one part. Contract rule L5 reads it, and a new rule L6 checks the segments: one per drawn part and none for an unknown part, in series order, inside the bar.
- A part may be known, partial or unknown, but every series has exactly one part per column; a part the source lacks is written `unknown`, never left out.
- `notes` (a list of key, header and text) puts a statement about what the chart leaves out (W06's calls with no time) after the reference lines and markers in the table's annotations.
- The count-unit rule applies to every columns chart whose unit is `"count"`, not only stacked ones.

### 3.3 Lines (tasks 4.3a and 4.3b)

Input: `title`, `unit`, `periodLabel`, `series: Series[]` (one to eight), `referenceLines`, `markers`, `totalsRow`.

Output per series: `runs: { from, to, points: { index, x, y, kind: "known" | "partial" }[] }[]`, the last known point for a direct label, and per-series `gaps` (runs of unknown points). The plot has the same ticks, domain and gap rules as §3.1.

- A run is a maximal sequence of points that are not unknown. A line never joins two runs.
- A run of one point is a dot.
- A partial point is drawn at its known value with a remainder marker (today's hollow ring, `cost-partial-point`).
- A running total (W16) is built with `sumOf` over the prefix, so every point after an unknown period is partial.
- A sparkline (W01) is the same model with a frame of no axes and no labels.

Implemented in task 4.3a (`src/lines/`) for the sparkline (W01), as specified, with these differences:

- The input has `periods` (a `Period[]`, as in §3.1) next to `series`, and each series' `data` has one datum per period. Values are 0 or more. `valueLabel`, `markers`, `totalsRow` and running totals are not built yet: W15 to W19 (task 4.3b) need them.
- `layoutLines(model, frame)` returns per series `points` (one per period, with an `id` of `series:period`; an unknown point has no `x` and no `y`), `runs` (`from`, `to`, `points`, and `dot` for a run of one) and `last` (the last drawn point, or null). `gaps` is one list on the layout, each marker carrying its `series`, not a list per series. A gap marker runs from half a step before its first unknown point to half a step after its last, clipped to the plot, and spans the plot's height; the per-series band of W17 is 4.3b's.
- x is placed from edge to edge (the first period at 0, the last at the plot's width, a lone period in the middle), as the sparkline does; band centers are 4.3b's.
- The frame is `width`, `height`, `yAxis` (`"none"`, `"nice"` or `"data"`; default `"nice"`), `tickCount` and `minTop`. A partial point is drawn at its known value, with no room reserved for its marker.
- The table has a row per period and a cell per series, with the Coverage and Note columns of §4 (in a chart of several series each note and coverage text says its series).
- The contract: `checkLinesLayout` runs L1 to L7 (L6 is the runs: maximal, in order, a dot for a run of one; L7 is the reference lines) and `checkLinesRenderer` runs D1 to D8. A point's `[data-partial]` and `[data-bar]` key is its `id`. A compact line (the sparkline, `data-compact`) writes no numbers and puts `unknown` in the marker's title and the chart's name ("AI Credits sparkline, 2 turns unknown").

#Implemented in task 4.3b for the cost-over-time lines (W16 to W19), with these additions:

- `runningTotal(data)` gives the running total W16 draws: `sumOf` over each prefix, so an unknown period stays unknown (a gap; it is never added as 0) and every later total, and every total after a partly known period, is partial. Its coverage is the turns known so far.
- The input has `markers` (as §3.1's, with rule L9 and D9) and `coverageBy`: `"series"` (default, each series' coverage in the Coverage cell) or `"period"` (one coverage per period, summed over the series, for series that split the same turns, as the cost chart's table and tooltip say today). Markers follow the reference lines in the table's annotations.
- The frame has `x: "band"` (each period at its band's center, as the columns sit; the default `"edge"` keeps the sparkline), `gapLanes` (each series' gaps in a lane of its own, an equal share of the plot's height in series order: W17's per-series gap, so runs of two series never draw over each other) and `labels` (the columns' label thinning). The layout adds `xs` (every period's x, for the crosshair), `markers` and `axisLabels`.
- In edge mode a marker's position `index + 0.5` is that period's point.
- Small multiples (W18): `smallMultiples(input)` takes up to 100 series (`MAX_PANELS`), each with a panel `title`, and the checks of `lines` otherwise; `smallMultiplePanels` gives one single-series lines model per series, with the shared periods and markers; `sharedTop` is the shared scale's top (the largest drawn figure, null when nothing is known), which each panel's frame takes as `minTop`; `toTable` gives one table for all, as the lines table. A kind of its own rather than a compact frame of `columnsOverTime`, because today's small multiples draw lines.
- A series can start late: `start` (default 0) is its first period. Before it the series has not started, which is "not applicable", not unknown: the layout gives it no point and no gap marker, the summary counts no unknown, the axis ignores that data, the table cell is empty (state `note`) with no note or coverage, and the cost tooltip leaves the series out. §2 defines no such state for a datum, so it is a property of the series, not a fourth datum kind. Rules L1, L2, L5 and L6 read it: no point and no gap marker before the start, an empty cell there. W19 uses it: `costIndexedModel` in web starts each line at its first period with a known, non-zero cost (= 100), so a late line is drawn from there and its unknown periods after that are gaps in its lane, as today's chart drew. An unknown period before a line's base is not drawn either: the index is not defined there (with no known base to divide by), and the Cost over time tab still shows that period as unknown.

### 3.4 Bars (task 4.3a) (task 4.3a)

Input: `title`, `unit`, `categoryLabel`, `series` (one, or stacked parts), `rows: { key, label, parts }[]` in the caller's rank order, `referenceLines`.

Output per row: `segments` (x, width), an optional `remainder` at the bar's end, or a `gap` the width of a fixed unknown marker when the row's total is unknown. Ticks as §3.1 with the axis horizontal. A share chart (W20) uses unit `"percent"` and a domain of `[0, 1]`.

Implemented in task 4.3a (`src/bars/`), as specified, with these additions:

- The model is `bars(input)`: `rows` carry `parts` as the stacked columns do (§3.2: every series has one part, a missing part is `unknown`), the row's `datum` is their total, and `totalColumn` (default true) adds a "Total" column to the table. `reference lines` and `notes` work as in §3.1.
- `layoutBars(model, frame)` has the columns layout's slot shape (`kind`, `band`, `bar`, `segments`, `remainder` or `gap`) turned on its side, with `orientation: "horizontal"`. The frame's `width` is the plot width in any unit; an HTML renderer takes 100 and writes each x and width as a percent of its track.
- `axis` is `"data"` (ticks at 0 and the largest figure), `"nice"` (round ticks, as §3.1) or `"none"` (no ticks, for bars that write their figure at the tip). `minTop` makes the domain span at least that much (today's bars never span less than 1); `domainTop` fixes it (a share on a 0 to 100 scale).
- A partly known row's remainder is a fixed-width marker (`capWidth`, default 4 units) after the bar's end, and when any row is partly known that much of the plot is kept free, so the longest bar is slightly shorter. An unknown row's gap is a fixed-width marker (`gapWidth`, default 8 units) at the row's start. Each unknown row has its own gap marker and says "unknown" itself: rows are separate lines, so the columns' run-merging does not apply.
- The contract: `checkBarsLayout` runs L1 to L6 (L3 now says the remainder is after the bar, not above it) and `checkBarsRenderer` runs D1 to D7. An HTML renderer carries a gap marker's layout box in `data-box="x y width height"` in the layout's units, because it has no SVG `rect` to read.
- Reference lines (W26): the model, layout (`referenceLines` with their `x`) and table (one annotation row each) were built with the model; task 4.3a adds their contract. L7 says the layout has the model's lines, once each in the model's order and inside the plot. D8 says the DOM has one `[data-reference="key"]` per line, and D6 now compares the table's annotation rows (header, then text) after its rows. `contractReferenceBarsModel()` is the fixture: one series, whole, partly known and unknown rows, and a line the axis has to span. The replay renderer asks for `tickCount: 5`, or fewer when its plot is narrow (§7, W26), through `replayTickCount`.

### 3.5 Waterfall (task 4.3b)

Input: `title`, `unit`, `steps: { key, label, kind: "total" | "effect", datum }[]` with the first and the last a total.

Output per step: a bar from the running level before to the level after, its direction (`up`, `down`, `level`), a connector to the next step, and the value's sign. A partial total gets a remainder marker. An unknown effect breaks the running level: the steps after it are drawn from the next known total, and the unknown step is a gap.

Implemented in task 4.3b (`src/waterfall/`, W24), as specified, with these additions:

- The model is `waterfall(input)`: `title`, an optional table `caption` (W24's says the effects add up), `stepLabel`, `valueLabel` and `steps` (2 to 100, unique keys, the first and the last a total). A total is 0 or more; an effect may be negative and is known or unknown, never partial: a lower bound of a change that may be negative has no level to end at.
- `waterfallValueText(step, format)` writes a total as the formatter does and an effect with a written sign (`+`, or `−` U+2212), none for 0; the table, the renderer and rule D7 use it. The caller passes 0 for an effect its rounding shows as 0 (W24: below 0.005 AI Credits), so the sign and the color agree with the figure.
- `layoutWaterfall(model, frame)` keeps today's geometry: a step per `width / count`, a bar `min(barMax 56, 0.6 × step)` wide and centered, at least `minBarHeight` (1) tall, a domain of 0 to the highest level (at least 1e-9) with levels below 0 clipped to the baseline. A partly known total breaks the running level like an unknown step, and its remainder is a `capHeight` (8) marker on top, with that much of the plot kept free. Effects after a break are drawn back from the next known total; an effect between two breaks is a known slot with `bar: null` (its figure is written at the baseline, never drawn on a guessed level). Connectors run at the level a step ends on, into a total or into an effect that starts there; none leaves a partly known total or an unknown step.
- The table has a row per step with the signed figures, and Coverage and Note columns when a step needs them; it has no annotations.
- The contract: `checkWaterfallLayout` runs L1 to L5 and a waterfall rule L8 (every drawn effect spans its value; every connector is at the level its step ends on), and `checkWaterfallRenderer` runs D1 to D8 with D7 reading an effect's figure as its signed text. The fixtures are `contractWaterfallModel` (partly known first total, an effect that cannot be placed, a run of two unknown effects, an effect drawn back from the last total, a zero effect) and `contractKnownWaterfallModel`.
- The web dashboard builds the model at the caller (`projectWaterfallModel`); the chat view does too (task 4.4: `costChangeModel`, painted by its own thin renderer, `views/charts/waterfall-chart.tsx`; web's `charts/Waterfall` export and its older-props wrapper are gone). No visible change: the chart's data is priced turns only, so every step is known, and the DOM is today's apart from the contract's `data-*` hooks.

### 3.6 Partition (task 4.4 for C02)

Input: `title`, `unit`, `total: Datum`, `parts: { key, label, datum }[]`, optionally nested for the icicle.

Output: segments by share of the span, an "Other" segment for the known total minus the known parts, and one fixed-width unknown marker after the known segments when any part is unknown. Shares round to one decimal and add up to 100.0%.

Implemented in task 4.4 for C02 (`src/partition/`: `partition`, `layoutPartition`, `partitionTable`, `partitionSummary`), flat parts only, with these choices:

- The model takes `partLabel` and `valueLabel` (table headers), `total: Datum` and `parts` that are known or unknown. A partly known part and a negative figure throw `RangeError`: no source has one. The key `other` is reserved for the remainder row, which is added after the parts when the known total exceeds the known parts.
- The model's `total` is the whole as the chart can vouch for it. It is the given total while every part is known (or a known sum, when the given total is unknown). When a part is unknown the total is partial: the larger of the given total and the known parts, with a coverage count in components ("3 of 4 components known"). With no known part and no known total it is unknown. This is how §7's "the total reads as partly known" is met even though the caller's total is a measured figure.
- `layoutPartition(model, { width, height?, gapWidth? })` returns a slot per model row in its order: known slots with a `rect` (x from the end of the previous segment, width 0 for a part of 0) and a `share`, unknown slots with the marker's rect and reason. The span is the larger of the total and the known parts. When any part is unknown the segments use the bar's width minus `gapWidth` (default 8), and the one gap marker (`gaps`, labeled `unknown`, holding every unknown part) sits right after them; with nothing known it sits at x 0.
- Shares are in percent with one decimal by the largest-remainder rule, so they add up to 100.0 (ties go to the earlier part). They exist only for known slots.
- The table has the columns `valueLabel`, Share and, when any row or the total has a note, Note; one row per slot, and a Total footer whose state is the total's kind.
- The contract: `checkPartitionLayout` runs L1 to L5 and two rules of its own, L8 (the marker is after every segment and inside the bar) and L9 (segments run from the left edge in slot order and their shares add up to 100.0). L3 has nothing to check, as a part is never partly known. `checkPartitionRenderer` runs D1 to D8 (D3 and D7 are vacuous: no partial slot, no tick). `contractPartitionModel()` is the fixture: a known total, a part of 0, a run of two unknown parts and a remainder. There is no DOM toy renderer per rule: D1 to D8 are the generic ones the other families' toys prove.
- The chat renderer is `views/charts/partition-bar.tsx` (`PartitionBar`, contract test `partition-bar.contract.test.tsx`) with `ContextOverhead` and `session-cost/context-partition.ts` (view model to partition, and the formatter that answers with each count's own text and formats the remainder with `formatTokens`). The bar takes `width: 100` and writes each width as a percent; it paints only segments with a width above 0, in today's shades by drawn order, and the hatched marker as `[data-unknown]` with `title="unknown"`. The bar is `data-compact`: the marker is too narrow for the word, so the chart's name says "n components unknown" and the legend keeps its "Unknown". The legend, the bar's name text and the section stay the view's own. Deviations from §7: none; the bar's segments are about 8% shorter when a component is unknown, and "View as table" sits on a row above the bar.

### 3.7 Range (later)

Input: `title`, `unit`, `low: Datum`, `high: Datum`, `limit?: number`, `ticks?: number[]`. Output: the solid span to `low`, the span from `low` to `high`, an open end when `high` is partial, and the limit and warn ticks. W28's "at least" total is a partial `high`.

Task 4.4 does not port C08: not ported: range model deferred (charts-core.md §3.7). The model is one for W25, W28, the chat estimate's `RangeBar` and C08, and §7 gives C08 no visible change, so porting only the savings row would build the model for one decoration. `SavingsRow` keeps its own percent arithmetic until the range model is built for all four.

### 3.8 Timeline (task 4.4)

Input: `title`, `since`, `until`, `events: { key, date, kind, label, description }[]`. Output: one x per event on a day scale, the start and end labels, and which events get a label. No values, so no missing data.

Implemented in task 4.4 for C07 (`src/timeline/`: `timeline`, `layoutTimeline`, `timelineTable`, `timelineSummary`), with these choices:

- Dates are calendar days (`YYYY-MM-DD`); a bad day, a repeated or blank key, blank text, or `since` after `until` throws `RangeError`. `kind` is a free word ("documented", "observed") that the table writes; `label` is the date as the caller writes it ("Oct 15") and the table's row header; `description` is the hover title and the table's cell. `sinceLabel` and `untilLabel` say how the axis ends read (default the date).
- The model sorts events oldest first, equal days in the caller's order. The axis ends are `since` and `until`, or the first and last event; an event outside the period widens it and that end is written with the event's own label, so no event is ever drawn off the axis.
- `layoutTimeline(model, { width, pad?, minLabelGap? })` puts each event at `pad + days / span * (width - 2 pad)` (defaults 8 and 40) and marks it `labeled` unless it is nearer than `minLabelGap` to the last labeled mark. An axis of one day or none puts every mark and both ends in the middle.
- The table has the columns Kind and Description and a row per event; `timelineTable(model)` takes no formatter, which events do not need.
- The contract: `checkTimelineLayout` runs L4 and L5 and two rules of its own: L8 (a mark per event in date order, inside the drawing, where its day puts it) and L9 (the first mark is labeled and labeled marks keep the gap). L1 to L3 and L6 have nothing to check (no figure, so no missing data), and there is no `checkTimelineRenderer`: D1 to D4, D6 and D7 have nothing to check either, and D6 is skipped while §8 decision 2 is open. `contractTimelineModel()` is the fixture. The component test `PriceTimeline.test.tsx` runs the layout contract over the view's own model and tests the DOM.
- The chat renderer is `PriceTimeline` with `price-changes/timeline-model.ts`, which keeps `timelineEntries` (documented and observed on one rail, documented first on a shared day) and adds `priceTimeline` (entries to the core's model; the event key gets the entry's index so two changes of one day, model and channel stay two). The SVG, the classes, the diamonds, the legend, the hover titles ("Oct 15 (documented)") and the accessible name are unchanged, so there is no visible change and no toggle. Today's chart writes its end labels centered on the first and last day, so they are cut at the edges of the view box when a change falls on an end; that is unchanged.

## 4. The table twin

Implemented in `src/table/chart-table.ts` and `src/columns-over-time/table.ts`.

```ts
export type CellState = "known" | "partial" | "unknown" | "note";
export interface TableCell { readonly text: string; readonly state: CellState }
export interface TableRow { readonly key: string; readonly header: string; readonly cells: readonly TableCell[] }
export interface TableAnnotation { readonly key: string; readonly header: string; readonly text: string }
export interface ChartTable {
  readonly caption: string;   // the chart's title
  readonly rowHeader: string; // the axis name
  readonly columns: readonly string[];
  readonly rows: readonly TableRow[]; // one per layout slot, same key, same order
  readonly footer?: TableRow;         // "Total", when the model asks for it
  readonly annotations: readonly TableAnnotation[];
}
export function toTable(model: ChartModel, format: (value: number) => string): ChartTable;
```

Rules:

- **Same model, same numbers.** `toTable` reads the model object the layout reads. The value cell uses the caller's formatter, so the table has the chart's rounding.
- **One row per slot.** Rows follow the model's order, with the layout slot's key. A property test checks it for any data.
- **Words for missing data.** An unknown value reads `unknown`. Coverage reads "21 of 23 turns known", "all 2 turns known", "1 turn known" or "no turns". A partial value with no coverage reads "partly known" in the note.
- **Optional columns.** "Coverage" appears when any row has a coverage. "Note" appears when any row has a reason, an estimate, a simulated figure or a partial figure with no coverage. Notes join with "; ".
- **Totals.** With `totalsRow`, the footer holds `sumOf` of every row, with the same words: a total over a partly known period is partial.
- **Annotations.** Reference lines come first, then markers in axis order, each with its full description.
- **State per cell.** `state` lets a renderer style an unknown cell without parsing its text.

## 5. The renderer contract (task 4.2)

Task 4.2's test runs these rules against every renderer, first the web ones, then the chat views (4.4). A renderer gets a model, its layout and a formatter.

Rules over the layout (pure, run once per model in charts-core):

| # | Rule |
| --- | --- |
| L1 | Every unknown datum yields an unknown slot with a gap rect of positive width and height. It never has a bar. |
| L2 | Every unknown slot is in exactly one gap marker, whose label is `unknown`. |
| L3 | Every partial slot has a remainder rect inside the plot, above its bar. |
| L4 | No number in a layout is NaN or infinite. |
| L5 | `toTable(model).rows` has the slots' keys in the slots' order, and each value cell's state is the slot's kind. |
| L6 | (added in 4.3a) Stacked parts: a segment for each drawn part and none for an unknown part, in series order, inside the bar. For lines: the runs are the maximal sequences of points that are not unknown, in order, a dot for a run of one. |
| L7 | (added in 4.3a) The layout has the model's reference lines, once each, in order, inside the plot. |

Rules over the rendered DOM (run per renderer with the same fixture of known, partial, unknown and idle periods):

| # | Rule |
| --- | --- |
| D1 | One element with `data-unknown` per gap marker, whose box matches the marker's rect after the renderer's margins. |
| D2 | The text `unknown` is in the DOM for every gap marker: a visible label, or the accessible name when the chart is compact. |
| D3 | One element with `data-partial` per partial slot. |
| D4 | No element draws a bar for an unknown slot: no `data-bar` element carries an unknown slot's key. |
| D5 | The chart has an accessible name, and when `unknownCount` > 0 the name or description says how many periods are unknown. |
| D6 | A "View as table" control exists (subject to §8 decision 2) and shows a table whose caption is the model's title and whose cells equal `toTable(model)`'s texts. |
| D7 | Every number written in the chart (ticks, values) is the formatter's output for a value in the layout. |
| D8 | (added in 4.3a) One `[data-reference="key"]` per reference line; the table also has one row per annotation (reference lines, markers, notes) after its rows, so D6 compares them too. |

Paint is not checked: hatch, dashed outline, colors and patterns are free.

**Where it lives (task 4.2).** The sub-path export `@agent-cost-analyzer/charts-core/testing` (`src/testing/`), never the main entry. `checkColumnsLayout(model, layout)` returns the violations of L1 to L5. `checkColumnsRenderer({ model, layout, format, render })` returns those of D1 to D7: `render` returns the rendered `root`, the layout's `origin` in the renderer's coordinates (its margins) and `showTable()`, which presses "View as table". Both return strings that start with the rule's number, and assert nothing, so a test says `expect(violations).toEqual([])`. The DOM is typed structurally (`querySelectorAll`, `getAttribute`, `textContent`), so the core has no DOM, no React and no test framework, and `web` and `mcp-apps` tests call the same function. `contractColumnsModel()` and `contractFormat` are the standard fixture (known, partly known, unknown and idle periods, a run of two adjacent unknown periods, an unknown first and last period) and a formatter whose output no renderer writes by accident.

Task 4.3a extends the contract to the other families: `checkBarsLayout`, `checkLinesLayout`, `checkBarsRenderer` and `checkLinesRenderer` run the same rules (L1 to L7, D1 to D8) over their models, with `contractStackedModel`, `contractBarsModel`, `contractReferenceBarsModel` and `contractLinesModel` as fixtures. An HTML renderer carries a gap marker's layout box in `data-box="x y width height"`. A compact chart (`data-compact`) needs no visible `unknown` word in a gap marker, and a line's `[data-partial]` and `[data-bar]` key is its point's `series:period` id.

The markup hooks the DOM rules read: `[data-chart]` on the chart's root with `aria-label` as its name (D5; the name says how many periods are unknown, in words like "10 days unknown"); `[data-compact]` on the root of a compact chart, whose gap markers need no visible word (D2); `[data-unknown]` per gap marker, itself or a `rect` inside it carrying the box (D1, D2); `[data-partial="key"]` per partial slot (D3); `[data-bar="key"]` per drawn bar (D4); `[data-number]` on every number written (D7, which also requires every layout tick to be written). D6 compares the shown table's caption, headers and every `tbody` and `tfoot` row with `toTable`, and needs a button named "View as table" in the root. The first renderer under the contract is `TrendColumns` (W10); `web` keeps one wrong toy renderer per rule (`renderer-contract.toys.test.tsx`).

## 6. Scales and ticks: the spec for task 4.1b

This section is the complete brief for the local model. It needs nothing else.

Split it into two runs of the local model, each about three files:

- **4.1b-1:** `src/scale/ticks.ts` and `src/scale/linear.ts`, with tests.
- **4.1b-2:** `src/scale/band.ts`, `src/scale/labels.ts` and `src/scale/periods.ts`, with tests. Task 4.1c, by a Claude model, added `src/scale/scale-kit.ts`, made it the default kit in `layout.ts` and deleted `src/scale/provisional.ts`.

Project rules for the brief: TypeScript, ES modules with `.js` import suffixes, double quotes, semicolons, two-space indent. Each file starts with the two lines `// SPDX-FileCopyrightText: 2026 Raul Kivi` and `// SPDX-License-Identifier: MIT`. Tests use vitest (`import { describe, expect, it } from "vitest"`). No dependency other than `@agent-cost-analyzer/domain` (`periods.ts` only). Write the algorithm from this description; do not copy library source.

General rules for every function:

1. Check every argument first, in the order of the signature, before any arithmetic. A failed check throws `RangeError` with a message that names the argument.
2. "Finite" means `Number.isFinite(x)`. NaN, `Infinity` and `-Infinity` always throw.
3. Numbers are JavaScript doubles. Counts are checked with `Number.isInteger`. No intermediate product in these functions exceeds 2^53 for inputs within the bounds.
4. Never return `-0`. Replace any `-0` in a result with `0`.
5. Never round a coordinate. Tick values are computed as described, without `toFixed`.

### 6.1 `ticks.ts`

```ts
export function niceDomain(start: number, stop: number, count?: number): [number, number]; // count defaults to 10
export function ticks(start: number, stop: number, count: number): number[];
```

Bounds, checked in this order:

| Argument | Allowed | Outside |
| --- | --- | --- |
| `start`, `stop` | finite, from -1e15 to 1e15 | `RangeError` |
| span `\|stop - start\|` | 0, or from 1e-15 up | `RangeError` (for example `ticks(0, 1e-20, 4)`) |
| `count` | integer from 0 to 100 | `RangeError` (1.5, -1, 101, NaN) |

The step search, `spec(lo, hi, count)` with `lo < hi` and `count > 0`:

1. `step = (hi - lo) / count`; `power = Math.floor(Math.log10(step))`; `error = step / 10 ** power`.
2. `factor` is 10 when `error >= Math.sqrt(50)`, else 5 when `error >= Math.sqrt(10)`, else 2 when `error >= Math.sqrt(2)`, else 1.
3. When `power < 0`: `inv = 10 ** -power / factor`; `i1 = Math.round(lo * inv)`; `i2 = Math.round(hi * inv)`; if `i1 / inv < lo` add 1 to `i1`; if `i2 / inv > hi` subtract 1 from `i2`. The tick for integer `k` is `k / inv` (divide, never multiply by a fractional step: `3 * 0.1` is `0.30000000000000004`, `3 / 10` is `0.3`).
4. When `power >= 0`: `inc = 10 ** power * factor`; `i1 = Math.round(lo / inc)`; `i2 = Math.round(hi / inc)`; if `i1 * inc < lo` add 1 to `i1`; if `i2 * inc > hi` subtract 1 from `i2`. The tick for `k` is `k * inc`.
5. If `i2 < i1` and `count` is 1, search again with `count` 2.
6. `Math.round` is JavaScript's (halves round up: `Math.round(-2.5)` is -2).

`ticks(start, stop, count)`:

1. `count` 0 returns `[]`. `start === stop` returns `[start]`, with a `-0` returned as `0` (general rule 4).
2. When `stop < start` search with `(stop, start)` and return the ticks in descending order.
3. If `i2 < i1` after the search, return `[]`.
4. Otherwise return the ticks for `k = i1 … i2` (ascending), or `k = i2 … i1` (descending).

`niceDomain(start, stop, count = 10)`:

1. `count` 0 or `start === stop` returns `[start, stop]` unchanged, apart from general rule 4: a `-0` end is returned as `0`.
2. Work on `lo = min, hi = max`. Repeat at most 10 times: run the search on `(lo, hi, count)`; if its step is the same as the previous pass's (same branch, same `inc` or `inv`), stop and return; with `inc`, set `lo = Math.floor(lo / inc) * inc` and `hi = Math.ceil(hi / inc) * inc`; with `inv`, set `lo = Math.floor(lo * inv) / inv` and `hi = Math.ceil(hi * inv) / inv`. Both branches round `lo` down and `hi` up.
3. If the loop ends without two equal steps in a row, return the input unchanged, apart from general rule 4.
4. Return `[lo, hi]`, or `[hi, lo]` when `stop < start`.

Required tests (each a concrete case; expected values are exact with `toEqual`):

| Call | Expected | Why |
| --- | --- | --- |
| `niceDomain(0, 5)` | `[0, 5]` | |
| `niceDomain(0, 13)` | `[0, 13]` | |
| `niceDomain(0, 11.69)` | `[0, 12]` | |
| `niceDomain(0, 0.07)` | `[0, 0.08]` | |
| `niceDomain(0, 2.5)` | `[0, 2.6]` | nice uses 10 steps, so 2.6, not 3 |
| `niceDomain(0, 164)` | `[0, 180]` | |
| `niceDomain(0, 123.4)` | `[0, 130]` | |
| `niceDomain(0, 7, 2)` | `[0, 10]` | |
| `niceDomain(-3, 7)` | `[-3, 7]` | |
| `niceDomain(0.3, 4.9)` | `[0, 5]` | `lo` rounds down to 0, not up to 0.5 |
| `niceDomain(5, 0)` | `[5, 0]` | reversed in, reversed out |
| `niceDomain(3, 3)` | `[3, 3]` | |
| `niceDomain(0, 5, 0)` | `[0, 5]` | |
| `niceDomain(0, 1e15)` | `[0, 1e15]` | the upper bound |
| `ticks(0, 5, 4)` | `[0, 1, 2, 3, 4, 5]` | six ticks for a count of 4 |
| `ticks(0, 13, 4)` | `[0, 5, 10]` | the top tick is below the domain top |
| `ticks(0, 130, 4)` | `[0, 50, 100]` | |
| `ticks(0, 0.3, 4)` | `[0, 0.1, 0.2, 0.3]` | the last is exactly 0.3, not 0.30000000000000004 |
| `ticks(0, 0.75, 4)` | `[0, 0.2, 0.4, 0.6]` | |
| `ticks(0, 2.6, 4)` | `[0, 0.5, 1, 1.5, 2, 2.5]` | |
| `ticks(0, 1, 4)` | `[0, 0.2, 0.4, 0.6, 0.8, 1]` | |
| `ticks(0, 10, 10)` | `[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]` | |
| `ticks(0, 3, 1)` | `[0, 2]` | |
| `ticks(1.1, 1.9, 1)` | `[1.5]` | the count 1 retry with count 2 |
| `ticks(-3, 7, 4)` | `[-2, 0, 2, 4, 6]` | |
| `ticks(5, 0, 4)` | `[5, 4, 3, 2, 1, 0]` | descending: a loop that always ascends fails it |
| `ticks(3, 3, 4)` | `[3]` | zero-width domain |
| `ticks(0, 5, 0)` | `[]` | count 0 |
| `ticks(0, 1e15, 4)` | `[0, 2e14, 4e14, 6e14, 8e14, 1e15]` | the upper bound |
| `ticks(0, 1e-15, 4)` | `[0, 2e-16, 4e-16, 6e-16, 8e-16, 1e-15]` | the lower span bound |
| `ticks(0, 1e20, 4)`, `ticks(-1e20, 0, 4)`, `niceDomain(0, 1e20)` | `RangeError` | far outside the bound |
| `ticks(0, 1e-20, 4)`, `ticks(0, 5e-324, 4)` | `RangeError` | span far below 1e-15 |
| `ticks(NaN, 5, 4)`, `ticks(0, Infinity, 4)`, `ticks(0, 5, NaN)` | `RangeError` | not `[]`: the check comes first |
| `ticks(0, 5, -1)`, `ticks(0, 5, 1.5)`, `ticks(0, 5, 101)` | `RangeError` | |
| `ticks(0, 5, 100).length` | 101 | the count bound itself |
| `Object.is(niceDomain(-0, 5)[0], 0)` | `true` | no `-0` |

### 6.2 `linear.ts`

```ts
export interface LinearScale { readonly domain: readonly [number, number]; readonly range: readonly [number, number]; map(value: number): number }
export function linearScale(domain: readonly [number, number], range: readonly [number, number]): LinearScale;
```

Bounds: domain values finite within ±1e15; range values finite within ±1e6; `map`'s value finite within ±1e15. Anything else throws `RangeError`, in `linearScale` for the domain and range and in `map` for the value.

Rules: `map(v) = r0 + ((v - d0) / (d1 - d0)) × (r1 - r0)`. A zero-width domain (`d0 === d1`) maps every value to `(r0 + r1) / 2`. A reversed range (`r1 < r0`, a y axis) and a zero-width range are valid. No clamping: a value outside the domain maps outside the range. `domain` and `range` are copies, not the caller's arrays.

Required tests: `linearScale([0, 5], [100, 0]).map(2.5)` is 50; `.map(10)` is -100; `.map(-1)` is 120; `linearScale([3, 3], [100, 0]).map(7)` is 50; `linearScale([0, 5], [40, 40]).map(2)` is 40; `Object.is(linearScale([0, 5], [0, -100]).map(0), 0)` is `true`; `linearScale([0, 1e20], [0, 1])` and `linearScale([0, 1], [0, 1e7])` throw; `map(NaN)` and `map(1e20)` throw; mutating the input arrays after the call does not change `domain` or `range`.

### 6.3 `band.ts`

```ts
export interface BandOptions { count: number; width: number; minStep?: number; barFraction?: number; barInset?: number; minBar?: number; maxBar?: number }
export interface Span { readonly x: number; readonly width: number }
export interface BandLayout { readonly step: number; readonly contentWidth: number; readonly barWidth: number; readonly bands: readonly Span[]; readonly bars: readonly Span[] }
export function bandLayout(options: BandOptions): BandLayout;
```

Bounds: `count` integer from 0 to 10,000; `width` finite above 0, at most 1e6 (0 and negative throw); `minStep` 0 to 1e4, default 0; `barFraction` above 0, at most 1, default 1; `barInset` 0 to 1e4, default 0; `minBar` 0 to 1e4, default 0; `maxBar` from `minBar` to 1e4, default 1e4.

Rules: with `count` 0 every number is 0 and both arrays are empty. Otherwise `step = max(minStep, width / count)`, `contentWidth = step × count`, `barWidth = min(step, max(minBar, min(maxBar, step × barFraction − barInset)))`, `bands[i] = { x: i × step, width: step }` and `bars[i] = { x: i × step + (step − barWidth) / 2, width: barWidth }`. Compute `i × step` for each band; do not add steps up.

Required tests, from today's charts:

| Case | Expected |
| --- | --- |
| TrendColumns at 900 px: `{ count: 2, width: 852, barInset: 6, maxBar: 24 }` | step 426, barWidth 24, `bars[1].x` 627 |
| chat DailyChart: `{ count: 7, width: 532, barFraction: 0.7, minBar: 1, maxBar: 48 }` | step 76, barWidth 48, `bars[0].x` 14 |
| chat TurnChart: `{ count: 60, width: 536, barFraction: 0.7, minBar: 0.5, maxBar: 14 }` | step `536 / 60`, barWidth `536 / 60 × 0.7` |
| scrolling: `{ count: 30, width: 200, minStep: 14 }` | step 14, contentWidth 420 |
| bar wider than the step: `{ count: 10, width: 10, minBar: 4 }` | barWidth 1 (capped at the step) |
| `{ count: 0, width: 100 }` | all 0, empty arrays |
| `count` 10,001, 1.5 or -1; `width` 0, -1, NaN or 1e20; `maxBar` 2 with `minBar` 3 | `RangeError` |

### 6.4 `labels.ts`

```ts
export interface LabelOptions { count: number; step: number; labelWidth?: number; maxLabels?: number; keepLast?: boolean }
export function thinLabels(options: LabelOptions): number[];
```

Bounds: `count` integer from 0 to 10,000; `step` finite above 0 and at most 1e6 when `count` > 0 (any finite value from 0 when `count` is 0); `labelWidth` finite from 0 to 1e6, default 0; `maxLabels` integer from 1 to 10,000 or absent.

Rules: `stride = max(1, ceil(count / maxLabels) if maxLabels is given, ceil(labelWidth / step) if labelWidth > 0)`. Without `keepLast`: every index `0, stride, 2 × stride, …` below `count`. With `keepLast`: the same picks while `index + stride <= count − 1`, then `count − 1` itself. So a pick closer than one stride to the last is dropped in favor of the last. The result is ascending with no duplicate.

Required tests:

| Case | Expected | Source |
| --- | --- | --- |
| `{ count: 14, step: 26, labelWidth: 36, maxLabels: 20 }` | `[0, 2, 4, 6, 8, 10, 12]` | `TrendColumns.test.tsx` |
| `{ count: 4, step: 100, labelWidth: 40, keepLast: true }` | `[0, 1, 2, 3]` | `TurnChart.test.tsx` |
| `{ count: 0, step: 100, labelWidth: 40, keepLast: true }` | `[]` | `TurnChart.test.tsx` |
| `{ count: 1, step: 100, labelWidth: 40, keepLast: true }` | `[0]` | `TurnChart.test.tsx` |
| `{ count: 60, step: 9, labelWidth: 40, keepLast: true }` | `[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 59]` | `TurnChart.test.tsx` |
| `{ count: 30, step: 88, maxLabels: 6 }` | `[0, 5, 10, 15, 20, 25]` | chat DailyChart |
| `{ count: 12, step: 1, labelWidth: 5, keepLast: true }` | `[0, 5, 11]` | 10 is dropped; "multiples plus the last" gives `[0, 5, 10, 11]` and fails |
| `{ count: 11, step: 1, labelWidth: 5, keepLast: true }` | `[0, 5, 10]` | the last is a multiple: no duplicate |
| more labels than room: `{ count: 10000, step: 0.01, labelWidth: 36 }` | `[0, 3600, 7200]` | |
| the same with `keepLast: true` | `[0, 3600, 9999]` | |
| `step` 0 or -1 with `count` 3; `count` 10,001; `labelWidth` NaN; `maxLabels` 0 | `RangeError` | |

### 6.5 Worked examples against today's charts

The spec reproduces today's visible ticks for every chart that uses d3 now. Each line is a fixture from an existing test, then what `niceDomain` and `ticks` return.

1. `TrendColumns.test.tsx`, values 5 and 0.5: `niceDomain(0, 5)` is `[0, 5]`, `ticks(0, 5, 4)` is `[0, 1, 2, 3, 4, 5]`, as d3 draws today.
2. `TrendColumns.test.tsx`, 14 days valued 0 to 13: `[0, 13]` and `[0, 5, 10]`; labels `[0, 2, …, 12]` give "10-13", "10-15", … "10-25", the test's expectation.
3. `StackedColumns.test.tsx`, largest total 10: `[0, 10]` and `[0, 2, 4, 6, 8, 10]`, all integers, so the integer filter keeps all.
4. `ReplayCompareBars.test.tsx`, `niceScale(4.82)` is `{ max: 5, ticks: [0, 1, 2, 3, 4, 5] }`: the spec gives `[0, 5]` and the same ticks.
5. `ReplayCompareBars.test.tsx`, `niceScale(0)` is `{ max: 1, ticks: [0, 0.2, …, 1] }`: the layout's default span 1 gives the same.
6. `ReplayCompareBars.test.tsx`, `niceScale(11.69)` is `{ max: 15, ticks: [0, 5, 10, 15] }`: the spec gives `[0, 12]` and `[0, 2, 4, 6, 8, 10, 12]`. This is a visible change for W26 (§7).
7. `range-bar.test.ts`, `niceMax(164)` is 200: the spec gives `[0, 180]` and `[0, 50, 100, 150]`. The chat estimate bar is not in the register; its port is a visible change.
8. `TurnChart.test.tsx`, `selectLabelIndices(60, 9, 40)`: `thinLabels` gives the same picks, first and last included.

The acceptance tests (written by a Claude model, never shown to the local model) may also compare `niceDomain` and `ticks` with `d3-scale` and `d3-array`, which are installed for web, over random domains within the bounds. d3 keeps `-0` (`nice` on `[-0, 5]`), so such a comparison treats `-0` and `0` as equal.

### 6.6 `periods.ts`

```ts
export type BucketSize = "day" | "week" | "month";
export function periodsBetween(since: string, until: string, bucket: BucketSize): { period: string; start: string; end: string }[];
```

Bounds, in order: `since` and `until` match `/^\d{4}-\d{2}-\d{2}$/` and are real calendar dates (a `Date.UTC` round trip returns the same string), with years from 1970 to 9998 (a bucket that ends in year 10000 would break the string order of dates in the domain); `since <= until`; the days from `since` to `until`, inclusive, number at most 3,660; `bucket` is one of the three sizes. Anything else throws `RangeError` before any bucket is built.

Rules: return `bucketsBetween(since, until, bucket)` from `@agent-cost-analyzer/domain` unchanged. Weeks are ISO weeks, Monday to Sunday, in UTC.

Required tests: `("2026-10-30", "2026-11-02", "day")` gives four days, `2026-10-30` to `2026-11-02`; `("2024-02-28", "2024-03-01", "day")` includes `2024-02-29`; `("2026-09-23", "2026-09-23", "week")` gives one bucket `2026-W39` that starts on `2026-09-21`, before `since`; `("2026-12-28", "2027-01-04", "week")` gives `2026-W53` then `2027-W01`; `("2026-01-31", "2026-03-01", "month")` gives `2026-01`, `2026-02` (ending `2026-02-28`) and `2026-03`; `("2026-02-30", …)`, `("2026-1-01", …)`, `("2026-10-02", "2026-10-01", "day")`, a span of 3,661 days, `("1969-12-31", …)` and the bucket `"year"` throw `RangeError`; a span of exactly 3,660 days does not.

## 7. Migration map

What each chart uses after tasks 4.3a, 4.3b and 4.4, what its renderer keeps, and what the owner will see change. Every entry marked **visible change** needs the owner's review. "Table added" depends on §8 decision 2.

| ID | Core model | The renderer keeps | Change |
| --- | --- | --- | --- |
| W01 | lines (sparkline frame) | 200 × 30 path, series 1 stroke, no axes | **visible change**: today the sparkline shows only when every turn's AI Credits are known, otherwise the text "AI Credits: unavailable". With the rule it draws whenever a turn is known: known turns as line runs, unknown turns as gap markers where the line breaks. The text stays only when no turn is known. One known turn is a dot, not "not enough credit data". |
| W02 | columns-over-time, stacked | fixed 28 step, status colors and patterns, tooltip, selection | none: counts are known, and an unknown outcome stays a segment |
| W03 | bars, stacked | HTML rows, truncation, legend | none |
| W04 | bars | as W03, error color | none |
| W05 | bars, stacked | as W03 | none |
| W06 | columns-over-time, stacked | as W02 | **visible change**: calls with no time cannot sit on a day, so they stay off the axis, but a table annotation and a note under the chart count them (the rollup's total minus the days' sum). Today they are left out silently. |
| W07 | bars, stacked | as W03 | none |
| W08 | bars | as W03 | none |
| W09 | bars, stacked | as W03 | none |
| W10 | columns-over-time | measured width, 14 minimum step, 24 bar cap, selection | **visible change**: a day whose turns have no known AI Credits is drawn as a gap labeled "unknown" instead of being left out, and gets a table row reading "unknown". A partly known day gets a remainder marker on top of its bar. The table's "Note" column becomes "Coverage", and "2 of 2 turns known" reads "all 2 turns known". Days with no turns stay off the axis unless §8 decision 3 fills them. |
| W11 | bars, stacked | as W03, series colors 1, 4, 3, 7, 2 | **visible change**: a token type known for only some of a model's turns gets a remainder marker at the end of its segment, and the table says "n of m turns known". Today those sums are drawn as complete. |
| W12 | bars, stacked | as W03 | none |
| W13 | bars | as W03 | none |
| W14 | bars | as W03 | none |
| W15 | columns-over-time with markers | price tags, crosshair, tooltip | **visible change**: when any period is partly known the top 8 units of the plot stay free for the cap, so bars are slightly shorter. The unknown gap is as wide as a bar, not 28 px. "unknown" is written once per run of adjacent unknown periods. |
| W16 | lines (running total) | direct label, crosshair | **visible change**: today an unknown period adds 0 and the line holds level. With the rule the unknown period is a gap marker, and every later point is partial (its hollow marker), because the running total is a lower bound from there on. |
| W17 | lines | legend, direct labels, crosshair | **visible change**: "unknown" is written once per run of adjacent unknown periods; the gap is per series, not one band across all series. |
| W18 | columns-over-time or lines, compact frame | shared or own scale switch, one shared table | **visible change**: compact charts write "unknown" (today the band has no word in compact mode). |
| W19 | lines with a reference line at 100 | reference line style | none visible; the table note gives the reason for periods before the base period |
| W20 | bars (percent) | identity colors per group | **visible change**: a group with no known share is a gap reading "unknown", not a 0% bar. |
| W21 | bars | click to drill into models | **visible change**: a vendor with no known cost is a gap reading "unknown", not a 0 bar and "0.00" in the table. A partly known vendor gets a remainder marker. |
| W22 | bars | as W21 | **visible change**: as W21, for models. |
| W23 | bars | compact numbers | **visible change**: a token type with unknown counts is partial or unknown instead of summed as 0. |
| W24 | waterfall (one per currency) | diverging pair, written signs, dashed connectors | none expected: the chart is built from priced turns only and its note lists the rest. If 4.3b finds a partial total, its remainder marker is a visible change to review then. |
| W25 | range | the interval and its labels | **visible change** only if §8 decision 2 adds a "View as table" toggle |
| W26 | bars with a reference line | own-model hatch and outline, dashed measured line | **visible change**: ticks follow the shared spec, so a top of 11.69 gives an axis to 12 in steps of 2, not to 15 in steps of 5, and bars are longer against it. An unknown model also gets a gap marker beside the word "unknown" and its reason. |
| W27 | partition (nested) | flex rows, zoom, keyboard | none |
| W28 | range with an open end | level words, warn tick | **visible change** only if §8 decision 2 adds a table toggle; the "at least" end already follows the rule |
| W29 | none | native range input | none |
| C01 | columns-over-time with event markers, `yAxis: "data"` | 566-unit view box, labels kept at both ends, diamonds, 1-unit stub for a known 0 | **visible change**: "unknown" is written above each run of unknown turns (today only a hidden title). Table added. |
| C02 | partition | accent shades, legend | **visible change**: an unknown component gets a fixed-width marker labeled "unknown" after the known segments instead of no segment, and the total reads as partly known. Table added. |
| C03 | columns-over-time, `yAxis: "data"` | 566-unit view box, 6 labels | **visible change**: "unknown" is written above each run of unknown days. Table added. Partly known days stay drawn as known: the daily rollup carries no AI Credits coverage, so the server would have to add it first. |
| C04 | columns-over-time with price markers, `yAxis: "data"` | diamonds, "0 turns" text for idle periods | **visible change**: the partial cap moves into space kept free at the top, so bars are shorter by 12 of 108 units when a period is partly known; "unknown" is written above gap runs. Table added. |
| C05 | columns-over-time, `yAxis: "data"` | 566-unit view box, peak in the name | **visible change**: a listed day with no tool calls reads 0, not "unknown", if the server lists one; a day with some outcomes unknown gets a remainder marker and "n of m calls known"; "unknown" is written above gap runs. |
| C06 | lines, two series (measured, simulated) | solid and dashed lines, dots and diamonds, direct labels | **visible change**: the band's label reads "unknown" instead of "not replayed"; "not replayed" moves to the band's title and the table note. |
| C07 | timeline | diamonds, legend | **visible change** only if §8 decision 2 adds a table toggle |
| C08 | range | solid and hatched decoration | **visible change** only if §8 decision 2 adds a table toggle |

Charts outside the register that the same tasks should move, so no chart keeps its own scale:

- `mcp-apps` `views/replay/CompareRows.tsx` (U12 compare mode): bars, a duplicate of W26.
- `mcp-apps` `views/estimate/RangeBar.tsx` and `range-bar.ts` (U15): range, a duplicate of W25's geometry; its `niceMax(164)` axis of 200 becomes 180 (**visible change**).
- `mcp-apps` `views/cost-change/CostChangeWaterfall.tsx`: wraps W24 today; it builds the waterfall model (`cost-change-model.ts`) and `views/charts/waterfall-chart.tsx` paints it (task 4.4); no chart of `web` is imported any more, only `theme.css`.

## 8. Open decisions for the owner

1. **Decided by the owner on 2026-12-10: the hatched box with a dashed outline and the word "unknown" (kept).** Paint of an unknown gap. The plan says hatched; the design system says a dashed `color-cost-unknown` outline. Options: hatched fill only; dashed outline only; a hatched fill inside a dashed outline. Recommendation: hatched fill inside a dashed outline, both in `color-cost-unknown`, which satisfies both documents and does not rest on color. Meanwhile: the core and the contract test are paint-neutral (§5), and ported renderers keep today's hatch.
   - Decision: unknown is painted as the hatched box with a dashed outline and the word "unknown", as recommended.
2. **Decided by the owner on 2026-12-10: no "View as table" is added to the charts that lack one (the two savings range bars, the estimate range, the icicle, the chat price timeline and the chat savings row).** "View as table" on charts whose words carry every figure. The plan wants a table on every chart; the register says no for W25, W28, C07 and C08 because their text carries the figures. Options: add the toggle everywhere; add it everywhere except those four. Recommendation: the core produces a table for every model, and those four renderers omit the toggle. Meanwhile: the contract test's rule D6 skips the four charts.
   - Decision: no toggle is added to the charts that lack one; the core's table twin stays available to any renderer that wants it.
3. **Decided by the owner on 2026-12-10: the period set stays today's plus unknown periods.** Idle days on W10. Today W10 lists only days with turns, so its axis skips idle days. Options: keep skipping them; fill every day of the selection as 0. Recommendation: fill them, as W15 and the chat views do, so spacing on the axis is time. Meanwhile: 4.3a keeps today's days and adds unknown days only.
   - Decision: W10 keeps skipping idle days, as the meanwhile line says.
4. **Decided by the owner on 2026-12-10: one tick policy.** The spec makes d3's algorithm the only one, which changes W26's and the chat estimate's axes (§7). Options: accept; keep `niceScale` for W26 as a second policy. Recommendation: accept one policy. Meanwhile: 4.1b implements d3's algorithm only. Applied in 4.3a: W26 now takes the core's ticks and its own `niceScale` is deleted; the only addition is the narrow-chart tick count noted in §7.
5. **Chat axes.** The chat charts label 0 and the data maximum (`yAxis: "data"`); the web charts use round ticks. Options: keep both; move the chat views to round ticks. Recommendation: keep both for now, so 4.4 changes no axis. Meanwhile: the layout offers both.
6. **Decided by the owner on 2026-12-10: where a line starts on the indexed growth chart.** A line starts at its base period, so periods before it are not marked on that chart even if their cost is unknown. The Cost over time tab shows them.
