// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Page } from "@playwright/test";
import { expect, test } from "../support/app-fixture.js";

// Ledger v2 step 10, Tabs (center view): the Analyze view switch is a tablist
// with manual activation. Arrow keys move focus only; Enter or Space selects,
// and the route (so Back and deep links) still decides the selected view. The
// row keeps the segmented control's 28px in Dense.
test.use({ viewport: { width: 1440, height: 900 } });

const centerTabs = (page: Page) => page.getByRole("tablist", { name: "Center views" });

async function openAnalyze(page: Page, baseURL: string): Promise<void> {
  await page.goto(`${baseURL}/#/learn`);
  await page.getByText("Analyze", { exact: true }).click();
  await expect(centerTabs(page)).toBeVisible();
}

test("the view switch is a tablist with Turns selected", async ({ page, app }) => {
  await openAnalyze(page, app.baseURL);
  const tabs = centerTabs(page).getByRole("tab");
  expect((await tabs.allTextContents()).slice(0, 4)).toEqual(["Turns", "Tool audit", "All sessions", "Dashboard"]);
  await expect(centerTabs(page).getByRole("tab", { name: "Turns" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Turns" })).toBeVisible();
  expect(await page.getByRole("radio", { name: "Turns" }).count()).toBe(0);
});

test("Dense: the tab row is 28px high, as the segmented control was", async ({ page, app }) => {
  await openAnalyze(page, app.baseURL);
  const box = await centerTabs(page).boundingBox();
  expect(box!.height).toBeLessThanOrEqual(29);
  expect(box!.height).toBeGreaterThanOrEqual(27);
});

test("Comfortable: the tab row takes the spec's 36px", async ({ page, app }) => {
  await page.addInitScript(() => window.localStorage.setItem("aca.density", "comfortable"));
  await openAnalyze(page, app.baseURL);
  const box = await centerTabs(page).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(36);
  expect(box!.height).toBeLessThanOrEqual(38);
});

// A 1px overflow (the tab hanging over the row's hairline) shows classic
// scrollbars with arrow buttons at the row's end in the VS Code webview.
for (const density of ["dense", "comfortable"] as const) {
  test(`${density}: the tab row does not scroll vertically`, async ({ page, app }) => {
    if (density === "comfortable") await page.addInitScript(() => window.localStorage.setItem("aca.density", "comfortable"));
    await openAnalyze(page, app.baseURL);
    const heights = await centerTabs(page).evaluate((element) => ({ scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }));
    expect(heights.scrollHeight).toBeLessThanOrEqual(heights.clientHeight);
  });
}

test("arrow keys, Home and End only move focus; Enter selects and Space selects", async ({ page, app }) => {
  await openAnalyze(page, app.baseURL);
  const turns = page.getByRole("tab", { name: "Turns" });
  const audit = page.getByRole("tab", { name: "Tool audit" });
  await turns.focus();
  await page.keyboard.press("ArrowRight");
  await expect(audit).toBeFocused();
  await expect(turns).toHaveAttribute("aria-selected", "true");
  expect(page.url()).not.toContain("audit");
  await page.keyboard.press("End");
  await expect(centerTabs(page).getByRole("tab").last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(turns).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(audit).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/#\/analyze\/audit/);
  await expect(page.getByRole("tabpanel", { name: "Tool audit" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(page.getByRole("tab", { name: "All sessions" })).toHaveAttribute("aria-selected", "true");
});

test("only one tab is a tab stop, and it follows focus", async ({ page, app }) => {
  await openAnalyze(page, app.baseURL);
  const stops = () => centerTabs(page).getByRole("tab").evaluateAll((tabs) => tabs.map((tab) => (tab as HTMLElement).tabIndex));
  expect((await stops()).filter((index) => index === 0)).toHaveLength(1);
  expect((await stops())[0]).toBe(0);
  await page.getByRole("tab", { name: "Turns" }).focus();
  await page.keyboard.press("ArrowRight");
  expect((await stops())[1]).toBe(0);
  expect((await stops()).filter((index) => index === 0)).toHaveLength(1);
});

test("Back restores the previous view", async ({ page, app }) => {
  await openAnalyze(page, app.baseURL);
  await page.getByRole("tab", { name: "All sessions" }).click();
  await expect(page.getByRole("tab", { name: "All sessions" })).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(page.getByRole("tab", { name: "Turns" })).toHaveAttribute("aria-selected", "true");
  await page.goForward();
  await expect(page.getByRole("tab", { name: "All sessions" })).toHaveAttribute("aria-selected", "true");
});

test("a deep link selects its tab", async ({ page, app }) => {
  await page.goto(`${app.baseURL}/#/analyze/rollup`);
  await expect(page.getByRole("tab", { name: "All sessions" })).toHaveAttribute("aria-selected", "true");
});

test("the focused tab shows a 2px ring", async ({ page, app }) => {
  await openAnalyze(page, app.baseURL);
  await page.getByRole("tab", { name: "Turns" }).focus();
  // Arrow keys keep focus inside the tablist. Shift+Tab then Tab left it, and a control that
  // loaded in between could take the focus on the way back.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  // Read the ring only once keyboard focus is on the tab: before that, the unfocused tab's default width is read.
  const turns = page.getByRole("tab", { name: "Turns" });
  await expect(turns).toBeFocused();
  await expect.poll(() => turns.evaluate((element) => getComputedStyle(element).outlineWidth)).toBe("2px");
});

test.describe("narrow layout", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("still shows the View select, not tabs", async ({ page, app }) => {
    await page.goto(`${app.baseURL}/#/learn`);
    await page.getByText("Analyze", { exact: true }).click();
    await expect(page.getByRole("combobox", { name: /^view$/i })).toBeVisible();
    await expect(centerTabs(page)).toHaveCount(0);
  });
});
