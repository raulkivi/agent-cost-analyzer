// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { layoutPartition, toTable } from "@agent-cost-analyzer/charts-core";
import type { ContextOverheadView } from "../../view-models/index.js";
import { PARTITION_FRAME, PartitionBar } from "../charts/partition-bar.js";
import { useTableToggle } from "../charts/chart-twin.js";
import { contextPartition } from "./context-partition.js";

// The context-overhead bar: the system prompt split into the components the
// log names, drawn from the chart core's partition (C02). Segments are sized
// by their known counts; an unknown component has a hatched marker after them
// and reads "Unknown" in the legend (constraint 6).

// The first segment is the chart bars' data accent, so a single-segment bar
// matches the turn chart in both themes. --color-accent-fill-active is the
// strong accent shade, which is pale in dark mode and reads as a glaring
// block when it is the only color. Every shade reaches 3:1 on the ground
// (the pale --color-surface-selected did not: 1.3:1); neighbors also differ by
// pattern (PartitionBar).
const SHADES = ["var(--color-accent)", "var(--color-accent-fill-active)", "var(--color-text-muted)", "var(--color-accent-fill)"];

export function ContextOverhead({ overhead }: { overhead: ContextOverheadView }) {
  const { systemPrompt } = overhead;
  if (systemPrompt === undefined) {
    return (
      <p className="text-muted">
        {overhead.unavailableReason ?? "Not recorded."}
        {overhead.unusedToolsText !== undefined && <> · {overhead.unusedToolsText}</>}
      </p>
    );
  }
  return <SystemPromptBar overhead={overhead} systemPrompt={systemPrompt} />;
}

function SystemPromptBar({ overhead, systemPrompt }: { overhead: ContextOverheadView; systemPrompt: NonNullable<ContextOverheadView["systemPrompt"]> }) {
  const { model, format, name } = contextPartition(systemPrompt);
  const drawn = layoutPartition(model, PARTITION_FRAME).slots.length > 0;
  const { button, panel } = useTableToggle(toTable(model, format));
  return (
    <>
      {drawn && (
        <>
          <div className="view-twin-tools">{button}</div>
          <PartitionBar model={model} name={name} shades={SHADES} />
        </>
      )}
      <div className="view-legend">
        <span>System prompt {systemPrompt.tokens.text}</span>
        {systemPrompt.components.map((component) => (
          <span key={component.label}>{component.label} {component.tokens.text}</span>
        ))}
        {overhead.unusedToolsText !== undefined && <span>{overhead.unusedToolsText}</span>}
      </div>
      {drawn && panel}
    </>
  );
}
