// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Page } from "@playwright/test";
import { expect, openDashboard, test } from "../support/app-fixture.js";

// Ledger v2 step 10, Tabs (Dashboard views): the view row is a tablist with
// manual activation. Arrow keys move focus only; Enter or Space selects, and
// the route (so Back and deep links) still decides the selected view. The row
// keeps the segmented control's 28px in Dense, and below 700px of the
// Dashboard's width it is still the View select.
test.use({ viewport: { width: 1440, height: 900 } });

const dashboardTabs = (page: Page) => page.getByRole("tablist", { name: "Dashboard views" });
const tab = (page: Page, name: string) => dashboardTabs(page).getByRole("tab", { name, exact: true });

test("the view row is a tablist with Overview selected and the body as its tabpanel", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  const names = await dashboardTabs(page).getByRole("tab").allTextContents();
  expect(names.slice(0, 5)).toEqual(["Overview", "Cost over time", "Compare", "Project", "Billing"]);
  await expect(tab(page, "Overview")).toHaveAttribute("aria-selected", "true");
  expect(await page.getByRole("radiogroup", { name: "Dashboard view" }).count()).toBe(0);
  const panel = page.getByRole("tabpanel", { name: "Overview", exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("group", { name: "AI Credits", exact: true })).toBeVisible();
  await expect(tab(page, "Overview")).toHaveAttribute("aria-controls", (await panel.getAttribute("id"))!);
});

test("the center view tabs keep their own tablist", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  await expect(page.getByRole("tablist", { name: "Center views" }).getByRole("tab", { name: "Dashboard", exact: true })).toHaveAttribute("aria-selected", "true");
  expect(await page.getByRole("tablist", { name: "Center views" }).getByRole("tab", { name: "Overview", exact: true }).count()).toBe(0);
});

test("Dense: the tab row is 28px high, as the segmented control was", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  const box = await dashboardTabs(page).boundingBox();
  expect(box!.height).toBeLessThanOrEqual(29);
  expect(box!.height).toBeGreaterThanOrEqual(27);
});

test("Comfortable: the tab row takes the spec's 36px", async ({ page, app }) => {
  await page.addInitScript(() => window.localStorage.setItem("aca.density", "comfortable"));
  await openDashboard(page, app.baseURL);
  const box = await dashboardTabs(page).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(36);
  expect(box!.height).toBeLessThanOrEqual(38);
});

// A 1px overflow (the tab hanging over the row's hairline) shows classic
// scrollbars with arrow buttons at the row's end in the VS Code webview.
for (const density of ["dense", "comfortable"] as const) {
  test(`${density}: the tab row does not scroll vertically`, async ({ page, app }) => {
    if (density === "comfortable") await page.addInitScript(() => window.localStorage.setItem("aca.density", "comfortable"));
    await openDashboard(page, app.baseURL);
    const heights = await dashboardTabs(page).evaluate((element) => ({ scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }));
    expect(heights.scrollHeight).toBeLessThanOrEqual(heights.clientHeight);
  });
}

test("arrow keys, Home and End only move focus; Enter selects and Space selects", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  const overview = tab(page, "Overview");
  const cost = tab(page, "Cost over time");
  await overview.focus();
  await page.keyboard.press("ArrowRight");
  await expect(cost).toBeFocused();
  await expect(overview).toHaveAttribute("aria-selected", "true");
  expect(page.url()).not.toContain("cost-over-time");
  await page.keyboard.press("End");
  await expect(dashboardTabs(page).getByRole("tab").last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(overview).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(cost).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/#\/analyze\/dashboard\/cost-over-time/);
  await expect(page.getByRole("tabpanel", { name: "Cost over time", exact: true })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(tab(page, "Compare")).toHaveAttribute("aria-selected", "true");
});

test("only one tab is a tab stop, and it follows focus", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  const stops = () => dashboardTabs(page).getByRole("tab").evaluateAll((tabs) => tabs.map((element) => (element as HTMLElement).tabIndex));
  expect((await stops()).filter((index) => index === 0)).toHaveLength(1);
  expect((await stops())[0]).toBe(0);
  await tab(page, "Overview").focus();
  await page.keyboard.press("ArrowRight");
  expect((await stops())[1]).toBe(0);
  expect((await stops()).filter((index) => index === 0)).toHaveLength(1);
});

test("Back restores the previous view, and a deep link selects its tab", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  await tab(page, "Compare").click();
  await expect(tab(page, "Compare")).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(tab(page, "Overview")).toHaveAttribute("aria-selected", "true");
  await page.goForward();
  await expect(tab(page, "Compare")).toHaveAttribute("aria-selected", "true");
  await page.goto(`${app.baseURL}/#/analyze/dashboard/cost-over-time`);
  await expect(tab(page, "Cost over time")).toHaveAttribute("aria-selected", "true");
});

test("the focused tab shows a 2px ring", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  await tab(page, "Overview").focus();
  // Arrow keys keep focus inside the tablist. Shift+Tab then Tab left it, and a control that
  // loaded in between could take the focus on the way back.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  // Read the ring only once keyboard focus is on the tab: before that, the unfocused tab's default width is read.
  await expect(tab(page, "Overview")).toBeFocused();
  await expect.poll(() => tab(page, "Overview").evaluate((element) => getComputedStyle(element).outlineWidth)).toBe("2px");
});

test("a row that does not fit scrolls sideways and keeps the focused tab in view", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  // Force the shortage: with six views the row fits down to the select breakpoint.
  await dashboardTabs(page).evaluate((row) => (row.parentElement!.style.width = "220px"));
  const widths = () => dashboardTabs(page).evaluate((row) => ({ scrollWidth: row.scrollWidth, clientWidth: row.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  const sizes = await widths();
  expect(sizes.scrollWidth).toBeGreaterThan(sizes.clientWidth);
  expect(sizes.page).toBeLessThanOrEqual(0);
  const last = dashboardTabs(page).getByRole("tab").last();
  await tab(page, "Overview").focus();
  await page.keyboard.press("End");
  await expect(last).toBeFocused();
  const [rowBox, lastBox] = [await dashboardTabs(page).boundingBox(), await last.boundingBox()];
  expect(lastBox!.x + lastBox!.width).toBeLessThanOrEqual(rowBox!.x + rowBox!.width + 1);
});

test("a setting of the view (the range) stays a segmented control", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  await expect(page.getByRole("radio", { name: "30 days" })).toBeChecked();
  await expect(page.getByRole("group", { name: "Cost basis for totals" }).getByRole("radio", { name: "Preferred" })).toBeChecked();
});

test.describe("the narrowest width with a tab row", () => {
  // The Dashboard's own width is below 700 under the select: a 720px window leaves it 704.
  test.use({ viewport: { width: 720, height: 800 } });

  test("the row is tabs, and nothing widens the page", async ({ page, app }) => {
    await openDashboard(page, app.baseURL);
    await expect(dashboardTabs(page)).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Dashboard view" })).toHaveCount(0);
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    const row = await dashboardTabs(page).boundingBox();
    expect(row!.x + row!.width).toBeLessThanOrEqual(clientWidth);
    await tab(page, "Overview").focus();
    await page.keyboard.press("End");
    await expect(dashboardTabs(page).getByRole("tab").last()).toBeInViewport();
  });
});

test.describe("below the select breakpoint", () => {
  test.use({ viewport: { width: 640, height: 800 } });

  test("the views are the Dashboard view select, not tabs", async ({ page, app }) => {
    await openDashboard(page, app.baseURL);
    await expect(page.getByRole("combobox", { name: "Dashboard view" })).toBeVisible();
    await expect(dashboardTabs(page)).toHaveCount(0);
  });
});
