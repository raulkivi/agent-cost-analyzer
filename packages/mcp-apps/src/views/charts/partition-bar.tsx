// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { layoutPartition, type PartitionFrame, type PartitionModel } from "@agent-cost-analyzer/charts-core";

// The segmented bar (charts-core.md §3.6) painted from the core's layout:
// one segment per part with a drawn width, then one hatched marker for every
// unknown part. The renderer holds no share, width or missing-data rule; it
// takes the layout's x and width as percents of a bar 100 units wide.

// The bar is a row of the page's width, so the layout is in percent.
export const PARTITION_FRAME: PartitionFrame = { width: 100 };

// Neighboring parts are different things, so each also carries a fill pattern
// (views.css, [data-pattern]): color alone would not tell them apart (WCAG
// 1.4.1; the UI check's chart-mark rule, check 1.8). Solid first, so a lone
// part stays plain like the other charts' bars.
const PATTERNS = ["solid", "diagonal", "dots", "cross"] as const;

const fixed = (value: number) => Number(value.toFixed(4));

export interface PartitionBarProps {
  readonly model: PartitionModel;
  // The chart's accessible name: what it shows and how many parts are unknown.
  readonly name: string;
  // The segments' backgrounds in drawn order, repeating. Each reaches 3:1 on the page's ground.
  readonly shades: readonly string[];
}

export function PartitionBar({ model, name, shades }: PartitionBarProps) {
  const layout = layoutPartition(model, PARTITION_FRAME);
  const drawn = layout.slots.flatMap((slot) => (slot.kind === "known" && slot.rect.width > 0 ? [slot] : []));
  const marker = layout.gaps[0];
  return (
    <div className="view-stack" role="img" aria-label={name} data-chart={model.kind} data-compact="">
      {drawn.map((slot, index) => (
        <span key={slot.key} data-bar={slot.key} data-segment={slot.key} data-pattern={PATTERNS[index % PATTERNS.length]} style={{ width: `${fixed(slot.rect.width)}%`, backgroundColor: shades[index % shades.length] }} />
      ))}
      {marker !== undefined && <span className="view-stack-gap" data-unknown="" data-box={`${marker.rect.x} ${marker.rect.y} ${marker.rect.width} ${marker.rect.height}`} title={marker.label} style={{ width: `${fixed(marker.rect.width)}%` }} />}
    </div>
  );
}
