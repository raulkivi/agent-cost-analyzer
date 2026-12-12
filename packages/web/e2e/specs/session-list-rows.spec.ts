// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../support/app-fixture.js";

// Ledger v2 step 10, session list: the spec's look is a restyle, so Dense rows
// keep their measured height (density.spec.ts budgets them at 56px) and
// Comfortable takes the roomier row. The heights are those of the Dense list
// before the restyle (see migration.md step 10, "Done, session list").
test.use({ viewport: { width: 1440, height: 900 } });

const DENSE_ROW_HEIGHT_MAX = 56;

async function rowHeights(list: Locator): Promise<number[]> {
  return list.locator("li").evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
}

async function openSessions(page: Page, baseURL: string): Promise<Locator> {
  await page.goto(baseURL);
  await page.getByText("Analyze", { exact: true }).click();
  const list = page.getByRole("list", { name: "Sessions" });
  await expect(list.getByRole("button").first()).toBeVisible();
  return list;
}

test("Dense rows of the session list and the scenario list stay compact", async ({ page, app }) => {
  const sessions = await openSessions(page, app.baseURL);
  for (const height of await rowHeights(sessions)) expect(height).toBeLessThanOrEqual(DENSE_ROW_HEIGHT_MAX);
  await page.goto(`${app.baseURL}/#/learn`);
  const scenarios = page.getByRole("list", { name: "Scenarios" });
  await expect(scenarios.getByRole("button").first()).toBeVisible();
  for (const height of await rowHeights(scenarios)) expect(height).toBeLessThanOrEqual(DENSE_ROW_HEIGHT_MAX);
});

test("Comfortable rows are taller than Dense rows and keep the checkbox inside the row", async ({ page, app }) => {
  const dense = await rowHeights(await openSessions(page, app.baseURL));
  await page.evaluate(() => document.documentElement.setAttribute("data-density", "comfortable"));
  const list = page.getByRole("list", { name: "Sessions" });
  const comfortable = await rowHeights(list);
  expect(comfortable.length).toBe(dense.length);
  comfortable.forEach((height, index) => expect(height).toBeGreaterThan(dense[index]!));
  const row = (await list.locator("li").first().boundingBox())!;
  const box = (await list.locator("li").first().getByRole("checkbox").boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(row.y);
  expect(box.y + box.height).toBeLessThanOrEqual(row.y + row.height);
  expect(box.x + box.width).toBeLessThanOrEqual(row.x + row.width);
});

test("the current row has an inset rule, a hovered row does not", async ({ page, app }) => {
  const list = await openSessions(page, app.baseURL);
  const first = list.locator("li").first();
  await first.getByRole("button").first().click();
  await expect(first).toHaveCSS("box-shadow", /inset/);
  const second = list.locator("li").nth(1);
  await second.hover();
  await expect(second).not.toHaveCSS("box-shadow", /inset/);
  await expect(first.getByRole("button").first()).toHaveAttribute("aria-current", "true");
});
