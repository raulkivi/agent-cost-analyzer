// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The savings baseline's fixtures and expectations, shared by its two
// mounts: the whole App (baselines/savings.baseline.test.tsx, phase 0) and
// the feature folder alone over an in-memory transport and route
// (features/savings/savings.baseline.test.tsx, phase 3). Both must show the
// same filters, rows and details. No mounting here.
import { screen, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import type { SavingsReport, Session } from "@agent-cost-analyzer/domain";
import { makeSavingsReport, UNPRICED, UNPRICED_ROW } from "./savings-fixture.js";

export const sessionSummary: Session = { id: "s1", mode: "analyze", title: "Fix tests", model: "claude", usageDataAvailable: true, turns: [], turnCount: 2, costAiCredits: { known: false, reason: "not extracted" } };

// Every opportunity is unpriced: the report must say so instead of showing zeros.
export const unpricedReport = (): SavingsReport => makeSavingsReport({ opportunities: [{ ...UNPRICED_ROW, perWeek: UNPRICED, perWindow: UNPRICED }], simulated: [], notAnalysed: [] });
export const emptyReport = (): SavingsReport => makeSavingsReport({ opportunities: [], simulated: [], notAnalysed: [] });

// A row is one button; its accessible name is what a screen reader says (the rank is decoration).
function expectRows(list: string, names: string[]) {
  const buttons = within(screen.getByRole("list", { name: list })).getAllByRole("button");
  expect(buttons).toHaveLength(names.length);
  names.forEach((name, index) => expect(buttons[index]).toHaveAccessibleName(name));
}

export function expectFiltersAndWindow(): void {
  expect(screen.getByRole("combobox", { name: "Window" })).toHaveValue("30");
  expect(screen.getByRole("combobox", { name: "Provider" })).toHaveValue("");
  expect(screen.getByRole("combobox", { name: "Prices" })).toHaveValue("as-of-use");
  expect(screen.getByRole("checkbox", { name: "Include simulated" })).not.toBeChecked();
  expect(screen.getByText("Oct 15 – Nov 13, 30 days. Amounts are per week (30 days ÷ 4.3). Changes are ranked by the high end; the low end sits beside it. Opportunities overlap, so they are not added up.")).toBeInTheDocument();
}

export function expectAiCreditsRanking(): void {
  expect(screen.getByRole("heading", { name: "AI Credits" })).toBeInTheDocument();
  expect(screen.getByText("VS Code · 4 changes, 1 not priced")).toBeInTheDocument();
  expectRows("AI Credits", [
    "Cache lost after an idle gapclaude-sonnet-5.538 of 41 sessions; 3 not analysed: no request traceup to 46.0 AI Credits per week", // codespell:ignore analysed
    "Tools loaded but never usedgithubinferredestimate31 of 41 sessions; 10 not analysed: no tool inventory6.2–38.4 AI Credits per week", // codespell:ignore analysed
    "Repeated failed tool callsrg40 of 41 sessions; 1 not analysed: no tool-call auditup to 9.8 AI Credits per week", // codespell:ignore analysed
    "Repeated failed tool callsgit40 of 41 sessions; 1 not analysed: no tool-call auditNot pricedno price for gpt-5.1-codex on 2026-10-22", // codespell:ignore analysed
  ]);
}

export function expectUsDollarsRow(): void {
  expect(screen.getByRole("heading", { name: "US dollars" })).toBeInTheDocument();
  expectRows("US dollars", ["Cache lost after an idle gapclaude-opus-5.59 of 14 sessions; 5 not analysed: no request traceup to $3.20 per week"]); // codespell:ignore analysed
}

export function expectSimulatedSection(): void {
  expect(screen.getByRole("heading", { name: "Simulated" })).toBeInTheDocument();
  expect(screen.getByText("Replays on another model. Not ranked.")).toBeInTheDocument();
  expectRows("Simulated savings", ["A cheaper modelclaude-haiku-5.5Simulated5 of 5 sessions3.1–3.6 AI Credits per week"]);
}

export function expectNotAnalysedSection(): void {
  expect(screen.getByRole("heading", { name: "Not analysed" })).toBeInTheDocument(); // codespell:ignore analysed
  expect(screen.getByText("No row below was checked, so no saving is claimed for it.")).toBeInTheDocument();
  expect(within(screen.getByRole("list", { name: "Not analysed" })).getByRole("listitem")).toHaveTextContent("Tools loaded but never usedclaude-codethe logs hold no tool inventory14 sessions"); // codespell:ignore analysed
}

export async function expectChangeDetail(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole("button", { name: /^Cache lost after an idle gapclaude-sonnet-5\.5/ }));

  const detail = screen.getByRole("region", { name: "Savings detail" });
  expect(within(detail).getByText("No lower bound is claimed. Over the 30 days: up to 197.8 AI Credits.")).toBeInTheDocument();
  expect(within(detail).getByText("An upper bound: the most it could be. No lower end is claimed.")).toBeInTheDocument();
  expect(within(detail).getByRole("region", { name: "Evidence" })).toHaveTextContent("Sessions31Requests877Tokens5,400Found7 breaksCoverage38 of 41 sessions; 3 not analysed: no request trace"); // codespell:ignore analysed
  expect(within(detail).getByRole("region", { name: "What to change" })).toHaveTextContent("Suggestion only. This app does not change settings or files.");
  expect(within(detail).getByRole("button", { name: "Open in Analyze: session-1" })).toBeInTheDocument();
}

export function expectUnknownAmountsNote(): void {
  expect(screen.getByText("No price in the price book for the models in these sessions, so no amount is claimed. The counts are real; the amounts are not zero, they are unknown.")).toBeInTheDocument();
}

export async function expectWiderWindowOffer(): Promise<void> {
  expect(await screen.findByText("Nothing to report in the last 30 days")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Use 90 days" })).toBeInTheDocument();
}
