// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { columnsOverTime, known, partial, unknown, type ColumnSlot, type ColumnsOverTimeModel } from "@agent-cost-analyzer/charts-core";
import { formatTick } from "@agent-cost-analyzer/ui-kit/lib/cost/cost-format";
import type { Currency } from "@agent-cost-analyzer/domain";
import { TwinChart } from "../charts/chart-twin.js";
import { ColumnsChart, type ColumnsSpec, type MarkContext } from "../charts/columns-chart.js";
import { AXIS_TO_PLOT, type ChartModel } from "./chart-model.js";
import "./cost-over-time.css";

// U9's cost per bucket (board CostOverTime.dc.html), drawn from the chart
// core's columns model: columns, a hatched cap on a partly known bucket (a
// floor), a hatched gap for an Unknown bucket (never a zero column), the
// words "0 turns" for an idle one, and price-change markers, solid with a
// filled diamond for a documented change and dashed with a hollow diamond for
// an inferred one. The axis labels 0 and the maximum only (`yAxis: "data"`).

const WIDTH = 566;
const HEIGHT = 156;
const TOP = 20;
const BASE = 128;
const DIAMOND = 5;
// The cap that marks a partly known bucket; the core keeps this much of the plot free above the bars.
const CAP = 12;

// The plot starts after the widest axis label, so the spec follows the chart.
export const costSpec = (left: number): ColumnsSpec => ({
  width: WIDTH,
  height: HEIGHT,
  left,
  top: TOP,
  base: BASE,
  tickGap: AXIS_TO_PLOT,
  labelY: HEIGHT - 4,
  zeroStub: false,
  frame: { yAxis: "data", bar: { fraction: 0.7, min: 1, max: 40 }, labels: { maxLabels: 6 }, capHeight: CAP },
});

export function costModel(chart: ChartModel, currency: Currency | null, heading: string, noun: string): ColumnsOverTimeModel {
  return columnsOverTime({
    title: heading,
    unit: currency ?? "AI_CREDITS",
    periodLabel: noun.charAt(0).toUpperCase() + noun.slice(1),
    valueLabel: chart.unitLabel,
    columns: chart.bars.map((bar) => ({
      period: { key: bar.period, label: bar.label },
      datum:
        bar.state === "empty"
          ? known(0, { coverage: { known: 0, total: 0 } })
          : bar.value === null
            ? unknown(bar.title.slice(bar.label.length + 2))
            : bar.state === "partial"
              ? partial(bar.value, bar.coverage === undefined ? {} : { coverage: bar.coverage })
              : known(bar.value),
    })),
    markers: chart.markers.map((marker, index) => ({ key: `price-${index}`, position: marker.position, label: marker.inferred ? "inferred" : "documented", description: marker.title, kind: marker.kind })),
  });
}

// The chart's accessible name: role="img" hides each bar's <title> from
// assistive tech, so the name carries the size, the peak, the partly known
// and unknown buckets and the markers.
export function describeCostChart(chart: ChartModel, heading: string, noun: string): string {
  const { bars, markers } = chart;
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const parts = [`${heading}, ${chart.unitLabel}, ${plural(bars.length, noun)}`];
  const peak = bars.reduce<ChartModel["bars"][number] | undefined>((best, bar) => (bar.value !== null && (best === undefined || bar.value > (best.value ?? -Infinity)) ? bar : best), undefined);
  if (peak !== undefined) parts.push(`highest ${peak.title}`);
  const partial = bars.filter((bar) => bar.state === "partial").length;
  if (partial > 0) parts.push(`${plural(partial, noun)} partly known`);
  const gaps = bars.filter((bar) => bar.state === "gap").length;
  if (gaps > 0) parts.push(`${plural(gaps, noun)} unknown`);
  const inferred = markers.filter((marker) => marker.inferred).length;
  if (markers.length - inferred > 0) parts.push(`${plural(markers.length - inferred, "documented price change")}`);
  if (inferred > 0) parts.push(`${plural(inferred, "inferred price change")}`);
  return parts.join("; ");
}

export function CostChart({ chart, currency, heading, noun }: { chart: ChartModel; currency: Currency | null; heading: string; noun: string }) {
  const { bars } = chart;
  if (bars.length === 0) return <p className="text-muted chart-empty">{`No ${noun}s in this period.`}</p>;
  const model = costModel(chart, currency, heading, noun);
  const unit = currency ?? "AI_CREDITS";
  const format = (value: number) => formatTick(value, unit);
  // The layout may order markers by position; each one carries its model key.
  const markerByKey = new Map(chart.markers.map((marker, index) => [`price-${index}`, marker]));
  const marks = ({ layout, spec }: MarkContext) => (
    <>
      {layout.slots.map((slot, index) =>
        slot.kind === "known" && slot.idle ? (
          <text key={slot.key} data-empty="" x={spec.left + slot.band.x + slot.band.width / 2} y={BASE - 6} transform={`rotate(-90 ${spec.left + slot.band.x + slot.band.width / 2} ${BASE - 6})`} className="view-chart-axis ct-empty">
            0 turns
            <title>{bars[index]!.title}</title>
          </text>
        ) : null,
      )}
      {layout.markers.map((marker) => {
        const source = markerByKey.get(marker.key)!;
        const inferred = source.inferred;
        const at = spec.left + marker.x;
        const diamond = `${at},${TOP - 2 - DIAMOND} ${at + DIAMOND},${TOP - 2} ${at},${TOP - 2 + DIAMOND} ${at - DIAMOND},${TOP - 2}`;
        return (
          <g key={marker.key} data-marker={marker.kind} className={inferred ? "ct-marker ct-marker-inferred" : "ct-marker"}>
            <title>{source.title}</title>
            <line x1={at} x2={at} y1={TOP - 2} y2={BASE} strokeDasharray={inferred ? "4 3" : undefined} />
            <polygon points={diamond} fill={inferred ? "var(--color-bg, transparent)" : "currentColor"} />
          </g>
        );
      })}
    </>
  );
  const slotTitle = (_slot: ColumnSlot, index: number) => bars[index]!.title;
  return (
    <TwinChart model={model} format={format}>
      <ColumnsChart model={model} format={format} spec={costSpec(chart.leftInset)} name={describeCostChart(chart, heading, noun)} slotTitle={slotTitle} marks={marks} />
    </TwinChart>
  );
}
