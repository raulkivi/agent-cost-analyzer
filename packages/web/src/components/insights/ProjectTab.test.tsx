// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BETWEEN_TURNS_MODEL_ID, type InsightFinding, type InsightTurnRow } from "@agent-cost-analyzer/domain";
import { COST_FIXTURE_NOW, sampleCostVariance, sampleProjectCost, withUserPrices } from "../../test-support/cost-fixture.js";
import { ProjectTab } from "./ProjectTab.js";

// Phase 15 step 15.10 (plan §8.3, §8.4, §11.4; board 3): the Dashboard's
// Project tab: cost by vendor, a vendor's models and tokens by type, the
// price-versus-usage waterfall between two months, and the billed-versus-
// priced reconciliation with observed price changes as findings.

const PLACEHOLDERS = { project: "(no-project)", repository: "(unattributed)" };

const finding: InsightFinding = {
  key: "price-change:github-copilot:gpt-5.5:2026-10-05",
  sessionKey: "vscode:s1",
  kind: "price-change",
  category: "observed-price-change",
  severity: "medium",
  ruleId: "pricing.observed-change",
  title: "Observed: gpt-5.5 billed 12% above the price book since 2026-10-05",
  at: "2026-10-05",
  why: "Inferred, not documented: GitHub billed 12% more than the price book gives.",
  evidence: "2026-W41: 20 turns, billed 224 vs priced 200 AI Credits (×1.12)",
};

const copilotTurn = (date: string, billed: number, priced: number): InsightTurnRow => ({
  key: `vscode:s1:${date}`,
  sessionKey: "vscode:s1",
  turnIndex: 0,
  model: "gpt-5.5",
  uncachedInput: 1,
  cacheWrite: 0,
  cacheRead: 0,
  reasoning: null,
  output: 1,
  aiCredits: billed,
  estimated: false,
  toolCallCount: 0,
  repositoryKey: "github.com/acme/portal-web",
  projectId: "portal",
  vendorId: "openai",
  channel: "github-copilot",
  date,
  cost: {
    billed: { known: true, amount: billed, currency: "AI_CREDITS", basis: "billed" },
    reported: { known: false, reason: "n/a" },
    priced: { known: true, amount: priced, currency: "AI_CREDITS", basis: "priced", priceVersionIds: ["v"] },
  },
});

function renderTab(props: Partial<Parameters<typeof ProjectTab>[0]> = {}) {
  const loadProjectCost = props.loadProjectCost ?? vi.fn().mockResolvedValue(sampleProjectCost());
  const loadVariance = props.loadVariance ?? vi.fn().mockResolvedValue(sampleCostVariance());
  render(
    <ProjectTab
      selections={{ project: ["portal"] }}
      fieldLabel={(field) => field[0]!.toUpperCase() + field.slice(1)}
      placeholders={PLACEHOLDERS}
      basis="preferred"
      now={COST_FIXTURE_NOW}
      findings={[finding]}
      turns={[copilotTurn("2026-09-10", 110, 100), copilotTurn("2026-10-10", 224, 200)]}
      loadProjectCost={loadProjectCost}
      loadVariance={loadVariance}
      {...props}
    />,
  );
  return { loadProjectCost, loadVariance };
}

describe("ProjectTab (plan §11.4, board 3)", () => {
  it("asks for one project to look inside", () => {
    const { loadProjectCost } = renderTab({ selections: {} });
    expect(screen.getByText("Select one project in the Project list box to see inside it.")).toBeInTheDocument();
    expect(loadProjectCost).not.toHaveBeenCalled();
  });

  it("loads the project's cost for the range in USD, and the variance between the range's first and last month", async () => {
    const { loadProjectCost, loadVariance } = renderTab({ selections: { project: ["portal"], provider: ["vscode"] } });
    await screen.findByRole("group", { name: /Cost by vendor/ });
    expect(loadProjectCost).toHaveBeenCalledWith(
      { projectId: "portal", since: "2026-08-09", until: "2026-11-06", basis: "preferred", pricing: "as-of-use", currency: "usd", provider: "vscode" },
      expect.any(AbortSignal),
    );
    expect(loadVariance).toHaveBeenCalledWith({ groupBy: "project", id: "portal", periodA: "2026-08", periodB: "2026-11", currency: "usd", provider: "vscode" }, expect.any(AbortSignal));
  });

  it("shows cost by vendor, and the first vendor's models and tokens by type; clicking a vendor shows its models", async () => {
    renderTab();
    const vendors = await screen.findByRole("group", { name: /Cost by vendor/ });
    expect(within(vendors).getByRole("button", { name: /Anthropic/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("group", { name: "Anthropic models" })).toHaveTextContent("claude-sonnet-5.5");
    expect(screen.getByRole("group", { name: "Anthropic tokens by type" })).toHaveTextContent("Cache read");
    await userEvent.click(within(vendors).getByRole("button", { name: /OpenAI/ }));
    expect(screen.getByRole("group", { name: "OpenAI models" })).toHaveTextContent("gpt-5.5");
  });

  // Charts-core §7 (W21, W22): a vendor or model with no known cost is a gap that says so, not a 0 bar.
  it("draws a vendor and a model with no known cost as unknown, not as 0", async () => {
    const cost = sampleProjectCost();
    const none = { ...cost.byVendor[0]!.cost, usd: null, knownTurns: 0 };
    const vendors = cost.byVendor.map((vendor, index) => (index === 0 ? { ...vendor, cost: none, models: vendor.models.map((model) => ({ ...model, cost: { ...model.cost, usd: null, knownTurns: 0 } })) } : vendor));
    renderTab({ loadProjectCost: vi.fn().mockResolvedValue({ ...cost, byVendor: vendors }) });
    const chart = await screen.findByRole("group", { name: /^Cost by vendor/ });
    expect(within(chart).getByRole("button", { name: /Anthropic unknown/ })).toBeInTheDocument();
    expect(chart.querySelector("[data-unknown]")).toHaveTextContent("unknown");
    expect(screen.getByRole("group", { name: /^Anthropic models/ }).querySelector("[data-unknown]")).toHaveTextContent("unknown");
  });

  it("draws the waterfall from period A to period B, with effects that add up, and says what it can't explain", async () => {
    renderTab();
    const chart = await screen.findByRole("img", { name: /Why cost changed: Aug 2026 to Nov 2026/ });
    expect(chart).toHaveAccessibleName(/usage \+4,130\.00, price −1,860\.00, mix \+610\.00/);
    expect(screen.getByText(/2 turns in Nov 2026 have no priced figure and are not explained/)).toBeInTheDocument();
    expect(screen.getByText(/Priced basis, as of use: usage is/)).toBeInTheDocument();
  });

  // 1.0 V2 (threat-model 5.10)
  describe("your own price versions", () => {
    const NAME = "Priced with your own price version: mine-1";

    it("labels the project total and the chosen vendor's total when a user version priced them, and the other vendor not", async () => {
      const cost = sampleProjectCost();
      cost.total = withUserPrices(cost.total, ["mine-1"]);
      cost.byVendor[1] = { ...cost.byVendor[1]!, cost: withUserPrices(cost.byVendor[1]!.cost, ["mine-1"]) };
      renderTab({ loadProjectCost: vi.fn().mockResolvedValue(cost) });
      const byVendor = await screen.findByRole("region", { name: "Cost by vendor" });
      expect(within(byVendor).getByRole("note", { name: NAME })).toBeInTheDocument();
      const models = screen.getByRole("region", { name: /Models, and the tokens/ });
      expect(within(models).queryByRole("note")).not.toBeInTheDocument();
      await userEvent.click(within(screen.getByRole("group", { name: /Cost by vendor/ })).getByRole("button", { name: /OpenAI/ }));
      expect(within(screen.getByRole("region", { name: /Models, and the tokens/ })).getByRole("note", { name: NAME })).toBeInTheDocument();
    });

    it("labels the why-cost-changed explanation, which is over priced figures", async () => {
      renderTab({ loadVariance: vi.fn().mockResolvedValue({ ...sampleCostVariance(), userPriceVersionIds: ["mine-1"] }) });
      const section = (await screen.findByRole("img", { name: /Why cost changed/ })).closest("section")!;
      expect(within(section).getByRole("note", { name: NAME })).toBeInTheDocument();
    });

    it("labels the reconciliation when its priced side used a user version", async () => {
      const turn = copilotTurn("2026-10-10", 224, 200);
      turn.cost = { ...turn.cost!, priced: { known: true, amount: 200, currency: "AI_CREDITS", basis: "priced", priceVersionIds: ["mine-1"], userPriceVersionIds: ["mine-1"] } };
      renderTab({ turns: [turn] });
      const section = await screen.findByRole("region", { name: "Reconciliation" });
      expect(within(section).getByRole("note", { name: NAME })).toBeInTheDocument();
    });

    it("shows no label for bundled-only prices", async () => {
      renderTab();
      await screen.findByRole("region", { name: "Reconciliation" });
      await screen.findByRole("img", { name: /Why cost changed/ });
      expect(screen.queryByRole("note", { name: /your own price/ })).not.toBeInTheDocument();
    });
  });

  it("reloads the variance when another month is picked", async () => {
    const { loadVariance } = renderTab();
    await screen.findByRole("img", { name: /Why cost changed/ });
    await userEvent.selectOptions(screen.getByLabelText("From"), "2026-09");
    expect(loadVariance).toHaveBeenLastCalledWith(expect.objectContaining({ periodA: "2026-09", periodB: "2026-11" }), expect.any(AbortSignal));
  });

  it("lists observed price changes as inferred findings with their severity as text, and billed minus priced per model and month", async () => {
    renderTab();
    const section = await screen.findByRole("region", { name: "Reconciliation" });
    expect(within(section).getByText("Medium")).toBeInTheDocument();
    expect(within(section).getByText(finding.title)).toBeInTheDocument();
    const table = within(section).getByRole("table", { name: /Billed minus priced/ });
    expect(within(table).getAllByRole("row").map((row) => row.textContent)).toEqual(["ModelSep 2026Oct 2026", "gpt-5.5+10.00+24.00"]);
  });

  // Step 10.19 (classic subagents plan §4.5): billed minus priced per cost line's model.
  it("reconciles a turn's subagent runs under their own model", async () => {
    const own = copilotTurn("2026-10-10", 110, 100);
    const run = copilotTurn("2026-10-10", 24, 20);
    const line = (turn: InsightTurnRow, model: string, subagent: boolean) => ({
      model,
      uncachedInput: turn.uncachedInput,
      cacheWrite: turn.cacheWrite,
      cacheRead: turn.cacheRead,
      reasoning: turn.reasoning,
      output: turn.output,
      aiCredits: turn.aiCredits,
      cost: turn.cost!,
      subagent,
    });
    const withRun: InsightTurnRow = {
      ...copilotTurn("2026-10-10", 134, 120),
      lines: [line(own, "gpt-5.5", false), line(run, "claude-haiku-5", true)],
    };
    renderTab({ turns: [withRun] });
    const section = await screen.findByRole("region", { name: "Reconciliation" });
    const table = within(section).getByRole("table", { name: /Billed minus priced/ });
    expect(within(table).getAllByRole("row").map((row) => row.textContent)).toEqual(["ModelOct 2026", "claude-haiku-5+4.00", "gpt-5.5+10.00"]);
  });

  // Spend between turns (owner's decisions, 2026-12-16) has no priced figure and is no turn.
  it("leaves a session's spend between turns out of the reconciliation", async () => {
    const between: InsightTurnRow = {
      ...copilotTurn("2026-10-10", 50, 0),
      key: "vscode:s1:between",
      model: BETWEEN_TURNS_MODEL_ID,
      betweenTurns: true,
      cost: { billed: { known: true, amount: 50, currency: "AI_CREDITS", basis: "billed" }, reported: { known: false, reason: "n/a" }, priced: { known: false, reason: "no tokens" } },
    };
    renderTab({ turns: [copilotTurn("2026-10-10", 224, 200), between] });
    const section = await screen.findByRole("region", { name: "Reconciliation" });
    const table = within(section).getByRole("table", { name: /Billed minus priced/ });
    expect(within(table).getAllByRole("row").map((row) => row.textContent)).toEqual(["ModelOct 2026", "gpt-5.5+24.00"]);
  });

  it("says when there is nothing to reconcile", async () => {
    renderTab({ findings: [], turns: [] });
    const section = await screen.findByRole("region", { name: "Reconciliation" });
    expect(section).toHaveTextContent("No Copilot turns with both a billed and a priced figure in this project and range.");
  });
});
