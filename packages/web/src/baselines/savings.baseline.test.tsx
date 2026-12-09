// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the savings report, reached from the
// Dashboard's Savings tab. Must stay green through phases 2 and 3 (routes,
// feature split), so it asserts visible content only and reaches the view by user actions.
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SavingsReport, Session } from "@agent-cost-analyzer/domain";
import { sampleInsightsDataset } from "../test-support/insights-fixture.js";
import { makeSavingsReport, SAVINGS_FIXTURE_NOW, UNPRICED, UNPRICED_ROW } from "../test-support/savings-fixture.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";
import { dashboardProfile } from "./dashboard-profile.js";

const sessionSummary: Session = { id: "s1", mode: "analyze", title: "Fix tests", model: "claude", usageDataAvailable: true, turns: [], turnCount: 2, costAiCredits: { known: false, reason: "not extracted" } };

async function openSavings(report: SavingsReport = makeSavingsReport()) {
  const app = renderBaselineApp({ profile: dashboardProfile, routes: standaloneBaselineRoutes({ "/api/sessions": [sessionSummary], "/api/insights": sampleInsightsDataset(), "/api/savings": report }) });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await app.user.click(await screen.findByLabelText("Dashboard"));
  await screen.findByRole("heading", { name: "Insights across all providers" });
  await app.user.click(within(screen.getByRole("radiogroup", { name: "Dashboard view" })).getByLabelText("Savings"));
  await screen.findByText("Savings report ready");
  return app;
}

// A row is one button; its accessible name is what a screen reader says (the rank is decoration).
function expectRows(list: string, names: string[]) {
  const buttons = within(screen.getByRole("list", { name: list })).getAllByRole("button");
  expect(buttons).toHaveLength(names.length);
  names.forEach((name, index) => expect(buttons[index]).toHaveAccessibleName(name));
}

describe("baseline: savings report", () => {
  // The window ("last 30 days") is computed from the clock; pin Date so the
  // request does not depend on today. Only Date is faked, user events keep their timers.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SAVINGS_FIXTURE_NOW);
  });
  afterEach(() => {
    resetBaselineApp();
    vi.useRealTimers();
  });

  it("shows the filters with their defaults and the window the report covers", async () => {
    await openSavings();

    expect(screen.getByRole("combobox", { name: "Window" })).toHaveValue("30");
    expect(screen.getByRole("combobox", { name: "Provider" })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Prices" })).toHaveValue("as-of-use");
    expect(screen.getByRole("checkbox", { name: "Include simulated" })).not.toBeChecked();
    expect(screen.getByText("Oct 15 – Nov 13, 30 days. Amounts are per week (30 days ÷ 4.3). Changes are ranked by the high end; the low end sits beside it. Opportunities overlap, so they are not added up.")).toBeInTheDocument();
  });

  it("ranks the AI Credits changes with ranges, and marks the inferred and unpriced ones", async () => {
    await openSavings();

    expect(screen.getByRole("heading", { name: "AI Credits" })).toBeInTheDocument();
    expect(screen.getByText("VS Code · 4 changes, 1 not priced")).toBeInTheDocument();
    expectRows("AI Credits", [
      "Cache lost after an idle gapclaude-sonnet-5.538 of 41 sessions; 3 not analysed: no request traceup to 46.0 AI Credits per week", // codespell:ignore analysed
      "Tools loaded but never usedgithubinferredestimate31 of 41 sessions; 10 not analysed: no tool inventory6.2–38.4 AI Credits per week", // codespell:ignore analysed
      "Repeated failed tool callsrg40 of 41 sessions; 1 not analysed: no tool-call auditup to 9.8 AI Credits per week", // codespell:ignore analysed
      "Repeated failed tool callsgit40 of 41 sessions; 1 not analysed: no tool-call auditNot pricedno price for gpt-5.1-codex on 2026-10-22", // codespell:ignore analysed
    ]);
  });

  it("lists a Claude Code change in US dollars, apart from the AI Credits ones", async () => {
    await openSavings();

    expect(screen.getByRole("heading", { name: "US dollars" })).toBeInTheDocument();
    expectRows("US dollars", ["Cache lost after an idle gapclaude-opus-5.59 of 14 sessions; 5 not analysed: no request traceup to $3.20 per week"]); // codespell:ignore analysed
  });

  it("keeps simulated savings in their own unranked section, marked Simulated", async () => {
    await openSavings();

    expect(screen.getByRole("heading", { name: "Simulated" })).toBeInTheDocument();
    expect(screen.getByText("Replays on another model. Not ranked.")).toBeInTheDocument();
    expectRows("Simulated savings", ["A cheaper modelclaude-haiku-5.5Simulated5 of 5 sessions3.1–3.6 AI Credits per week"]);
  });

  it("lists what was not analysed and claims no saving for it", async () => { // codespell:ignore analysed
    await openSavings();

    expect(screen.getByRole("heading", { name: "Not analysed" })).toBeInTheDocument(); // codespell:ignore analysed
    expect(screen.getByText("No row below was checked, so no saving is claimed for it.")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Not analysed" })).getByRole("listitem")).toHaveTextContent("Tools loaded but never usedclaude-codethe logs hold no tool inventory14 sessions"); // codespell:ignore analysed
  });

  it("opens a change's detail: the bound it claims, its evidence, what to change and the sessions behind it", async () => {
    const { user } = await openSavings();

    await user.click(screen.getByRole("button", { name: /^Cache lost after an idle gapclaude-sonnet-5\.5/ }));

    const detail = screen.getByRole("region", { name: "Savings detail" });
    expect(within(detail).getByText("No lower bound is claimed. Over the 30 days: up to 197.8 AI Credits.")).toBeInTheDocument();
    expect(within(detail).getByText("An upper bound: the most it could be. No lower end is claimed.")).toBeInTheDocument();
    expect(within(detail).getByRole("region", { name: "Evidence" })).toHaveTextContent("Sessions31Requests877Tokens5,400Found7 breaksCoverage38 of 41 sessions; 3 not analysed: no request trace"); // codespell:ignore analysed
    expect(within(detail).getByRole("region", { name: "What to change" })).toHaveTextContent("Suggestion only. This app does not change settings or files.");
    expect(within(detail).getByRole("button", { name: "Open in Analyze: session-1" })).toBeInTheDocument();
  });

  it("says in a note that all amounts are unknown, not zero, when no model has a price", async () => {
    await openSavings(makeSavingsReport({ opportunities: [{ ...UNPRICED_ROW, perWeek: UNPRICED, perWindow: UNPRICED }], simulated: [], notAnalysed: [] }));

    expect(screen.getByText("No price in the price book for the models in these sessions, so no amount is claimed. The counts are real; the amounts are not zero, they are unknown.")).toBeInTheDocument();
  });

  it("offers a wider window when nothing is found at all", async () => {
    const app = renderBaselineApp({ profile: dashboardProfile, routes: standaloneBaselineRoutes({ "/api/sessions": [sessionSummary], "/api/insights": sampleInsightsDataset(), "/api/savings": makeSavingsReport({ opportunities: [], simulated: [], notAnalysed: [] }) }) });
    await app.user.click(await screen.findByLabelText("Analyze"));
    await app.user.click(await screen.findByLabelText("Dashboard"));
    await app.user.click(within(await screen.findByRole("radiogroup", { name: "Dashboard view" })).getByLabelText("Savings"));

    expect(await screen.findByText("Nothing to report in the last 30 days")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use 90 days" })).toBeInTheDocument();
  });
});
