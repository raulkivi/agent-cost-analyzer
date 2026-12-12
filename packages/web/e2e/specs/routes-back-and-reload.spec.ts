// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Page } from "@playwright/test";
import { chooseDashboardView, expect, test } from "../support/app-fixture.js";

// Ledger v2 task 2.2 (docs/plans/ledger-v2/route-grammar.md §7): every view
// has a URL. Walk Learn, Analyze, a session, one of its turns, the Dashboard
// and its Compare tab, then go back step by step with the browser's own Back
// and check the view at each step. Reload on a session URL keeps the session
// and turn; a pasted URL naming an unknown session opens the session list
// with the not-found notice; opening the app with no hash restores the last
// view. Over the fixture home's VS Code sessions (support/fixture-home.mts).

const hashOf = (page: Page) => new URL(page.url()).hash;
// Every RegExp metacharacter, the backslash included.
const startingWith = (text: string) => new RegExp(`^${text.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}`);
const turnRows = (page: Page) => page.locator("table.turns-table tbody tr");

async function expectHash(page: Page, hash: string): Promise<void> {
  await expect.poll(() => hashOf(page)).toBe(hash);
}

test("routes: Back steps through each view, reload keeps the session and turn, an unknown session falls back", async ({ page, app }) => {
  const sessions = (await (await page.request.get(`${app.baseURL}/api/sessions`)).json()) as { id: string; title: string; turnCount: number }[];
  const session = sessions.find((candidate) => candidate.turnCount >= 2);
  expect(session, "a fixture session with at least two turns").toBeDefined();
  const { id, title } = session!;
  const sessionHash = `#/analyze/session/${encodeURIComponent(id)}`;
  const sessionHeading = page.getByRole("heading", { name: title, exact: true });

  // Start: Learn, and the URL says so.
  await page.goto(app.baseURL);
  await expect(page.getByRole("heading", { name: "Scenarios", exact: true })).toBeVisible();
  await expectHash(page, "#/learn");

  // Forward through the views.
  await page.getByText("Analyze", { exact: true }).click();
  await expectHash(page, "#/analyze");
  await page.getByRole("button", { name: startingWith(title) }).first().click();
  await expect(sessionHeading).toBeVisible();
  await expectHash(page, sessionHash);
  await turnRows(page).nth(1).click();
  await expect(turnRows(page).nth(1)).toHaveAttribute("aria-selected", "true");
  await expectHash(page, `${sessionHash}/turn/1`);
  await page.getByRole("tab", { name: "Dashboard", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Insights across all providers" })).toBeVisible();
  await expectHash(page, "#/analyze/dashboard");
  await chooseDashboardView(page, "Compare");
  await expectHash(page, "#/analyze/dashboard/compare");
  await expect(page.getByRole("tablist", { name: "Dashboard views" }).getByRole("tab", { name: "Compare" })).toHaveAttribute("aria-selected", "true");

  // Back, one view at a time.
  await page.goBack();
  await expectHash(page, "#/analyze/dashboard");
  await expect(page.getByRole("tablist", { name: "Dashboard views" }).getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expectHash(page, `${sessionHash}/turn/1`);
  await expect(sessionHeading).toBeVisible();
  await expect(turnRows(page).nth(1)).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expectHash(page, "#/analyze");
  await expect(page.getByText("Select a session to view its turns.")).toBeVisible();
  await page.goBack();
  await expectHash(page, "#/learn");
  await expect(page.getByRole("heading", { name: "Scenarios", exact: true })).toBeVisible();

  // Forward again to the session, then reload there.
  await page.goForward();
  await page.goForward();
  await expectHash(page, `${sessionHash}/turn/1`);
  await page.reload();
  await expect(sessionHeading).toBeVisible();
  await expect(turnRows(page).nth(1)).toHaveAttribute("aria-selected", "true");
  await expectHash(page, `${sessionHash}/turn/1`);

  // A pasted URL with a session the log source does not have.
  await page.goto(`${app.baseURL}/#/analyze/session/no-such-session/turn/3`);
  await expect(page.getByText(/Session no-such-session was not found in this log source\./)).toBeVisible();
  await expectHash(page, "#/analyze");
  await expect(page.getByRole("button", { name: startingWith(title) }).first()).toBeVisible();

  // Opening the app with no hash restores the last view.
  await page.goto(`${app.baseURL}/#/analyze/session/${encodeURIComponent(id)}/turn/1`);
  await expect(sessionHeading).toBeVisible();
  await page.goto(app.baseURL);
  await expect(sessionHeading).toBeVisible();
  await expectHash(page, `${sessionHash}/turn/1`);
});
