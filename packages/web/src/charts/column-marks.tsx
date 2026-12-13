// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { columnsOverTimeSummary, UNKNOWN_TEXT, type ColumnsOverTimeModel, type GapMarker } from "@agent-cost-analyzer/charts-core";

// .chart-axis-text is 10px with tabular figures: about 6px a character.
const CHAR_WIDTH = 6;
// Air between neighboring axis labels so they never touch.
const LABEL_GAP = 6;

// The room one axis label needs, from the longest label: the chart core
// thins labels to this spacing, so none overlaps its neighbor whatever the
// column step or panel width.
export function axisLabelRoom(labels: readonly string[]): number {
  const widest = Math.max(0, ...labels.map((label) => label.length));
  return widest * CHAR_WIDTH + LABEL_GAP;
}

// The renderer's half of the missing-data rule for columns: the core says
// where each run of unknown periods is; this paints it. The word sits in the
// margin above the run, kept inside the plot's sides. `left` and `top` are
// the plot's margins in the svg.
export function ColumnGaps({ layout, left, top }: { layout: { readonly width: number; readonly gaps: readonly GapMarker[] }; left: number; top: number }) {
  const wordWidth = UNKNOWN_TEXT.length * CHAR_WIDTH;
  return (
    <>
      {layout.gaps.map((gap) => {
        const center = left + gap.rect.x + gap.rect.width / 2;
        const x = Math.min(Math.max(center, left + wordWidth / 2), left + layout.width - wordWidth / 2);
        return (
          <g key={gap.keys[0]} data-unknown="">
            <rect x={left + gap.rect.x} y={top + gap.rect.y} width={gap.rect.width} height={gap.rect.height} className="cost-gap-band" />
            <text x={x} y={top - 2} textAnchor="middle" className="chart-axis-text">
              {gap.label}
            </text>
          </g>
        );
      })}
    </>
  );
}

// The accessible name says what a sighted reader sees: how many periods
// are unknown.
export function columnsChartName(model: ColumnsOverTimeModel): string {
  const { unknownCount } = columnsOverTimeSummary(model);
  if (unknownCount === 0) return model.title;
  const noun = model.periodLabel.toLowerCase();
  return `${model.title}, ${unknownCount} ${unknownCount === 1 ? noun : `${noun}s`} ${UNKNOWN_TEXT}`;
}
