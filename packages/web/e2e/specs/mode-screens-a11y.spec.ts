// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Page } from "@playwright/test";
import { axeViolations } from "../support/axe.js";
import { expect, openDashboard, test } from "../support/app-fixture.js";
import { AUDIT_READ_SESSION_TITLE } from "../support/fixture-home.mts";

// Ledger v2 phase 5 step 5a (docs/plans/ledger-v2/design-system/migration.md):
// axe, color contrast included, on the main screens in every color mode. The
// four Playwright projects run it, so Light, Dark, Paper and High contrast
// (Auto under prefers-contrast: more) are all measured in a real browser.
// A failure is fixed in the stylesheet, not by dropping a rule. The one
// exclusion is the session list, as in the tool-audit spec: its rows' accessible
// names do not contain their visible text (label-content-name-mismatch) and its
// checkboxes are under 24px (target-size), the same in every mode and nothing to
// do with color. Its color-contrast is still checked, on its own.
test.use({ viewport: { width: 1440, height: 900 } });

const SESSION_LIST = 'ul[aria-label="Sessions"]';
const WITHOUT_LIST = { exclude: [SESSION_LIST] };

// The whole page except the session list, then the list's colors.
async function expectNoViolations(page: Page): Promise<void> {
  expect(await axeViolations(page, WITHOUT_LIST)).toEqual([]);
  expect(await axeViolations(page, { only: ["color-contrast"] })).toEqual([]);
}

const MODE_BY_PROJECT: Record<string, string> = { light: "light", dark: "dark", paper: "paper", contrast: "contrast" };

async function expectMode(page: Page): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("data-color-mode", MODE_BY_PROJECT[test.info().project.name]!);
}

async function openSession(page: Page, baseURL: string, title: string | RegExp): Promise<void> {
  await page.goto(baseURL);
  await page.getByText("Analyze", { exact: true }).click();
  await page.getByRole("button", { name: title }).click();
}

test("session list", async ({ page, app }) => {
  await page.goto(app.baseURL);
  await page.getByText("Analyze", { exact: true }).click();
  await expect(page.getByRole("button", { name: /Fix the bug/ })).toBeVisible();
  await expectMode(page);
  await expectNoViolations(page);
});

test("session turns with the scrubber", async ({ page, app }) => {
  await openSession(page, app.baseURL, /Fix the bug/);
  await expect(page.getByRole("slider")).toBeVisible();
  await expectMode(page);
  await expectNoViolations(page);
});

test("turn inspector with the payload viewer", async ({ page, app }) => {
  await openSession(page, app.baseURL, /Fix the bug/);
  await page.getByRole("button", { name: "Inspect request/response" }).click();
  await expect(page.locator(".payload-pre").first()).toBeVisible();
  await expectNoViolations(page);
});

test.describe("tool audit", () => {
  test.use({ auditSessions: true });

  test("calls, runs and failures", async ({ page, app }) => {
    await openSession(page, app.baseURL, AUDIT_READ_SESSION_TITLE);
    await page.locator("label.seg-opt", { hasText: "Tool audit" }).click();
    await expect(page.getByRole("table", { name: "Tool calls" })).toBeVisible();
    await expectMode(page);
    await expectNoViolations(page);
  });
});

test("system prompt inspector", async ({ page, app }) => {
  // The fixture's pi sessions offer the inspector (a VS Code session has no
  // captured prompt in it).
  await page.goto(app.baseURL);
  await page.getByText("Analyze", { exact: true }).click();
  const switched = page.waitForResponse((response) => response.url().endsWith("/api/log-providers/active") && response.ok());
  await page.getByRole("combobox", { name: "Log provider" }).selectOption("pi-agent");
  await switched;
  await page.getByRole("list", { name: "Sessions" }).getByRole("button").first().click();
  await page.locator("label.seg-opt", { hasText: "System prompt" }).click();
  await page.getByRole("button", { name: "Open system prompt inspector" }).click();
  // The fixture holds no captured prompt, so the inspector shows its "couldn't
  // load" alert state (the alert colors are among the stand-ins to measure).
  await expect(page.getByRole("heading", { name: "System prompt inspector" })).toBeVisible();
  await expect(page.getByRole("alert")).toBeVisible();
  await expectMode(page);
  await expectNoViolations(page);
});

test("dashboard", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  await expect(page.locator(".stat-tile").first()).toBeVisible();
  await expectMode(page);
  await expectNoViolations(page);
});

test("config: the settings dialog", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  await page.getByRole("button", { name: "Set monthly allowance" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expectMode(page);
  await expectNoViolations(page);
});
