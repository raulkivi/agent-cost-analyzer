// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, openDashboard, test } from "../support/app-fixture.js";
import {
  STYLE_PROPERTIES,
  collectComputedStyles,
  diffStyles,
  packStyles,
  unpackStyles,
  type ElementStyles,
  type PackedStyles,
} from "../support/computed-style-snapshot.js";
import { AUDIT_READ_SESSION_TITLE } from "../support/fixture-home.mts";

// Ledger v2 phase 5, step 3 (docs/plans/ledger-v2/design-system/migration.md):
// the computed colors, font, corner radius and shadow of every element on the
// five key screens, in the light and dark Playwright projects, against a
// committed snapshot. The token steps rename and alias custom properties and
// must change nothing a user sees; a changed value fails here and names the
// element and the property.
//
// Regenerate after an intended visual change, and review the diff:
//   npm run build --workspace=packages/web
//   UPDATE_STYLE_SNAPSHOT=1 npm run test:e2e --workspace=packages/web -- specs/computed-styles.spec.ts
// (all four projects, so the modes are written together).

const SNAPSHOT_FILE = path.resolve(import.meta.dirname, "../snapshots/computed-styles.json");
const UPDATE = process.env.UPDATE_STYLE_SNAPSHOT === "1";

type Mode = "light" | "dark" | "paper" | "contrast";
// "<mode>/<screen>" to the packed styles of that screen in that mode.
interface Snapshot {
  properties: readonly string[];
  screens: Record<string, PackedStyles>;
}

function readSnapshot(): Snapshot {
  return existsSync(SNAPSHOT_FILE) ? (JSON.parse(readFileSync(SNAPSHOT_FILE, "utf8")) as Snapshot) : { properties: STYLE_PROPERTIES, screens: {} };
}

// One line per screen and mode, so a diff in review points at the screen.
function writeSnapshot(snapshot: Snapshot): void {
  const lines = Object.keys(snapshot.screens)
    .sort()
    .map((key) => `    ${JSON.stringify(key)}: ${JSON.stringify(snapshot.screens[key])}`);
  writeFileSync(SNAPSHOT_FILE, `{\n  "properties": ${JSON.stringify(STYLE_PROPERTIES)},\n  "screens": {\n${lines.join(",\n")}\n  }\n}\n`);
}

// Same state on every run: no animation frames in flight, fonts settled,
// the pointer parked away from any hover style.
async function settle(page: Page): Promise<void> {
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(1, 1);
}

async function check(page: Page, screen: string): Promise<void> {
  const mode = test.info().project.name as Mode;
  await expect(page.locator("html")).toHaveAttribute("data-color-mode", mode);
  await settle(page);
  const actual: ElementStyles = await collectComputedStyles(page);
  const key = `${mode}/${screen}`;
  const snapshot = readSnapshot();
  if (UPDATE) {
    writeSnapshot({ properties: STYLE_PROPERTIES, screens: { ...snapshot.screens, [key]: packStyles(actual) } });
    return;
  }
  const stored = snapshot.screens[key];
  expect(stored, `${key} has no snapshot; regenerate with UPDATE_STYLE_SNAPSHOT=1`).toBeDefined();
  expect(snapshot.properties).toEqual(STYLE_PROPERTIES);
  const differences = diffStyles(unpackStyles(stored!), actual);
  expect(differences.slice(0, 40), `${key}: ${differences.length} computed-style differences`).toEqual([]);
}

async function openSession(page: Page, baseURL: string, title: string | RegExp): Promise<void> {
  await page.goto(baseURL);
  await page.getByText("Analyze", { exact: true }).click();
  await page.getByRole("button", { name: title }).click();
}

test.use({ viewport: { width: 1440, height: 900 } });

test("dashboard overview", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  await expect(page.locator(".stat-tile").first()).toBeVisible();
  await expect(page.getByRole("table", { name: "Most expensive sessions" }).locator("tbody tr").first()).toBeVisible();
  await check(page, "dashboard-overview");
});

test("session turns with the scrubber", async ({ page, app }) => {
  await openSession(page, app.baseURL, /Fix the bug/);
  await expect(page.getByRole("slider")).toBeVisible();
  await expect(page.locator(".table-scroll tbody tr")).toHaveCount(2);
  await check(page, "session-turns");
});

test("turn inspector with the payload viewer", async ({ page, app }) => {
  await openSession(page, app.baseURL, /Fix the bug/);
  await page.getByRole("button", { name: "Inspect request/response" }).click();
  await expect(page.getByText("Turn detail loaded.")).toBeAttached();
  await expect(page.locator(".payload-pre").first()).toBeVisible();
  await check(page, "turn-inspector");
});

test.describe("session tool audit", () => {
  test.use({ auditSessions: true });

  test("calls, runs and failures", async ({ page, app }) => {
    await openSession(page, app.baseURL, AUDIT_READ_SESSION_TITLE);
    await expect(page.getByRole("heading", { name: AUDIT_READ_SESSION_TITLE })).toBeVisible();
    await page.getByRole("tab", { name: "Tool audit", exact: true }).click();
    await expect(page.getByRole("table", { name: "Tool calls" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Subagent runs" })).toBeVisible();
    await check(page, "tool-audit");
  });
});

test("settings dialog", async ({ page, app }) => {
  await openDashboard(page, app.baseURL);
  await page.getByRole("button", { name: "Set monthly allowance" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Monthly allowance (AI Credits)")).toBeFocused();
  await check(page, "settings");
});
