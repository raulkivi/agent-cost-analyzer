// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Page } from "@playwright/test";
import { expect, test } from "../support/app-fixture.js";

// Ledger v2 step 10, Tabs (right-hand pane): the row keeps the segmented
// control's height in Dense, takes the spec's in Comfortable, scrolls instead
// of wrapping, marks the selected tab with a 2px underline, and moves with the
// arrow keys.
test.use({ viewport: { width: 1440, height: 900 } });

// The center view tabs are also tabs: the pane's own are found through its tablist.
const pane = (page: Page) => page.getByRole("tablist", { name: "Right column views" });

async function openSession(page: Page, baseURL: string): Promise<void> {
  await page.goto(baseURL);
  await page.getByText("Analyze", { exact: true }).click();
  await page.getByRole("list", { name: "Sessions" }).getByRole("button").first().click();
  await expect(page.getByRole("tablist", { name: "Right column views" })).toBeVisible();
}

test("Dense: the tab row is 28px high, as the segmented control was", async ({ page, app }) => {
  await openSession(page, app.baseURL);
  const box = await page.getByRole("tablist", { name: "Right column views" }).boundingBox();
  expect(box!.height).toBeLessThanOrEqual(29);
  expect(box!.height).toBeGreaterThanOrEqual(27);
});

test("Comfortable: the tab row takes the spec's 36px", async ({ page, app }) => {
  await page.addInitScript(() => window.localStorage.setItem("aca.density", "comfortable"));
  await openSession(page, app.baseURL);
  const box = await page.getByRole("tablist", { name: "Right column views" }).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(36);
  expect(box!.height).toBeLessThanOrEqual(38);
});

// A 1px overflow (the tab hanging over the row's hairline) shows classic
// scrollbars with arrow buttons at the row's end in the VS Code webview.
for (const density of ["dense", "comfortable"] as const) {
  test(`${density}: the tab row does not scroll vertically`, async ({ page, app }) => {
    if (density === "comfortable") await page.addInitScript(() => window.localStorage.setItem("aca.density", "comfortable"));
    await openSession(page, app.baseURL);
    const heights = await pane(page).evaluate((element) => ({ scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }));
    expect(heights.scrollHeight).toBeLessThanOrEqual(heights.clientHeight);
  });
}

test("the selected tab has a 2px underline in a color the others lack", async ({ page, app }) => {
  await openSession(page, app.baseURL);
  const underlines = await pane(page).getByRole("tab").evaluateAll((tabs) =>
    tabs.map((tab) => {
      const style = getComputedStyle(tab);
      return { selected: tab.getAttribute("aria-selected"), width: style.borderBottomWidth, color: style.borderBottomColor };
    }),
  );
  const selected = underlines.filter((one) => one.selected === "true");
  expect(selected).toHaveLength(1);
  expect(selected[0]!.width).toBe("2px");
  for (const other of underlines.filter((one) => one.selected !== "true")) expect(other.color).not.toBe(selected[0]!.color);
});

test("a narrow row scrolls sideways and never wraps", async ({ page, app }) => {
  await openSession(page, app.baseURL);
  const list = page.getByRole("tablist", { name: "Right column views" });
  const result = await list.evaluate((element) => {
    (element as HTMLElement).style.width = "120px";
    const tops = [...element.querySelectorAll<HTMLElement>("[role=tab]")].map((tab) => tab.offsetTop);
    return { tops, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth };
  });
  expect(new Set(result.tops).size).toBe(1);
  expect(result.scrollWidth).toBeGreaterThan(result.clientWidth);
});

test("arrow keys move and select, Home and End jump, and only the selected tab is a tab stop", async ({ page, app }) => {
  await openSession(page, app.baseURL);
  const explanation = page.getByRole("tab", { name: "Explanation" });
  await explanation.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "System prompt" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "System prompt" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "System prompt" })).toContainText("System prompt breakdown");
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "Tools" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(explanation).toBeFocused();
  await expect(pane(page).getByRole("tab")).toHaveCount(3);
  expect(await pane(page).getByRole("tab").evaluateAll((tabs) => tabs.map((tab) => (tab as HTMLElement).tabIndex))).toEqual([0, -1, -1]);
});

test("the focused tab shows a 2px ring", async ({ page, app }) => {
  await openSession(page, app.baseURL);
  await page.getByRole("tab", { name: "Explanation" }).focus();
  // Arrow keys keep focus inside the tablist. Shift+Tab then Tab left it, and a control that
  // loaded in between could take the focus on the way back.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  // Read the ring only once keyboard focus is on the tab: before that, the unfocused tab's default width is read.
  const tab = page.getByRole("tab", { name: "Explanation" });
  await expect(tab).toBeFocused();
  await expect.poll(() => tab.evaluate((element) => getComputedStyle(element).outlineWidth)).toBe("2px");
});
