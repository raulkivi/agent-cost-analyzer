// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { layoutWaterfall, toTable, UNKNOWN_TEXT, waterfallSummary, waterfallValueText, type ValueFormatter, type WaterfallFrame, type WaterfallModel, type WaterfallSlot } from "@agent-cost-analyzer/charts-core";
import { useId, useState } from "react";
import { CoreTable } from "./chart-twin.js";

// A thin renderer of the chart core's waterfall (charts-core.md §3.5) for the
// chat cost-change view: totals stand on the axis, effects float between the
// levels the core placed them at, joined by dashed connectors. It owns no
// level, scale or missing-data rule, and an effect always carries its
// written sign, never color alone. The waterfall-* classes are styled by the
// shared theme until phase 5 moves them.

const WIDTH = 480;
const HEIGHT = 240;
export const WATERFALL_MARGIN = { top: 24, right: 8, bottom: 28, left: 8 };
export const WATERFALL_FRAME: WaterfallFrame = { width: WIDTH - WATERFALL_MARGIN.left - WATERFALL_MARGIN.right, height: HEIGHT - WATERFALL_MARGIN.top - WATERFALL_MARGIN.bottom };

// The class and data-kind name of a step: a total, or an effect that raises, lowers or does not change the cost.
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
  const hatchId = `waterfall-hatch-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [showTable, setShowTable] = useState(false);
  const at = (value: number) => Number(value.toFixed(3));

  const chart = (
    <svg
      role="img"
      data-chart={layout.kind}
      aria-label={waterfallName(model, format)}
      {...(unknownCount === 0 ? {} : { "aria-description": `${unknownCount} ${unknownCount === 1 ? "step" : "steps"} ${UNKNOWN_TEXT}` })}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width="100%"
      className="waterfall"
    >
      {(layout.gaps.length > 0 || layout.slots.some((slot) => slot.kind === "partial")) && (
        <defs>
          <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-text-muted)" strokeWidth="1.4" />
          </pattern>
        </defs>
      )}
      <line x1={left} x2={WIDTH - WATERFALL_MARGIN.right} y1={baseline} y2={baseline} className="waterfall-axis" />
      {layout.connectors.map((link) => (
        <line key={`link-${model.steps[link.from]!.key}`} x1={at(left + link.x1)} x2={at(left + link.x2)} y1={at(top + link.y)} y2={at(top + link.y)} className="waterfall-link" />
      ))}
      {layout.gaps.map((gap) => (
        <g key={gap.keys[0]} data-unknown="">
          <rect x={at(left + gap.rect.x)} y={at(top + gap.rect.y)} width={at(gap.rect.width)} height={at(gap.rect.height)} fill={`url(#${hatchId})`} />
          <text x={at(left + gap.rect.x + gap.rect.width / 2)} y={top - 2} textAnchor="middle" className="view-chart-axis">
            {gap.label}
          </text>
        </g>
      ))}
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
              <rect data-step={slot.key} data-kind={kind} data-bar={slot.key} className={`waterfall-bar waterfall-${kind}`} x={at(left + bar.x)} y={at(top + bar.y)} width={at(bar.width)} height={at(bar.height)} rx={2} />
            )}
            {slot.kind === "partial" && (
              <rect data-partial={slot.key} x={at(left + slot.remainder.x)} y={at(top + slot.remainder.y)} width={at(slot.remainder.width)} height={at(slot.remainder.height)} fill={`url(#${hatchId})`} className="waterfall-remainder" />
            )}
            {slot.kind !== "unknown" && (
              <text data-value={slot.key} data-number="" x={at(center)} y={at(labelY - 6)} textAnchor="middle" className="waterfall-value">
                {waterfallValueText(step, format)}
              </text>
            )}
            <text x={at(center)} y={HEIGHT - 8} textAnchor="middle" className="waterfall-name">
              {step.label}
            </text>
          </g>
        );
      })}
    </svg>
  );

  // The toggle swaps the chart for its table, as the web chart's did; its name never changes.
  return (
    <div className="chart">
      <div className="chart-toolbar">
        <span />
        <button type="button" className="btn btn-ghost chart-table-toggle" aria-pressed={showTable} onClick={() => setShowTable((current) => !current)}>
          View as table
        </button>
      </div>
      {showTable ? <CoreTable table={toTable(model, format)} /> : chart}
    </div>
  );
}
