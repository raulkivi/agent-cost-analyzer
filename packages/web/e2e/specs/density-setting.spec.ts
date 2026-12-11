// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Page } from "@playwright/test";
import { expect, openDashboard, test } from "../support/app-fixture.js";

// Ledger v2 phase 5, step 9: Comfortable density swaps the row and control
// sizes and the body type style; Dense (the default) keeps today's values.
test.use({ viewport: { width: 1440, height: 900 } });

// The Density group lives in the header's Display panel.
async function openDisplay(page: Page) {
  await page.getByRole("button", { name: "Display" }).click();
  return page.getByRole("radiogroup", { name: "Density" });
}

const SESSIONS_TABLE = "Most expensive sessions";

async function measure(page: Page) {
  return page.evaluate((tableName) => {
    const px = (value: string) => parseFloat(value);
    const rows = [...document.querySelectorAll(`table[aria-label="${tableName}"] tbody tr`)];
    const input = document.querySelector<HTMLElement>(".nav select.input")!;
    const button = document.querySelector<HTMLElement>(".nav .btn")!;
    const segmented = document.querySelector<HTMLElement>(".nav .seg")!;
    return {
      rowHeights: rows.map((row) => row.getBoundingClientRect().height),
      bodyFontSize: px(getComputedStyle(document.body).fontSize),
      inputHeight: input.getBoundingClientRect().height,
      segmentedHeight: segmented.getBoundingClientRect().height,
      buttonHeight: button?.getBoundingClientRect().height ?? null,
    };
  }, SESSIONS_TABLE);
}

test("Dense is the default and keeps today's sizes", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  await expect(page.locator("html")).toHaveAttribute("data-density", "dense");
  await openDisplay(page);
  await expect(page.getByRole("radio", { name: "Dense" })).toBeChecked();
  await page.keyboard.press("Escape");
  const dense = await measure(page);
  expect(dense.bodyFontSize).toBe(12); // the ledger's base size today
  expect(dense.inputHeight).toBe(28);
  expect(dense.rowHeights.length).toBeGreaterThan(0);
  for (const height of dense.rowHeights) expect(height).toBeLessThanOrEqual(30);
  // No attribute at all (a host that never sets it) computes the same.
  await page.evaluate(() => document.documentElement.removeAttribute("data-density"));
  expect(await measure(page)).toEqual(dense);
});

test("Comfortable computes rows to 36px, body text to 15px and controls to 32px", async ({ page, app }) => {
  await page.goto(app.baseURL);
  await (await openDisplay(page)).getByText("Comfortable").click();
  await expect(page.locator("html")).toHaveAttribute("data-density", "comfortable");
  await openDashboard(page, app.baseURL);
  await expect(page.locator("html")).toHaveAttribute("data-density", "comfortable");
  const comfortable = await measure(page);
  expect(comfortable.bodyFontSize).toBe(15);
  expect(comfortable.inputHeight).toBe(32);
  expect(comfortable.segmentedHeight).toBeGreaterThanOrEqual(32);
  expect(comfortable.buttonHeight).toBeGreaterThanOrEqual(32);
  expect(comfortable.rowHeights.length).toBeGreaterThan(0);
  for (const height of comfortable.rowHeights) expect(height).toBe(36);
});

test("the choice persists across a reload and is applied before <body> is parsed", async ({ page, app }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __bodyAtSet?: boolean };
    new MutationObserver((_records, observer) => {
      if (document.documentElement?.dataset.density !== "comfortable") return;
      w.__bodyAtSet = document.body !== null;
      observer.disconnect();
    }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-density"] });
  });
  await page.goto(app.baseURL);
  await (await openDisplay(page)).getByText("Comfortable").click();
  await page.reload();
  await openDisplay(page);
  await expect(page.getByRole("radio", { name: "Comfortable" })).toBeChecked();
  const bodyAtSet = await page.evaluate(() => (window as unknown as { __bodyAtSet?: boolean }).__bodyAtSet);
  expect(bodyAtSet).toBe(false);
});

test("the Display panel opens, closes on Escape and outside click, and returns focus", async ({ page, app }) => {
  await page.goto(app.baseURL);
  const button = page.getByRole("button", { name: "Display" });
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("radiogroup", { name: "Density" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("radiogroup", { name: "Density" })).toBeHidden();
  await expect(button).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByRole("radiogroup", { name: "Density" })).toBeVisible();
  await page.mouse.click(400, 600);
  await expect(page.getByRole("radiogroup", { name: "Density" })).toBeHidden();
});
