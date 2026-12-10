// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The replay baseline's fixture and expectations, shared by its two mounts:
// the whole App (baselines/replay.baseline.test.tsx, phase 0) and the feature
// folder alone (features/replay/replay.baseline.test.tsx, phase 3). Both must
// show the same picker, strip, columns, note, panel and comparison. No
// mounting here.
import { screen, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import type { Session, SessionReplayComparison } from "@agent-cost-analyzer/domain";
import { NOT_REPLAYED_REASON } from "./replay-fixture.js";
import { makeTurn } from "./turn-fixture.js";
import { tableHeaders, tableRows } from "../baselines/baseline-app.js";

export const summary: Session = { id: "s1", mode: "analyze", title: "Refactor the loader", model: "claude-opus-5.5", providerId: "claude-code", usageDataAvailable: true, turns: [], turnCount: 3, costAiCredits: { known: true, value: 80 } };
export const full: Session = { ...summary, turns: [0, 1, 2].map((index) => makeTurn({ index, explanation: `turn ${index} explanation` })) };

const total = (value: number | null) => ({ value, knownTurns: value === null ? 0 : 2, turns: 3 });
export const comparison: SessionReplayComparison = {
  simulated: true,
  sessionId: "s1",
  providerId: "claude-code",
  currency: "USD",
  measuredModels: ["claude-opus-5.5"],
  measured: total(0.8),
  entries: [
    { model: "claude-haiku-5.5", vendorId: "anthropic", total: total(0.12), replayedTurns: 2, isMeasuredModel: false, isMixedSessionModel: false },
    { model: "gpt-6.1-sol", vendorId: "openai", total: total(null), replayedTurns: 2, isMeasuredModel: false, isMixedSessionModel: false },
  ],
};

export async function expectPickerOffersVendorModels(): Promise<void> {
  const picker = await screen.findByLabelText("Replay on");
  expect(within(picker).getAllByRole("option").map((option) => [option.textContent, (option as HTMLOptionElement).disabled])).toEqual([
    ["Off (measured only)", false],
    ["claude-sonnet-5.5", false],
    ["claude-opus-5.5 (this session)", false],
    ["claude-haiku-5.5", false],
    ["gpt-6.1-sol", false],
    ["kimi-k3 (not simulated)", true],
  ]);
  expect(screen.getByText("Choose a model in Replay on to see what this session would have cost there, beside what it did cost. The replay keeps the session's turns and token counts; only caching and prices change.")).toBeInTheDocument();
}

export function expectSummaryStrip(): void {
  const strip = screen.getByRole("region", { name: "Replay summary" });
  expect(strip).toHaveTextContent("Measured · claude-opus-5.5$0.80");
  expect(strip).toHaveTextContent("claude-sonnet-5.5Simulated$0.48");
  expect(strip).toHaveTextContent("Difference−$0.32 −40.0% · USD");
  expect(strip).toHaveTextContent("This session would have cost about $0.48 on claude-sonnet-5.5.");
  expect(strip).toHaveTextContent("Priced at the Anthropic API's prices as of 2026-10-21");
}

export function expectCoverageAndSelfCheck(): void {
  const strip = screen.getByRole("region", { name: "Replay summary" });
  expect(strip).toHaveTextContent(`2 of 3 turns replayed; 1 not replayed: ${NOT_REPLAYED_REASON}`);
  expect(strip).toHaveTextContent("✓ Replay matches the log on claude-opus-5.5: 100% of compared requests");
}

export function expectSimulatedColumn(): void {
  const table = screen.getAllByRole("table").find((candidate) => within(candidate).queryByRole("columnheader", { name: "Simulated claude-sonnet-5.5" }))!;
  expect(tableHeaders(table)).toContain("Simulated claude-sonnet-5.5");
  const simulated = tableRows(table).map((row) => row[row.length - 1]);
  expect(simulated).toEqual(["$0.31", `not replayed ${NOT_REPLAYED_REASON}`, "$0.17"]);
}

export function expectTurnSideBySide(): void {
  const note = screen.getByRole("region", { name: "Simulated on claude-sonnet-5.5" });
  expect(note).toHaveTextContent("◐PartialMeasuredSimulatedCache read30,00029,000Cache write2001,200Cost, USD$0.52$0.31");
}

export async function expectSummaryPanel(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole("button", { name: "Replay summary" }));

  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("Measured on claude-opus-5.5 · computed on request, never stored");
  expect(dialog).toHaveTextContent("2 of 3 turns replayed (6 of 9 requests)");
  expect(dialog).toHaveTextContent("Both totals cover the same 2 turns; turns not replayed, or with an unknown cost, are left out of both.");
  expect(dialog).toHaveTextContent("8 of 8 compared requests match. The first request isn't compared (cold start).");
  expect(dialog).toHaveTextContent("A1 · Same conversationunknownmain caveatthe other model gets the same prompts. It wouldn't.");
  expect(dialog).toHaveTextContent("A4 · Inferred cache writesnot used for this session");
}

export async function expectOffRemovesFigures(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.selectOptions(screen.getByLabelText("Replay on"), "");

  expect(screen.queryByRole("region", { name: "Replay summary" })).not.toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "Simulated claude-sonnet-5.5" })).not.toBeInTheDocument();
}

export async function expectCompareModels(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole("button", { name: "Compare models" }));

  const table = await screen.findByRole("table", { name: "Simulated cost of this session on each model, beside its measured cost of $0.80" });
  expect(tableHeaders(table)).toEqual(["Model", "Vendor", "Channel", "SimulatedTotal (USD)", "Simulatedvs measured", "Turns replayed", "Remove"]);
  expect(tableRows(table).map((row) => row.slice(0, 7))).toEqual([
    ["claude-haiku-5.5", "Anthropic", "Anthropic API", "$0.12", "−$0.68 (−85.0%)", "2 of 3", "✕"],
    ["gpt-6.1-sol", "OpenAI", "OpenAI API", "unknown", "unknown", "2 of 3", "✕"],
  ]);
  expect(screen.getByText("gpt-6.1-sol is replayed, but not priced: no simulated turn has a known price on this channel and date, so its total is unknown, not $0.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Compare models" })).toHaveAttribute("aria-pressed", "true");
}
