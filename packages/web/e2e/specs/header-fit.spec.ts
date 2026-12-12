// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Route } from "@playwright/test";
import { expect, openDashboard, test } from "../support/app-fixture.js";

// The header clips instead of scrolling, so a control that does not fit looks
// cut off without any sideways scroll (found in the step 9 review). Every
// control in it must sit inside the header and show its whole text. The
// server status text truncates on purpose and is not a control.
const CONTROLS = "label.seg-opt, .btn, select, input:not([type=radio]), .tag, .nav-brand, .server-warning";

// With the monthly allowance gauge shown the header is at its fullest.
test.describe("with an allowance set", () => {
  test.use({ allowance: { aiCredits: 1000, resetDay: 1, warnAtPercent: 80 }, allowanceSessions: true });
  for (const density of ["dense", "comfortable"] as const) {
    test(`every header control is fully visible at 1440px, ${density}`, async ({ page, app }) => {
      await page.addInitScript((value) => window.localStorage.setItem("aca.density", value), density);
      await page.setViewportSize({ width: 1440, height: 900 });
      await openDashboard(page, app.baseURL);
      const header = page.locator("header.nav");
      await expect(header.getByRole("button", { name: "Display" })).toBeVisible();
      await expect(header.getByRole("combobox", { name: "Color theme" })).toHaveCount(0);
      const clipped = await header.evaluate((root) => [...root.querySelectorAll<HTMLElement>("label.seg-opt, .btn, select, .tag, .allowance-gauge-text")].filter((element) => element.scrollWidth > element.clientWidth + 1 && element.getBoundingClientRect().width > 0).map((element) => element.textContent?.trim().slice(0, 24)));
      expect(clipped).toEqual([]);
      const select = await header.getByRole("combobox", { name: "Log provider" }).boundingBox();
      if (density === "comfortable") expect(select!.width).toBeGreaterThanOrEqual(100);
    });
  }
});

for (const density of ["dense", "comfortable"] as const) {
  for (const width of [1440, 360]) {
    test(`every header control is fully visible at ${width}px, ${density}`, async ({ page, app }) => {
      await page.addInitScript((value) => window.localStorage.setItem("aca.density", value), density);
      await page.setViewportSize({ width, height: 900 });
      await openDashboard(page, app.baseURL);
      await expect(page.locator("html")).toHaveAttribute("data-density", density);
      const header = page.locator("header.nav");
      await expect(header.getByRole("button", { name: "Display" })).toBeVisible();
      await expect(header.getByRole("combobox", { name: "Color theme" })).toHaveCount(0);

      const problems = await header.evaluate((root, selector) => {
        const box = root.getBoundingClientRect();
        const found: string[] = [];
        for (const element of root.querySelectorAll<HTMLElement>(selector)) {
          const rect = element.getBoundingClientRect();
          if (rect.width === 0 || element.closest(".sr-only")) continue;
          const name = `${element.tagName.toLowerCase()} "${(element.textContent ?? element.getAttribute("aria-label") ?? "").trim().slice(0, 24)}"`;
          const inside = (outer: DOMRect) => rect.left >= outer.left - 0.5 && rect.right <= outer.right + 0.5 && rect.top >= outer.top - 0.5 && rect.bottom <= outer.bottom + 0.5;
          if (!inside(box)) found.push(`${name} is outside the header`);
          const group = element.closest<HTMLElement>(".seg");
          if (group && group !== element && !inside(group.getBoundingClientRect())) found.push(`${name} is outside its control`);
          for (const check of [element, group]) {
            if (check && check.scrollWidth > check.clientWidth + 1) found.push(`${name} is clipped (${check.scrollWidth} > ${check.clientWidth})`);
          }
        }
        return found;
      }, CONTROLS);
      expect(problems).toEqual([]);
    });
  }
}

// Step 9 second review: in Comfortable the Source select was crushed to its
// arrow and the status text to 0px while every segmented control still fit.
// A control that cannot fit moves to a second header row instead.
for (const density of ["dense", "comfortable"] as const) {
  test(`the Source select shows its value at 1440px, ${density}`, async ({ page, app }) => {
    await page.addInitScript((value) => window.localStorage.setItem("aca.density", value), density);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDashboard(page, app.baseURL);
    await expect(page.locator("html")).toHaveAttribute("data-density", density);
    const header = page.locator("header.nav");
    await expect(header.getByRole("combobox", { name: "Log provider" })).toBeVisible();

    const measured = await header.evaluate((root) => {
      const textWidth = (element: HTMLElement, text: string) => {
        const context = document.createElement("canvas").getContext("2d")!;
        const style = getComputedStyle(element);
        context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        return context.measureText(text).width;
      };
      const select = root.querySelector<HTMLSelectElement>("select[aria-label='Log provider']")!;
      const selectStyle = getComputedStyle(select);
      const label = select.selectedOptions[0]?.textContent ?? "";
      const arrow = 24; // the browser's drop-down arrow and its gap
      // Items are centered in their row, so one row means one center line.
      const centers = [...root.children].map((child) => child.getBoundingClientRect()).filter((rect) => rect.width > 0).map((rect) => rect.top + rect.height / 2);
      const rows = Math.max(...centers) - Math.min(...centers) < 8 ? 1 : 2;
      return {
        rows,
        selectRoom: select.getBoundingClientRect().width - parseFloat(selectStyle.paddingLeft) - parseFloat(selectStyle.paddingRight) - arrow,
        selectNeeds: textWidth(select, label.slice(0, 8)),
      };
    });
    // Dense stays on one row at 1440px, as on main; Comfortable may wrap.
    if (density === "dense") expect(measured.rows).toBe(1);
    // Dense keeps main's one row, where the select gives
    // way under the allowance gauge (the ma-monthly-allowance spec pins it).
    if (density === "dense") return;
    expect(measured.selectRoom).toBeGreaterThanOrEqual(measured.selectNeeds);
  });
}

// The open Display panel must stay inside the viewport wherever the button
// sits: in Comfortable the header wraps and the button lands at the far left
// of the second row, where a right-aligned panel ran off the screen.
for (const density of ["dense", "comfortable"] as const) {
  for (const width of [1440, 360]) {
    test(`the open Display panel is fully inside the viewport at ${width}px, ${density}`, async ({ page, app }) => {
      await page.addInitScript((value) => window.localStorage.setItem("aca.density", value), density);
      await page.setViewportSize({ width, height: 900 });
      await openDashboard(page, app.baseURL);
      await page.getByRole("button", { name: "Display" }).click();
      const group = page.getByRole("radiogroup", { name: "Density" });
      await expect(group).toBeVisible();
      await expect(page.getByRole("combobox", { name: "Color theme" })).toBeVisible();
      const boxes = await page.evaluate(() => {
        const rect = (element: Element) => {
          const { left, right, top, bottom } = element.getBoundingClientRect();
          return { left, right, top, bottom };
        };
        const panel = document.querySelector(".display-menu-panel")!;
        const theme = panel.querySelector("select")!;
        return { panel: rect(panel), theme: { ...rect(theme), clipped: theme.scrollWidth > theme.clientWidth + 1 }, labels: [...panel.querySelectorAll("label.seg-opt")].map((label) => ({ ...rect(label), clipped: label.scrollWidth > label.clientWidth + 1 })), width: innerWidth };
      });
      expect(boxes.panel.left).toBeGreaterThanOrEqual(0);
      expect(boxes.panel.right).toBeLessThanOrEqual(boxes.width);
      expect(boxes.panel.top).toBeGreaterThanOrEqual(0);
      expect(boxes.theme.left).toBeGreaterThanOrEqual(boxes.panel.left - 0.5);
      expect(boxes.theme.right).toBeLessThanOrEqual(boxes.panel.right + 0.5);
      expect(boxes.theme.clipped).toBe(false);
      expect(boxes.labels).toHaveLength(2);
      for (const label of boxes.labels) {
        expect(label.left).toBeGreaterThanOrEqual(boxes.panel.left - 0.5);
        expect(label.right).toBeLessThanOrEqual(boxes.panel.right + 0.5);
        expect(label.clipped).toBe(false);
      }
    });
  }
}

// Owner decision 2026-12-12: the status text left the header. It warns only
// when the server is not ok or the health request failed, and the Display
// panel always lists the server's state. The warning must fit like any control.
const HEALTH_CASES = {
  "the health request fails": { run: (route: Route) => route.fulfill({ status: 503, json: { error: "down" } }), warning: "Server unreachable", line: "Server: unreachable" },
  "the server reports a status other than ok": { run: (route: Route) => route.fulfill({ json: { status: "degraded", version: "1.0.0" } }), warning: "Server: degraded", line: "Server: degraded · v1.0.0" },
} as const;

for (const [name, health] of Object.entries(HEALTH_CASES)) {
  for (const density of ["dense", "comfortable"] as const) {
    for (const width of [1440, 360]) {
      test(`when ${name}, the header warns and everything fits at ${width}px, ${density}`, async ({ page, app }) => {
        await page.route(/\/api\/health$/, health.run);
        await page.addInitScript((value) => window.localStorage.setItem("aca.density", value), density);
        await page.setViewportSize({ width, height: 900 });
        await openDashboard(page, app.baseURL);
        const header = page.locator("header.nav");
        await expect(header.locator(".app-status")).toHaveText(health.warning);
        const problems = await header.evaluate((root) => {
          const box = root.getBoundingClientRect();
          return [...root.querySelectorAll<HTMLElement>("label.seg-opt, .btn, select, .tag, .server-warning")].filter((element) => {
            const rect = element.getBoundingClientRect();
            return rect.width > 0 && !element.closest(".sr-only") && (rect.left < box.left - 0.5 || rect.right > box.right + 0.5 || element.scrollWidth > element.clientWidth + 1);
          }).map((element) => element.textContent?.trim().slice(0, 24));
        });
        expect(problems).toEqual([]);
        expect(await header.evaluate((root) => root.scrollWidth - root.clientWidth)).toBeLessThanOrEqual(1);
        await header.getByRole("button", { name: "Display" }).click();
        await expect(page.locator(".display-menu-server")).toHaveText(health.line);
      });
    }
  }
}

test("when the server is ok the header shows no status text and the Display panel lists it", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  const header = page.locator("header.nav");
  await expect(header.locator(".app-status")).toBeEmpty();
  await expect(header.getByText(/status: ok/)).toHaveCount(0);
  await header.getByRole("button", { name: "Display" }).click();
  await expect(page.locator(".display-menu-server")).toHaveText(/^Server: ok · v\d/);
});
