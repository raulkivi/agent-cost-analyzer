// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useId } from "react";
import { layoutWaterfall, toTable, UNKNOWN_TEXT, waterfallSummary, waterfallValueText, type ValueFormatter, type WaterfallFrame, type WaterfallModel, type WaterfallSlot } from "@agent-cost-analyzer/charts-core";
import { formatAmount, type DisplayUnit } from "../lib/cost/cost-format.js";
import type { WaterfallStep } from "../lib/cost/project-model.js";
import { waterfallModelFromSteps } from "../lib/cost/waterfall-model.js";
import { chartTableProps } from "./chart-table-props.js";
import { ColumnGaps } from "./column-marks.js";
import { ViewAsTable } from "./ViewAsTable.js";

// Phase 15 step 15.10 (plan §8.4, §11.4; board 3): the price-versus-usage
// waterfall, from period A's cost through the usage, price and mix effects
// to period B's. Totals stand on the axis; effects float between the levels
// they move between, joined by dashed connectors. Increases and decreases
// use the diverging pair and always carry their written sign (never color
// alone); "View as table" gives the same figures. A thin renderer: the
// levels, the missing-data rule and the table come from the chart core.

const WIDTH = 480;
const HEIGHT = 240;
export const WATERFALL_MARGIN = { top: 24, right: 8, bottom: 28, left: 8 };
export const WATERFALL_FRAME: WaterfallFrame = { width: WIDTH - WATERFALL_MARGIN.left - WATERFALL_MARGIN.right, height: HEIGHT - WATERFALL_MARGIN.top - WATERFALL_MARGIN.bottom };

// Today's class and data-kind names for a step: a total, or an effect that
// raises, lowers or does not change the cost.
function kindOf(slot: WaterfallSlot): "total" | "increase" | "decrease" | "none" {
  if (slot.step === "total") return "total";
  if (slot.kind === "unknown") return "none";
  return slot.direction === "up" ? "increase" : slot.direction === "down" ? "decrease" : "none";
}

// The whole walk in words, as a sighted reader follows it.
export function waterfallName(model: WaterfallModel, format: ValueFormatter): string {
  const parts = model.steps.map((step) => `${step.kind === "total" ? step.label : step.label.toLowerCase()} ${waterfallValueText(step, format)}`);
  return `${model.title}. ${parts.join(", ")} ${model.valueLabel}.`;
}

export function WaterfallChart({ model, format }: { model: WaterfallModel; format: ValueFormatter }) {
  const { left, top } = WATERFALL_MARGIN;
  const layout = layoutWaterfall(model, WATERFALL_FRAME);
  const baseline = top + layout.baselineY;
  const { unknownCount } = waterfallSummary(model);
  const hatchId = `waterfall-hatch-${useId().replace(/:/g, "")}`;

  return (
    <ViewAsTable table={chartTableProps(toTable(model, format))}>
      <svg
        role="img"
        data-chart={layout.kind}
        aria-label={waterfallName(model, format)}
        {...(unknownCount === 0 ? {} : { "aria-description": `${unknownCount} ${unknownCount === 1 ? "step" : "steps"} ${UNKNOWN_TEXT}` })}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width="100%"
        className="waterfall"
      >
        {layout.slots.some((slot) => slot.kind === "partial") && (
          <defs>
            <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="var(--color-bg)" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-series-1)" strokeWidth="2" />
            </pattern>
          </defs>
        )}
        <line x1={left} x2={WIDTH - WATERFALL_MARGIN.right} y1={baseline} y2={baseline} className="waterfall-axis" />
        {layout.connectors.map((link) => (
          <line key={`link-${model.steps[link.from]!.key}`} x1={left + link.x1} x2={left + link.x2} y1={top + link.y} y2={top + link.y} className="waterfall-link" />
        ))}
        <ColumnGaps layout={layout} left={left} top={top} />
        {layout.slots.map((slot) => {
          const step = model.steps[slot.index]!;
          const center = left + slot.band.x + slot.band.width / 2;
          const kind = kindOf(slot);
          const bar = slot.kind === "unknown" ? null : slot.bar;
          // The figure sits above what is drawn: the remainder, the bar, or the baseline when the step cannot be placed.
          const labelY = slot.kind === "partial" ? top + slot.remainder.y : bar === null ? baseline : top + bar.y;
          return (
            <g key={slot.key}>
              {bar !== null && (
                <rect data-step={slot.key} data-kind={kind} data-bar={slot.key} className={`waterfall-bar waterfall-${kind}`} x={left + bar.x} y={top + bar.y} width={bar.width} height={bar.height} rx={2} />
              )}
              {slot.kind === "partial" && (
                <rect data-partial={slot.key} x={left + slot.remainder.x} y={top + slot.remainder.y} width={slot.remainder.width} height={slot.remainder.height} fill={`url(#${hatchId})`} className="waterfall-remainder" />
              )}
              {slot.kind !== "unknown" && (
                <text data-value={slot.key} data-number="" x={center} y={labelY - 6} textAnchor="middle" className="waterfall-value">
                  {waterfallValueText(step, format)}
                </text>
              )}
              <text x={center} y={HEIGHT - 8} textAnchor="middle" className="waterfall-name">
                {step.label}
              </text>
            </g>
          );
        })}
      </svg>
    </ViewAsTable>
  );
}

interface WaterfallProps {
  ariaLabel: string;
  steps: WaterfallStep[];
  unit: DisplayUnit;
}

// The chat view's cost change result (mcp-apps) still hands its steps in
// this shape; it renders the core's model directly from task 4.4 on.
export function Waterfall({ ariaLabel, steps, unit }: WaterfallProps) {
  return <WaterfallChart model={waterfallModelFromSteps(ariaLabel, steps, unit)} format={(value) => formatAmount(value, unit)} />;
}
