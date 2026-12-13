// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { layoutColumnsOverTime, UNKNOWN_TEXT, type ColumnSlot, type ColumnsFrame, type ColumnsLayout, type ColumnsOverTimeModel, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import { useId, type ReactNode } from "react";

// A thin renderer of the chart core's columns model for the chat views: it
// paints the layout (bars, gap runs, remainder caps, tick and axis labels)
// and owns no scale, tick or missing-data rule. Each chart passes its view
// box and plot, the core's frame options, and the marks the core does not
// draw (event diamonds, price-change lines).

export interface ColumnsSpec {
  // The svg's view box.
  readonly width: number;
  readonly height: number;
  // The plot: its left edge and top, and the baseline's y. The right edge sits 4 units in from the view box.
  readonly left: number;
  readonly top: number;
  readonly base: number;
  // The axis labels sit this far left of the plot.
  readonly tickGap: number;
  // Where the period labels sit, and any attributes they carry.
  readonly labelY: number;
  readonly labelProps?: Readonly<Record<string, string>>;
  // A known 0 still shows as a 1-unit stub (the figure is known, not missing).
  readonly zeroStub: boolean;
  // The core's frame options; the plot's size comes from the view box.
  readonly frame: Omit<ColumnsFrame, "width" | "height">;
}

const RIGHT = 4;

export const plotOf = (spec: ColumnsSpec) => ({ width: spec.width - spec.left - RIGHT, height: spec.base - spec.top });

export function columnsLayoutFor(model: ColumnsOverTimeModel, spec: ColumnsSpec): ColumnsLayout {
  return layoutColumnsOverTime(model, { ...spec.frame, ...plotOf(spec) });
}

export interface MarkContext {
  readonly layout: ColumnsLayout;
  readonly spec: ColumnsSpec;
}

interface ColumnsChartProps {
  model: ColumnsOverTimeModel;
  format: ValueFormatter;
  // The axis ticks' text, when it must not follow the bars' own texts (a lookup
  // of those answers a tick at the same value with that bar's text).
  tickFormat?: ValueFormatter;
  spec: ColumnsSpec;
  // The accessible name: role="img" hides the titles, so it carries the figures.
  name: string;
  // One column's tooltip, in the chart's own words.
  slotTitle: (slot: ColumnSlot, index: number) => string;
  // Marks drawn over the columns.
  marks?: (context: MarkContext) => ReactNode;
}

export function ColumnsChart({ model, format, tickFormat = format, spec, name, slotTitle, marks }: ColumnsChartProps) {
  const hatchId = `hatch-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const layout = columnsLayoutFor(model, spec);
  const { left, top, base } = spec;
  const at = (value: number) => Number(value.toFixed(3));
  return (
    <svg className="view-chart" role="img" aria-label={name} data-chart={model.kind} viewBox={`0 0 ${spec.width} ${spec.height}`} width="100%">
      <defs>
        <pattern id={hatchId} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="2.5" y1="0" x2="2.5" y2="5" stroke="var(--color-text-muted)" strokeWidth="1.4" />
        </pattern>
      </defs>
      <line x1={left} x2={spec.width - RIGHT} y1={base} y2={base} stroke="var(--color-border-tertiary, var(--color-border-hairline))" />
      {layout.ticks.map((tick) => (
        <text key={tick.value} data-number="" x={left - spec.tickGap} y={at(top + tick.y + 3)} textAnchor="end" className="view-chart-axis">
          {tickFormat(tick.value)}
        </text>
      ))}
      {layout.axisLabels.map((label) => (
        <text key={label.key} x={at(left + label.x)} y={spec.labelY} textAnchor="middle" className="view-chart-axis" {...spec.labelProps}>
          {label.label}
        </text>
      ))}
      {layout.slots.map((slot, index) => {
        // The tooltips follow the periods' order, so a gap is drawn where its first period sits.
        if (slot.kind === "unknown") {
          const gap = layout.gaps.find((candidate) => candidate.keys[0] === slot.key);
          if (gap === undefined) return null;
          return (
            // The marker's own rect is the run's box; the hatched bars inside it are each period's gap.
            <g key={gap.keys[0]} data-unknown="">
              <rect x={at(left + gap.rect.x)} y={at(top + gap.rect.y)} width={at(gap.rect.width)} height={at(gap.rect.height)} fill="none" />
              {layout.slots.map((inRun, inRunIndex) =>
                inRun.kind === "unknown" && gap.keys.includes(inRun.key) ? (
                  <rect key={inRun.key} x={at(left + inRun.gap.x)} y={at(top + inRun.gap.y)} width={at(inRun.gap.width)} height={at(inRun.gap.height)} fill={`url(#${hatchId})`}>
                    <title>{slotTitle(inRun, inRunIndex)}</title>
                  </rect>
                ) : null,
              )}
              <text x={at(left + gap.rect.x + gap.rect.width / 2)} y={at(top - 2)} textAnchor="middle" className="view-chart-axis">
                {UNKNOWN_TEXT}
              </text>
            </g>
          );
        }
        // An idle period (nothing ran) has nothing to draw; a chart that says so does it in its marks.
        if (slot.kind === "known" && slot.idle) return null;
        const stub = spec.zeroStub && slot.bar.height === 0;
        const height = stub ? 1 : slot.bar.height;
        return (
          <g key={slot.key}>
            <rect data-bar={slot.key} x={at(left + slot.bar.x)} y={at(top + slot.bar.y + slot.bar.height - height)} width={at(slot.bar.width)} height={at(height)} fill="var(--color-accent)">
              <title>{slotTitle(slot, index)}</title>
            </rect>
            {slot.kind === "partial" && (
              // A floor: the figure covers only some of the period, so the cap above the bar is hatched.
              <rect data-partial={slot.key} x={at(left + slot.remainder.x)} y={at(top + slot.remainder.y)} width={at(slot.remainder.width)} height={at(slot.remainder.height)} fill={`url(#${hatchId})`} stroke="var(--color-accent)" strokeWidth="1" />
            )}
          </g>
        );
      })}
      {marks?.({ layout, spec })}
    </svg>
  );
}
