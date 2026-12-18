// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { test as base, expect, type Page } from "@playwright/test";
import { FIXTURE_NOW } from "./fixture-clock.js";

// Phase 15 step 15.9 (plan §12.4.1): each scenario gets the real server
// (support/serve.mts, through tsx) over a fresh seeded fixture home: a new
// temporary HOME, so the projects file and settings start clean and nothing
// on this machine is read. The server's clock and the page's clock are both
// fixed at FIXTURE_NOW, so "last 90 days" is the same on every run.

// MS8: the allowance a test starts with in the fixture's settings.json; null
// (the default) is not set, as most specs expect. `allowanceSessions` adds the
// Copilot sessions inside the fixed clock's period (fixture-home.mts);
// `auditSessions` adds the step 10.20 subagent audit sessions;
// `claudeSubagentSessions` adds the step CS13 Claude Code sessions with runs.
export type AllowanceSeed = { aiCredits: number; resetDay: number; warnAtPercent: number } | null;

const webDir = path.resolve(import.meta.dirname, "../..");
const tsx = path.resolve(webDir, "../../node_modules/.bin/tsx");

// Variables that would point a provider or the app's settings outside the
// fixture home.
const OUTSIDE_HOME = ["XDG_CONFIG_HOME", "APPDATA", "COPILOT_HOME", "CLAUDE_CONFIG_DIR", "PI_CODING_AGENT_DIR"];

async function startServer(home: string, noProjects: boolean, allowance: AllowanceSeed, allowanceSessions: boolean, auditSessions: boolean, claudeSubagentSessions: boolean, betweenTurnsSession: boolean, demo: boolean): Promise<{ baseURL: string; child: ChildProcess }> {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home, AGENT_COST_ANALYZER_NOW: FIXTURE_NOW, ...(noProjects ? { AGENT_COST_E2E_NO_PROJECTS: "1" } : {}), ...(allowance ? { AGENT_COST_E2E_ALLOWANCE: JSON.stringify(allowance) } : {}), ...(allowanceSessions ? { AGENT_COST_E2E_ALLOWANCE_SESSIONS: "1" } : {}), ...(auditSessions ? { AGENT_COST_E2E_AUDIT_SESSIONS: "1" } : {}), ...(claudeSubagentSessions ? { AGENT_COST_E2E_CLAUDE_SUBAGENT_SESSIONS: "1" } : {}), ...(betweenTurnsSession ? { AGENT_COST_E2E_BETWEEN_TURNS: "1" } : {}), ...(demo ? { AGENT_COST_E2E_DEMO: "1" } : {}) };
  for (const name of OUTSIDE_HOME) delete env[name];
  const child = spawn(tsx, ["e2e/support/serve.mts"], { cwd: webDir, env, stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  child.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  const port = await new Promise<number>((resolve, reject) => {
    const lines = createInterface({ input: child.stdout! });
    lines.on("line", (line) => {
      const parsed = (() => {
        try {
          return JSON.parse(line) as { port?: number };
        } catch {
          return {};
        }
      })();
      if (parsed.port) resolve(parsed.port);
    });
    child.on("exit", (code) => reject(new Error(`The e2e server exited (${code}) before listening:\n${stderr}`)));
  });
  return { baseURL: `http://127.0.0.1:${port}`, child };
}

// Step 15.11: `home` and `appSettingsDir` let a scenario change files the
// way a user would (a late log, a price-book update); `noProjects` starts
// with no projects file (S1).
export const test = base.extend<{ themeChoice: string | null; noProjects: boolean; allowance: AllowanceSeed; allowanceSessions: boolean; auditSessions: boolean; claudeSubagentSessions: boolean; betweenTurnsSession: boolean; demo: boolean; app: { baseURL: string; home: string; appSettingsDir: string } }>({
  // The theme setting stored before the page loads (a value of aca.colorMode,
  // such as "paper"); null leaves it on Auto. The Paper project sets it.
  themeChoice: [null, { option: true }],
  noProjects: [false, { option: true }],
  allowance: [null, { option: true }],
  allowanceSessions: [false, { option: true }],
  auditSessions: [false, { option: true }],
  claudeSubagentSessions: [false, { option: true }],
  betweenTurnsSession: [false, { option: true }],
  // DR1: the demo variant of the fixture home (realistic model names, the unused-tools and local-model
  // sessions of demo-fixture-home.mts). The scenes set it; no spec does, so their figures stay put.
  demo: [false, { option: true }],
  app: async ({ noProjects, allowance, allowanceSessions, auditSessions, claudeSubagentSessions, betweenTurnsSession, demo }, use) => {
    const home = mkdtempSync(path.join(os.tmpdir(), "aca-e2e-"));
    const { baseURL, child } = await startServer(home, noProjects, allowance, allowanceSessions, auditSessions, claudeSubagentSessions, betweenTurnsSession, demo);
    try {
      await use({ baseURL, home, appSettingsDir: path.join(home, ".config", "agent-cost-analyzer") });
    } finally {
      child.kill("SIGTERM");
      rmSync(home, { recursive: true, force: true });
    }
  },
  page: async ({ page, themeChoice }, use) => {
    await page.clock.setFixedTime(new Date(FIXTURE_NOW));
    if (themeChoice !== null) await page.addInitScript((choice) => {
      try {
        window.localStorage.setItem("aca.colorMode", choice);
      } catch {
        // about:blank and other opaque origins have no storage.
      }
    }, themeChoice);
    await use(page);
  },
});

export { expect };

// Opens the standalone app's Analyze-mode Dashboard and waits for the data.
// The "Color theme" select lives in the header's Display panel: opens the
// panel if it is closed (it stays open while a setting changes) and returns
// the select.
export async function themeSelect(page: Page) {
  const button = page.getByRole("button", { name: "Display" });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  return page.getByRole("combobox", { name: "Color theme" });
}

// It starts from Learn's own URL: the bare address would restore the last
// view (route-grammar.md §7), such as a Dashboard tab left open before a reload.
export async function openDashboard(page: Page, baseURL: string): Promise<void> {
  await page.goto(`${baseURL}/#/learn`);
  await page.getByText("Analyze", { exact: true }).click();
  const view = page.getByRole("combobox", { name: /^view$/i });
  if (await view.isVisible().catch(() => false)) await view.selectOption({ label: "Dashboard" });
  else await page.getByRole("tab", { name: "Dashboard", exact: true }).click();
  await expect(page.getByRole("group", { name: "AI Credits", exact: true })).toBeVisible();
}

// The segmented controls' radios are visually hidden; click their labels.
export async function chooseOption(page: Page, group: string, option: string): Promise<void> {
  await page.getByRole("radiogroup", { name: group }).locator("label.seg-opt", { hasText: option }).click();
}

// The Dashboard's view row is tabs (the center views are a tablist too): scope to its own tablist.
export async function chooseDashboardView(page: Page, view: string): Promise<void> {
  await page.getByRole("tablist", { name: "Dashboard views" }).getByRole("tab", { name: view, exact: true }).click();
}

export async function selectListValue(page: Page, listBox: string, value: RegExp, additive = false): Promise<void> {
  await page
    .getByRole("listbox", { name: listBox })
    .getByRole("option", { name: value })
    .click({ modifiers: additive ? ["ControlOrMeta"] : [] });
}
