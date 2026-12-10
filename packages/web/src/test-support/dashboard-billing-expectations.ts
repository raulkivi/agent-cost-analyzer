// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The dashboard Billing tab's baseline fixtures and expectations (statement
// and estimate), shared by the whole App
// (baselines/dashboard-billing.baseline.test.tsx, phase 0) and the feature
// folder alone (features/dashboard/dashboard.baseline.test.tsx, phase 3).
// No mounting here.
import { screen, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import { diffStatements, type InsightsDataset, type StatementAnswer } from "@agent-cost-analyzer/domain";
import { tableHeaders, tableRows } from "../baselines/baseline-app.js";
import { sampleInsightsDataset } from "./insights-fixture.js";
import { sampleStatement } from "./statement-sample.js";

type User = ReturnType<typeof userEvent.setup>;

export const draft: StatementAnswer = { statement: sampleStatement(), canIssue: { ok: true }, issuedPeriods: [] };
export const billingDataset = (): InsightsDataset => ({ ...sampleInsightsDataset(), projects: [{ id: "portal", name: "Customer portal" }, { id: "billing", name: "Billing service" }] });
export const noProjectsDataset = (): InsightsDataset => ({ ...sampleInsightsDataset(), projects: [] });

export function issuedAnswer(): StatementAnswer {
  const issued = sampleStatement({ status: "issued", issuedAt: "2026-11-02T09:00:00.000Z" });
  const rerun = sampleStatement({ totals: [{ currency: "AI_CREDITS", lines: 150, markup: 12, fixed: 0, total: 162 }, issued.totals[1]!], lines: [{ ...issued.lines[0]!, amount: 150 }] });
  return { statement: issued, rerun, diff: diffStatements(issued, rerun), canIssue: { ok: false, reason: "Already issued on 2026-11-02T09:00:00.000Z; a frozen statement is never changed." }, issuedPeriods: ["2026-10"] };
}

export const openPeriodAnswer = (): StatementAnswer => ({ ...draft, canIssue: { ok: false, reason: "November 2026 hasn't ended yet in Europe/Tallinn; it can be issued from 2026-12-01." } });

export async function expectDraftOnDefaults(): Promise<void> {
  expect(await screen.findByRole("heading", { name: "Customer portal · 2026-10-01 to 2026-10-31 (Europe/Tallinn)" })).toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "Project" })).toHaveValue("portal");
  expect(screen.getByRole("combobox", { name: "Period" })).toHaveValue("2026-10");
  expect(screen.getByText("Client: ACME · Billing code: AC-7 · Draft")).toBeInTheDocument();
  for (const name of ["Export…", "Issue statement", "Edit projects"]) {
    expect(screen.getByRole("button", { name })).toBeInTheDocument();
  }
}

export async function expectStatementLines(): Promise<void> {
  const lines = await screen.findByRole("table", { name: "Statement lines by channel, model and price version" });
  expect(tableHeaders(lines)).toEqual(["Channel", "Model", "Price version", "Basis", "Turns", "Tokens", "Amount"]);
  expect(tableRows(lines)).toEqual([
    ["GitHub Copilot", "gpt-5.5", "—", "billed", "5", "4,400", "120.00 AI Credits"],
    ["1 turn, cost unknown: Cannot price: unknown model. Not counted as 0."],
  ]);
  expect(screen.getByText("Coverage: 5 of 6 turns have a known cost. 1 AI Credit = $0.01 (GitHub's documented rate); no other exchange rate is used.")).toBeInTheDocument();
}

export async function expectTotals(): Promise<void> {
  const totals = await screen.findByRole("table", { name: "Totals" });
  expect(tableHeaders(totals)).toEqual(["Currency", "Lines", "Markup (10%)", "Fixed", "Total"]);
  expect(within(totals).getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("rowheader").concat(within(row).getAllByRole("cell")).map((cell) => cell.textContent))).toEqual([
    ["AI Credits", "120.00", "12.00", "0.00", "132.00"],
    ["USD", "0.00", "0.00", "39.00", "39.00"],
  ]);
  expect(screen.getByText("Fixed lines: Seats 39.00 USD.")).toBeInTheDocument();
  expect(screen.getByText("In all: EUR 36.29 (1 USD = 0.9 EUR (the project's fixed rate); 1 AI Credit = $0.01.)")).toBeInTheDocument();
}

export async function expectIssueNeedsConfirmation(user: User): Promise<void> {
  await user.click(await screen.findByRole("button", { name: "Issue statement" }));

  const dialog = screen.getByRole("dialog", { name: "Issue the October 2026 statement?" });
  expect(dialog).toHaveTextContent(/never changes/);
  await user.keyboard("{Escape}");

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByText("Client: ACME · Billing code: AC-7 · Draft")).toBeInTheDocument();
}

export async function expectFrozenWithDiff(user: User): Promise<void> {
  expect(await screen.findByText("Client: ACME · Billing code: AC-7 · Issued 2026-11-02T09:00:00.000Z")).toBeInTheDocument();
  expect(screen.getByText(/Differs from issued/)).toBeInTheDocument();
  expect(screen.getByText("A re-run today gives other figures (late logs or a price-book change). The issued statement stays as it was.", { exact: false })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Issue statement" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "View diff" }));
  const diff = screen.getByRole("table", { name: "Differences from the issued statement" });
  expect(tableHeaders(diff)).toEqual(["What", "Issued", "Re-run", "Difference"]);
  expect(within(diff).getAllByRole("row")[1]).toHaveTextContent("Total, AI Credits132.00162.00+30.00");
}

export async function expectOpenPeriodReason(): Promise<void> {
  expect(await screen.findByText("November 2026 hasn't ended yet in Europe/Tallinn; it can be issued from 2026-12-01.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Issue statement" })).not.toBeInTheDocument();
  expect(screen.getByText("None yet for this project.")).toBeInTheDocument();
}

export async function expectEstimateRange(): Promise<void> {
  expect(await screen.findByRole("img", { name: "Estimate at today's prices: 20,800.00 to 27,400.00 AI Credits ($208.00 to $274.00), p50 to p90." })).toBeInTheDocument();
  expect(screen.getByLabelText("Planned active days")).toHaveValue(20);
  expect(screen.getByLabelText("12 weeks")).toBeChecked();
}

export async function expectCreateProjectOffer(): Promise<void> {
  expect(await screen.findByText("Group repositories into a project to bill and compare them.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Create project" })).toBeInTheDocument();
}
