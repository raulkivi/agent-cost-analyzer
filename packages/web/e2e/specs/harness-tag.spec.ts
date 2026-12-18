// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { expect, test } from "../support/app-fixture.js";

// Scenarios 13 and 19 apply to Claude Code only; the web app has no harness
// switch, so their rows and headers carry a "Claude Code" tag. The tag must
// not change a row's height or push the page sideways.
const TAGGED = [
  { title: "Cache TTL: Surviving a Break with the 1-Hour Breakpoint" },
  { title: "MCP Tool Change with Tool Search (Claude Code)" },
];
const TAG_TITLE = "Applies to Claude Code only";

for (const width of [1440, 360]) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test(`tagged rows match an untagged row's height and nothing overflows sideways`, async ({ page, app }) => {
      await page.goto(`${app.baseURL}/#/learn`);
      const list = page.getByRole("list", { name: "Scenarios" });
      await expect(list.getByRole("button").first()).toBeVisible();

      const tags = list.getByTitle(TAG_TITLE);
      await expect(tags).toHaveCount(2);
      for (const { title } of TAGGED) {
        await expect(list.locator("li", { has: page.getByRole("button", { name: title }) }).getByTitle(TAG_TITLE)).toHaveText("Claude Code");
      }

      const rows = await list.locator("li").evaluateAll((items) =>
        items.map((item) => ({ tagged: item.querySelector(".session-row-tag") !== null, height: item.getBoundingClientRect().height })),
      );
      const untagged = rows.filter((row) => !row.tagged).map((row) => row.height);
      expect(untagged.length).toBeGreaterThan(0);
      // An untagged row with a one-line title, the same line count as a tagged one.
      const baseline = Math.min(...untagged);
      for (const row of rows.filter((r) => r.tagged)) expect(row.height).toBeLessThanOrEqual(baseline + 0.5);

      const overflow = await list.evaluate((element) => element.scrollWidth - element.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const page$ = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(page$).toBeLessThanOrEqual(0);
    });

    test("Comfortable rows keep the tagged row's height too", async ({ page, app }) => {
      await page.goto(`${app.baseURL}/#/learn`);
      const list = page.getByRole("list", { name: "Scenarios" });
      await expect(list.getByRole("button").first()).toBeVisible();
      await page.evaluate(() => document.documentElement.setAttribute("data-density", "comfortable"));
      const rows = await list.locator("li").evaluateAll((items) =>
        items.map((item) => ({ tagged: item.querySelector(".session-row-tag") !== null, height: item.getBoundingClientRect().height })),
      );
      const baseline = Math.min(...rows.filter((row) => !row.tagged).map((row) => row.height));
      for (const row of rows.filter((r) => r.tagged)) expect(row.height).toBeLessThanOrEqual(baseline + 0.5);
    });

    test("the open scenario's header carries the tag, only for the two scenarios", async ({ page, app }) => {
      await page.goto(`${app.baseURL}/#/learn`);
      for (const { title } of TAGGED) {
        await page.getByRole("button", { name: title }).click();
        const head = page.locator(".session-head");
        await expect(head.getByRole("heading", { name: title })).toBeVisible();
        await expect(head.getByTitle(TAG_TITLE)).toHaveText("Claude Code");
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      }
      await page.getByRole("button", { name: /Cache Basics: An 8-Turn Session/ }).click();
      await expect(page.locator(".session-head").getByRole("heading", { name: /Cache Basics/ })).toBeVisible();
      await expect(page.locator(".session-head").getByTitle(TAG_TITLE)).toHaveCount(0);
    });
  });
}
