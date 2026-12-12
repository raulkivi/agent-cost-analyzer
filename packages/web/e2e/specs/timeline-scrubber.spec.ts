// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Page } from "@playwright/test";
import { expect, test } from "../support/app-fixture.js";

// Ledger v2 step 10, TimelineScrubber (owner decisions 2026-12-12): the
// timeline is a strip of one column per turn, its height the turn's cost on
// the session's one basis, and the strip is the one slider. The fixture's
// "Fix the bug" session has two turns with known AI Credits; the specs that
// need an unknown turn or a long session change its API answer in the page.
test.use({ viewport: { width: 1440, height: 900 } });

const FIX_THE_BUG = "1c7604a0-1488-4b5d-880a-f80fd693475e";

type Json = Record<string, unknown>;

// Rewrites the session's turns as the server sent them.
async function rewriteSession(page: Page, rewrite: (turns: Json[]) => Json[]): Promise<void> {
  await page.route(`**/api/sessions/${FIX_THE_BUG}`, async (route) => {
    const response = await route.fetch();
    const session = (await response.json()) as Json & { turns: Json[] };
    const turns = rewrite(session.turns).map((turn, index) => ({ ...turn, index }));
    await route.fulfill({ response, json: { ...session, turns, turnCount: turns.length } });
  });
}

async function openSession(page: Page, baseURL: string): Promise<void> {
  await page.goto(`${baseURL}/#/analyze/session/${FIX_THE_BUG}`);
  await expect(page.getByRole("slider", { name: "Timeline" })).toBeVisible();
}

const slider = (page: Page) => page.getByRole("slider", { name: "Timeline" });
const columns = (page: Page) => page.locator(".scrubber-turn");
const selectedRow = (page: Page) => page.locator('.table-scroll tbody tr[aria-selected="true"]');

test("one slider spans the turns, and the head names the cost's unit", async ({ page, app }) => {
  await openSession(page, app.baseURL);
  expect(await page.getByRole("slider").count()).toBe(1);
  await expect(slider(page)).toHaveAttribute("aria-valuemin", "1");
  await expect(slider(page)).toHaveAttribute("aria-valuemax", "2");
  await expect(slider(page)).toHaveAttribute("aria-valuenow", "1");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "Turn 1 of 2: 7.34 AI Credits");
  await expect(page.locator(".scrubber-position")).toHaveText("Turn 1 of 2 · 7.34 AI Credits");
  await expect(columns(page)).toHaveCount(2);
  // Columns are not tab stops: only the strip itself is.
  expect(await page.locator(".scrubber-turn[tabindex]").count()).toBe(0);
});

test("the strip is 32px tall and the most expensive turn fills it", async ({ page, app }) => {
  await openSession(page, app.baseURL);
  const track = await page.locator(".scrubber-track").evaluate((element) => ({
    height: element.getBoundingClientRect().height,
    border: getComputedStyle(element).borderBottomWidth,
  }));
  // 32px of columns over a 1px baseline.
  expect(track.height).toBe(33);
  expect(track.border).toBe("1px");
  const heights = await columns(page).evaluateAll((all) => all.map((column) => column.getBoundingClientRect().height));
  expect(heights[0]).toBe(32);
  expect(heights[1]).toBe(Math.round((2.30782 / 7.33953) * 32));
});

test("arrow keys move a turn, Home and End jump, and the table follows", async ({ page, app }) => {
  await openSession(page, app.baseURL);
  await slider(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider(page)).toHaveAttribute("aria-valuenow", "2");
  await expect(selectedRow(page).locator("td").first()).toHaveText(/^1/);
  await page.keyboard.press("ArrowLeft");
  await expect(slider(page)).toHaveAttribute("aria-valuenow", "1");
  await page.keyboard.press("End");
  await expect(slider(page)).toHaveAttribute("aria-valuenow", "2");
  await page.keyboard.press("Home");
  await expect(slider(page)).toHaveAttribute("aria-valuenow", "1");
  await expect(slider(page)).toBeFocused();
});

test("Previous and Next move a turn and are disabled at the ends", async ({ page, app }) => {
  await openSession(page, app.baseURL);
  const previous = page.locator(".scrubber-nav").getByRole("button", { name: "Previous" });
  const next = page.locator(".scrubber-nav").getByRole("button", { name: "Next" });
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(slider(page)).toHaveAttribute("aria-valuenow", "2");
  await expect(next).toBeDisabled();
  await previous.click();
  await expect(slider(page)).toHaveAttribute("aria-valuenow", "1");
});

test("a click on a column selects its turn", async ({ page, app }) => {
  await openSession(page, app.baseURL);
  await columns(page).nth(1).click();
  await expect(slider(page)).toHaveAttribute("aria-valuenow", "2");
  await expect(page).toHaveURL(/\/turn\/1$/);
  await expect(columns(page).nth(1)).toHaveAttribute("aria-current", "true");
});

test("the current turn wears the focus-style ring", async ({ page, app }) => {
  await openSession(page, app.baseURL);
  const styles = await columns(page).evaluateAll((all) =>
    all.map((column) => {
      const style = getComputedStyle(column);
      return { outline: `${style.outlineStyle} ${style.outlineWidth}`, offset: style.outlineOffset };
    }),
  );
  expect(styles[0]).toEqual({ outline: "solid 2px", offset: "2px" });
  expect(styles[1]!.outline).not.toContain("solid");
});

test("an unknown turn is hatched at half height, never zero", async ({ page, app }) => {
  await rewriteSession(page, (turns) => [
    turns[0]!,
    { ...turns[1]!, usage: { ...(turns[1]!.usage as Json), costAiCredits: { known: false, reason: "The log records no cost for this turn." } } },
  ]);
  await openSession(page, app.baseURL);
  const unknown = columns(page).nth(1);
  await expect(unknown).toHaveClass(/is-unknown/);
  await expect(unknown).toHaveAttribute("title", "Turn 2: cost unknown");
  const look = await unknown.evaluate((element) => ({ height: element.getBoundingClientRect().height, image: getComputedStyle(element).backgroundImage }));
  expect(look.height).toBe(16);
  expect(look.image).toContain("repeating-linear-gradient");
  await slider(page).focus();
  await page.keyboard.press("End");
  await expect(page.locator(".scrubber-position")).toHaveText("Turn 2 of 2 · cost unknown");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "Turn 2 of 2: cost unknown");
});

test("a long session keeps every turn on the strip without scrolling", async ({ page, app }) => {
  const COUNT = 1500;
  await rewriteSession(page, (turns) => Array.from({ length: COUNT }, (_, index) => turns[index % turns.length]!));
  await openSession(page, app.baseURL);
  await expect(slider(page)).toHaveAttribute("aria-valuemax", String(COUNT));
  const strip = await page.locator(".scrubber-track").evaluate((element) => ({
    width: element.clientWidth,
    scrollWidth: element.scrollWidth,
    columns: element.children.length,
    tight: element.classList.contains("scrubber-track--tight"),
  }));
  expect(strip.tight).toBe(true);
  expect(strip.scrollWidth).toBeLessThanOrEqual(strip.width);
  expect(strip.columns).toBeLessThanOrEqual(strip.width);
  expect(strip.columns).toBeGreaterThan(0);
  await slider(page).focus();
  await page.keyboard.press("End");
  await expect(slider(page)).toHaveAttribute("aria-valuenow", String(COUNT));
});

test.describe("at 768px", () => {
  test.use({ viewport: { width: 768, height: 900 } });

  // The page itself is wider than 768px already (the header's controls reach
  // about 1000px, as on main); the strip must not add to it.
  test("the strip stays inside the viewport and never scrolls", async ({ page, app }) => {
    await openSession(page, app.baseURL);
    const box = await page.locator(".scrubber").evaluate((element) => ({
      right: element.getBoundingClientRect().right,
      scroll: [element.scrollWidth, element.clientWidth],
      track: [element.querySelector(".scrubber-track")!.scrollWidth, element.querySelector(".scrubber-track")!.clientWidth],
    }));
    expect(box.right).toBeLessThanOrEqual(768);
    expect(box.scroll[0]).toBeLessThanOrEqual(box.scroll[1]!);
    expect(box.track[0]).toBeLessThanOrEqual(box.track[1]!);
  });
});
