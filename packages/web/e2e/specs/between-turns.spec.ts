// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdirSync } from "node:fs";
import path from "node:path";
import type { Page, TestInfo } from "@playwright/test";
import { axeViolations } from "../support/axe.js";
import { expect, test } from "../support/app-fixture.js";
import { BETWEEN_TURNS_SESSION_TITLE } from "../support/fixture-home.mts";

// An Agent Host session whose background subagent runs kept working between
// turns (support/fixture-home.mts, `betweenTurnsSession`): turns of 1.00 and
// 2.00 AI Credits and a running total of 5.00. Passes when the session view
// names the 2.00 AI Credits between turns with the data's reason, the turns
// table ends in a footer that makes its AI Credits column add up to the total
// the API bills, and the footer is not a turn: not counted, not selectable.

test.use({ betweenTurnsSession: true });

const PROVIDER = "vscode";
const AXE = { exclude: ['ul[aria-label="Sessions"]'] };

async function openSession(page: Page, baseURL: string): Promise<void> {
  await page.goto(baseURL);
  await page.getByText("Analyze", { exact: true }).click();
  const switched = page.waitForResponse((response) => response.url().endsWith("/api/log-providers/active") && response.ok());
  await page.getByRole("combobox", { name: "Log provider" }).selectOption(PROVIDER);
  await switched;
  await page.getByRole("button", { name: new RegExp(`^${BETWEEN_TURNS_SESSION_TITLE}`) }).click();
  await expect(page.getByRole("heading", { name: BETWEEN_TURNS_SESSION_TITLE })).toBeVisible();
}

// The owner's screenshot review: set BETWEEN_TURNS_SHOTS_DIR to save the session view.
async function screenshot(page: Page, info: TestInfo): Promise<void> {
  const dir = process.env.BETWEEN_TURNS_SHOTS_DIR;
  if (dir === undefined) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `web-session-between-turns-${info.project.name}.png`) });
}

test("the session view explains the spend between turns, and the footer adds the turns up to the total", async ({ page, app }, info) => {
  await openSession(page, app.baseURL);

  const sessions = (await (await page.request.get(`${app.baseURL}/api/sessions?provider=${PROVIDER}`)).json()) as {
    title: string;
    costAiCredits: { known: boolean; value: number };
    betweenTurnsSpend?: { aiCredits: number; sessionTotalAiCredits: number; reason: string };
  }[];
  const listed = sessions.find((session) => session.title === BETWEEN_TURNS_SESSION_TITLE)!;
  const billed = listed.costAiCredits.value;
  const spend = listed.betweenTurnsSpend!;
  expect(billed).toBeCloseTo(5, 9);
  expect(spend.aiCredits).toBeCloseTo(2, 9);

  // The note: the amount and the data's own reason.
  await expect(page.getByRole("note")).toHaveText(`2.00 AI Credits between turns. ${spend.reason}`);

  // Two turn rows; the footer is a third row of the table, outside the body.
  const turnRows = page.locator("table.turns-table tbody tr");
  await expect(turnRows).toHaveCount(2);
  const footer = page.locator("table.turns-table tfoot tr");
  await expect(footer).toHaveCount(1);
  await expect(footer.getByRole("rowheader")).toHaveText("Between turns");
  await expect(footer).not.toHaveAttribute("aria-selected", /.*/);
  await expect(footer).not.toHaveAttribute("tabindex", /.*/);

  // The AI Credits column adds up: the turns' figures plus the footer's equal
  // the session total the API bills and the footer's Cumulative cell shows.
  const headers = await page.locator("table.turns-table thead th").allTextContents();
  const creditsAt = headers.indexOf("AI Credits");
  const cumulativeAt = headers.indexOf("Cumulative");
  expect(creditsAt).toBeGreaterThan(-1);
  const turnCredits = await turnRows.evaluateAll((rows, at) => rows.map((row) => Number(row.children[at]?.textContent)), creditsAt);
  expect(turnCredits).toEqual([1, 2]);
  const footerCredits = Number(await footer.locator("td").nth(creditsAt - 1).textContent());
  expect(footerCredits).toBeCloseTo(spend.aiCredits, 9);
  expect(turnCredits.reduce((sum, value) => sum + value, 0) + footerCredits).toBeCloseTo(billed, 9);
  await expect(footer.locator("td").nth(cumulativeAt - 1)).toHaveText(billed.toFixed(2));

  // Selecting a turn leaves the footer out of the arrow-key order.
  await turnRows.nth(1).click();
  await turnRows.nth(1).press("ArrowDown");
  await expect(turnRows.nth(1)).toHaveAttribute("aria-selected", "true");

  expect(await axeViolations(page, AXE)).toEqual([]);
  await screenshot(page, info);
});

test("the session list counts the turns, not the footer", async ({ page, app }) => {
  await openSession(page, app.baseURL);
  await expect(page.getByRole("button", { name: new RegExp(`^${BETWEEN_TURNS_SESSION_TITLE}`) })).toContainText("2 turns");
});
