// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 3: the savings baseline run against the feature folder
// alone, over an in-memory transport and route (no App, no fetch). The
// expectations are the phase 0 baseline's own.
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SavingsReport } from "@agent-cost-analyzer/domain";
import { sampleInsightsDataset } from "../../test-support/insights-fixture.js";
import { makeSavingsReport, SAVINGS_FIXTURE_NOW } from "../../test-support/savings-fixture.js";
import {
  emptyReport,
  expectAiCreditsRanking,
  expectChangeDetail,
  expectFiltersAndWindow,
  expectNotAnalysedSection,
  expectSimulatedSection,
  expectUnknownAmountsNote,
  expectUsDollarsRow,
  expectWiderWindowOffer,
  unpricedReport,
} from "../../test-support/savings-expectations.js";
import { renderFeature } from "../../test-support/feature-harness.js";
import { SavingsFeature } from "./index.js";

const PROVIDERS = [
  { id: "vscode", label: "VS Code" },
  { id: "pi-agent", label: "pi" },
];

// What the shell composes for the standalone app's Savings tab.
async function mountSavings(report: SavingsReport = makeSavingsReport(), hash = "#/analyze/dashboard/savings") {
  const feature = renderFeature(
    () => <SavingsFeature providers={PROVIDERS} copilotOnly={false} openSessionLabel="Open in Analyze" onOpenSession={() => undefined} />,
    { hash, answers: { getSavingsReport: report, getInsights: sampleInsightsDataset() } },
  );
  return feature;
}

describe("feature baseline: savings, alone over an in-memory transport and route", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SAVINGS_FIXTURE_NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows the filters with their defaults and the window the report covers", async () => {
    const { transport } = await mountSavings();
    await screen.findByText("Savings report ready");

    expectFiltersAndWindow();
    expect(transport.calls).toEqual([{ method: "getSavingsReport", params: { since: "2026-10-14", pricing: "as-of-use", includeSimulated: false } }]);
  });

  it("ranks the AI Credits changes with ranges, and marks the inferred and unpriced ones", async () => {
    await mountSavings();
    await screen.findByText("Savings report ready");

    expectAiCreditsRanking();
  });

  it("lists a Claude Code change in US dollars, apart from the AI Credits ones", async () => {
    await mountSavings();
    await screen.findByText("Savings report ready");

    expectUsDollarsRow();
  });

  it("keeps simulated savings in their own unranked section, marked Simulated", async () => {
    await mountSavings();
    await screen.findByText("Savings report ready");

    expectSimulatedSection();
  });

  it("lists what was not analysed and claims no saving for it", async () => { // codespell:ignore analysed
    await mountSavings();
    await screen.findByText("Savings report ready");

    expectNotAnalysedSection();
  });

  it("opens a change's detail: the bound it claims, its evidence, what to change and the sessions behind it", async () => {
    const { user } = await mountSavings();
    await screen.findByText("Savings report ready");

    await expectChangeDetail(user);
  });

  it("says in a note that all amounts are unknown, not zero, when no model has a price", async () => {
    await mountSavings(unpricedReport());
    await screen.findByText("Savings report ready");

    expectUnknownAmountsNote();
  });

  it("offers a wider window when nothing is found at all", async () => {
    await mountSavings(emptyReport());

    await expectWiderWindowOffer();
  });

  it("gets the session titles of a detail through the client's getInsights, not fetch", async () => {
    const { user, transport } = await mountSavings();
    await screen.findByText("Savings report ready");

    await user.click(screen.getByRole("button", { name: /^Cache lost after an idle gapclaude-sonnet-5\.5/ }));

    await vi.waitFor(() => expect(transport.calls.map((call) => call.method)).toContain("getInsights"));
  });
});
