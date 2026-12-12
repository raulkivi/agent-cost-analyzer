// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { expect, test, themeSelect } from "../support/app-fixture.js";

// Phase 17 L2: the standalone app's Auto/Light/Dark select in the Display panel sets
// html[data-color-mode]; Auto follows the OS scheme. Ledger v2 step 5a adds
// Paper and High contrast; Auto becomes High contrast under prefers-contrast: more.
const html = "html";

test("Auto follows the emulated OS scheme, live", async ({ page, app }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(app.baseURL);
  await expect(page.locator(html)).toHaveAttribute("data-color-mode", "dark");
  await expect(await themeSelect(page)).toHaveValue("auto");

  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator(html)).toHaveAttribute("data-color-mode", "light");
});

test("choosing Light persists across a reload, whatever the OS says", async ({ page, app }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(app.baseURL);
  await (await themeSelect(page)).selectOption("light");
  await expect(page.locator(html)).toHaveAttribute("data-color-mode", "light");

  await page.reload();
  await expect(page.locator(html)).toHaveAttribute("data-color-mode", "light");
  await expect(await themeSelect(page)).toHaveValue("light");
});

test("no flash: the attribute is set before <body> is parsed", async ({ page, app }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  // Observes `document` because the init script runs before <html> exists.
  // Notes whether <body> existed when the attribute first appeared. L6
  // measured main.tsx's module script running 30-180 ms after first paint,
  // so only a <head> script set before <body> keeps the first frame in the
  // right scheme. Independent of paint timing.
  await page.addInitScript(() => {
    const w = window as unknown as { __bodyAtSet?: boolean };
    new MutationObserver((_records, observer) => {
      if (document.documentElement?.dataset.colorMode === undefined) return;
      w.__bodyAtSet = document.body !== null;
      observer.disconnect();
    }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-color-mode"] });
  });
  await page.goto(app.baseURL);
  await expect(await themeSelect(page)).toBeVisible();
  await expect(page.locator(html)).toHaveAttribute("data-color-mode", "dark");
  const bodyAtSet = await page.evaluate(() => (window as unknown as { __bodyAtSet?: boolean }).__bodyAtSet);
  expect(bodyAtSet).toBe(false);
});

test("the setting is a select offering Auto, Light, Dark, Paper and High contrast", async ({ page, app }) => {
  await page.goto(app.baseURL);
  const select = await themeSelect(page);
  await expect(select.getByRole("option")).toHaveText(["Auto", "Light", "Dark", "Paper", "High contrast"]);
});

for (const [label, mode] of [
  ["Paper", "paper"],
  ["High contrast", "contrast"],
] as const) {
  test(`choosing ${label} sets data-color-mode to ${mode} and persists across a reload`, async ({ page, app }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(app.baseURL);
    await (await themeSelect(page)).selectOption({ label });
    await expect(page.locator(html)).toHaveAttribute("data-color-mode", mode);
    expect(await page.evaluate(() => window.localStorage.getItem("aca.colorMode"))).toBe(mode);

    await page.reload();
    await expect(page.locator(html)).toHaveAttribute("data-color-mode", mode);
    await expect(await themeSelect(page)).toHaveValue(mode);
  });
}

test("Auto resolves to High contrast under prefers-contrast: more, live, ahead of the color scheme", async ({ page, app }) => {
  await page.emulateMedia({ colorScheme: "dark", contrast: "more" });
  await page.goto(app.baseURL);
  await expect(page.locator(html)).toHaveAttribute("data-color-mode", "contrast");
  await expect(await themeSelect(page)).toHaveValue("auto");

  await page.emulateMedia({ contrast: "no-preference" });
  await expect(page.locator(html)).toHaveAttribute("data-color-mode", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator(html)).toHaveAttribute("data-color-mode", "light");
  await page.emulateMedia({ contrast: "more" });
  await expect(page.locator(html)).toHaveAttribute("data-color-mode", "contrast");
});

test("an explicit Paper choice ignores prefers-contrast: more", async ({ page, app }) => {
  await page.goto(app.baseURL);
  await (await themeSelect(page)).selectOption("paper");
  await page.emulateMedia({ contrast: "more" });
  await expect(page.locator(html)).toHaveAttribute("data-color-mode", "paper");
});

test("a preference stored before Paper and High contrast existed still applies", async ({ page, app }) => {
  await page.addInitScript(() => window.localStorage.setItem("aca.colorMode", "dark"));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(app.baseURL);
  await expect(page.locator(html)).toHaveAttribute("data-color-mode", "dark");
  await expect(await themeSelect(page)).toHaveValue("dark");
});

test("no flash under prefers-contrast: more: the attribute is set before <body> is parsed", async ({ page, app }) => {
  await page.emulateMedia({ contrast: "more" });
  await page.addInitScript(() => {
    const w = window as unknown as { __bodyAtSet?: boolean };
    new MutationObserver((_records, observer) => {
      if (document.documentElement?.dataset.colorMode === undefined) return;
      w.__bodyAtSet = document.body !== null;
      observer.disconnect();
    }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-color-mode"] });
  });
  await page.goto(app.baseURL);
  await expect(page.locator(html)).toHaveAttribute("data-color-mode", "contrast");
  expect(await page.evaluate(() => (window as unknown as { __bodyAtSet?: boolean }).__bodyAtSet)).toBe(false);
});

// The header clips instead of scrolling, so a control that does not fit is cut
// off without any other check failing. Every header control must lie fully
// inside the header at 1440px, and no label but the status text (which ellipsizes by design) may be truncated by its own box.
test("every header control is fully visible at 1440px, the theme select included", async ({ page, app }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(app.baseURL);
  await page.getByText("Analyze", { exact: true }).click();
  const header = page.locator("header.nav");
  await expect(page.getByRole("button", { name: "Display" })).toBeVisible();
  await expect(header.getByRole("combobox", { name: "Color theme" })).toHaveCount(0);
  const report = await header.evaluate((root) => {
    const box = root.getBoundingClientRect();
    const problems: string[] = [];
    for (const element of root.querySelectorAll<HTMLElement>("button, select, input, label, a, [role=radiogroup], .app-status")) {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const name = `${element.tagName.toLowerCase()} ${(element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 30)}`;
      if (rect.left < box.left - 0.5 || rect.right > box.right + 0.5 || rect.top < box.top - 0.5 || rect.bottom > box.bottom + 0.5) problems.push(`${name}: outside the header`);
      // The status text ellipsizes by design and gives way first (ma-monthly-allowance.spec.ts); it was already 6px short on main.
      if (!element.classList.contains("app-status") && element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).overflow !== "visible") problems.push(`${name}: label clipped`);
    }
    return { problems, headerScroll: root.scrollWidth - root.clientWidth };
  });
  expect(report.problems).toEqual([]);
  expect(report.headerScroll).toBeLessThanOrEqual(1);
});

test("the Color theme select is in the Display panel, not the header; Escape closes the panel and focuses the button", async ({ page, app }) => {
  await page.goto(app.baseURL);
  const header = page.locator("header.nav");
  const button = header.getByRole("button", { name: "Display" });
  await expect(header.getByRole("combobox", { name: "Color theme" })).toHaveCount(0);
  await button.click();
  const select = header.getByRole("combobox", { name: "Color theme" });
  await expect(select).toBeVisible();
  await select.selectOption("dark");
  await expect(select).toBeVisible();
  await select.focus();
  await page.keyboard.press("Escape");
  await expect(select).toHaveCount(0);
  await expect(button).toBeFocused();
});
