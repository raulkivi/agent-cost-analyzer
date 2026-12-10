// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fromNullable, partition, partitionSummary, type PartitionModel, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import type { ContextOverheadView } from "../../view-models/index.js";
import { formatTokens } from "../../view-models/format.js";

// The system prompt's split as a core partition (C02). The view model carries
// each count already formatted, so the formatter answers with that text for
// a count it has and formats the remainder the same way the counts were.

type SystemPrompt = NonNullable<ContextOverheadView["systemPrompt"]>;

const NO_TOTAL = "The system prompt's total is not recorded";
const NO_COUNT = "No token count for this component";

export interface ContextPartition {
  readonly model: PartitionModel;
  readonly format: ValueFormatter;
  // What the chart is called: the prompt and each component's text, then how many are unknown.
  readonly name: string;
}

export function contextPartition(systemPrompt: SystemPrompt): ContextPartition {
  const model = partition({
    title: "System prompt",
    unit: "tokens",
    partLabel: "Component",
    valueLabel: "Tokens",
    total: fromNullable(systemPrompt.value, NO_TOTAL),
    parts: systemPrompt.components.map((component, index) => ({ key: `component-${index}`, label: component.label, datum: fromNullable(component.value, NO_COUNT) })),
  });
  const texts = new Map<number, string>();
  if (systemPrompt.value !== null) texts.set(systemPrompt.value, systemPrompt.tokens.text);
  for (const component of systemPrompt.components) if (component.value !== null) texts.set(component.value, component.tokens.text);
  const { unknownCount } = partitionSummary(model);
  const parts = systemPrompt.components.map((component) => `${component.label} ${component.tokens.text}`).join(", ");
  return {
    model,
    format: (value) => texts.get(value) ?? formatTokens(value),
    name: `System prompt ${systemPrompt.tokens.text}: ${parts}${unknownCount > 0 ? `; ${unknownCount} ${unknownCount === 1 ? "component" : "components"} unknown` : ""}`,
  };
}
