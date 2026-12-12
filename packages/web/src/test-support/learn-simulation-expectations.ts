// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The Learn vendor simulation baseline's fixture and expectations, shared by
// its two mounts: the whole App (baselines/learn-simulation.baseline.test.tsx,
// written before the extraction, task 3.8b) and the feature folder alone
// (features/learn-simulation/learn-simulation.baseline.test.tsx). Both must
// show the same picker bar, note, differences, Vendors tab and sources. No
// mounting here.
import { screen, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import type { Session, VendorComparison, VendorProfileSummary } from "@agent-cost-analyzer/domain";
import { makeTurn } from "./turn-fixture.js";

type User = ReturnType<typeof userEvent.setup>;

const profile = (vendorId: string, models: [string, boolean][]): VendorProfileSummary => ({
  vendorId,
  displayName: vendorId === "anthropic" ? "Anthropic" : "OpenAI",
  defaultModelId: models[0]![0],
  models: models.map(([modelId, simulated]) => ({
    modelId,
    displayName: modelId,
    simulated,
    ...(simulated ? {} : { reason: "Not simulated: caching behavior isn't documented" }),
  })),
  assumptions: [{ text: "Copilot places breakpoints after tools.", confidence: "unknown" }],
  sources: [{ id: "s", title: "Anthropic prompt caching", url: "https://example.com/caching", checkedAt: "2026-11-03" }],
  oldestCheckedAt: "2026-11-03",
});

export const profiles: VendorProfileSummary[] = [
  profile("anthropic", [["claude-sonnet-5.5", true], ["claude-opus-5.5", true]]),
  profile("openai", [["gpt-6.1-sol", true]]),
];

// The scenario Cache Basics replayed on a model: one turn with a cache miss.
export const simulatedScenario = (modelId = "claude-sonnet-5.5"): Session => ({
  id: "cache-basics",
  mode: "learn",
  title: "Cache Basics",
  model: modelId,
  usageDataAvailable: true,
  turnCount: 1,
  costAiCredits: { known: true, value: 1.2 },
  turns: [
    makeTurn({
      index: 1,
      explanation: "vendor neutral text",
      simulation: { vendorId: "anthropic", modelId, cacheOutcome: "miss", note: `On ${modelId}: cache miss.`, confidence: "inferred", sourceIds: [] },
    }),
  ],
});

// The list's own entry: a summary without turns.
export const scenarioSummary: Session = { ...simulatedScenario(), turns: [] };

export const comparison: VendorComparison = {
  scenarioId: "cache-basics",
  entries: [
    {
      vendorId: "anthropic",
      modelId: "claude-sonnet-5.5",
      displayName: "claude-sonnet-5.5",
      simulated: true,
      totalAiCredits: { known: true, value: 1.2 },
      turns: [{ index: 1, cacheOutcome: "miss", aiCredits: { known: true, value: 1.2 }, note: "Sonnet note", sourceIds: [] }],
    },
    {
      vendorId: "openai",
      modelId: "gpt-6.1-sol",
      displayName: "gpt-6.1-sol",
      simulated: true,
      totalAiCredits: { known: true, value: 0.9 },
      turns: [{ index: 1, cacheOutcome: "hit", aiCredits: { known: true, value: 0.9 }, note: "GPT note", sourceIds: [] }],
    },
  ],
};

export async function expectPickerBar(): Promise<void> {
  expect(await screen.findByLabelText("Simulate on")).toHaveValue("claude-sonnet-5.5");
  expect(screen.getByText(/1 assumption/i)).toBeInTheDocument();
}

export async function expectSimulationNote(modelId = "claude-sonnet-5.5"): Promise<void> {
  expect(await screen.findByText(`On ${modelId}: cache miss.`)).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Cache" })).toBeInTheDocument();
}

export function expectSourcesFooter(): void {
  expect(screen.getByRole("link", { name: "Anthropic prompt caching" })).toBeInTheDocument();
}

export async function expectVendorDifferences(): Promise<void> {
  expect(await screen.findByRole("heading", { name: "How vendors differ" })).toBeInTheDocument();
  expect(screen.getByText("Sonnet note")).toBeInTheDocument();
  expect(screen.getByText("GPT note")).toBeInTheDocument();
}

export async function pickModel(user: User, modelId: string): Promise<void> {
  await user.selectOptions(await screen.findByLabelText("Simulate on"), modelId);
}

export async function expectVendorsTab(user: User): Promise<void> {
  await user.click(await screen.findByRole("tab", { name: "Vendors" }));

  expect(await screen.findByLabelText("Sort by")).toBeInTheDocument();
  expect(within(screen.getByRole("list", { name: /each vendor/ })).getByText("gpt-6.1-sol")).toBeInTheDocument();
}

export async function addModelInVendorsTab(user: User, modelId: string): Promise<void> {
  await user.selectOptions(screen.getByLabelText("Add a model"), modelId);
  await user.click(screen.getByRole("button", { name: "Add" }));
}

export function expectNoSimulation(): void {
  expect(screen.queryByLabelText("Simulate on")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Anthropic prompt caching" })).not.toBeInTheDocument();
}
