// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// The standalone-app images of docs/UserGuide.md, docs/standalone-app.md and the
// README (landing page, Learn, Analyze, config, system prompt, audit), over the
// demo fixture home at the fixed clock, light theme, sample data only.
//   npm run build --workspace=packages/web
//   npx tsx packages/web/e2e/support/guide-screenshots.mts [outDir] [shot-name ...]
// outDir defaults to docs/images; no names means all 20. Env: SCALE=2 for 2x pixels.
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";
import { FIXTURE_NOW } from "./fixture-clock.ts";
import { AUDIT_READ_SESSION_TITLE } from "./fixture-home.mts";
import { GUIDE_SESSION, writeCopilotSettings, writeGuideSystemPrompt, type CopilotSettingsState } from "./guide-home.mts";
import { GUIDE_SHOTS, selectGuideShots, type GuideShot } from "./guide-shots.ts";
import { startScreenshotServer, type ScreenshotServer } from "./screenshot-server.mts";

const webDir = path.resolve(import.meta.dirname, "../..");
const [outArg, ...requested] = process.argv.slice(2);
const outDir = path.resolve(outArg ?? path.join(webDir, "../../docs/images"));
const scale = Number(process.env.SCALE ?? 1);
mkdirSync(outDir, { recursive: true });

interface Shoot {
  shot: GuideShot;
  page: Page;
  server: ScreenshotServer;
  save(options?: { clip?: Locator[]; pad?: number; fullPage?: boolean }): Promise<void>;
}

type Mode = "Learn" | "Analyze";

// Each shot gets a fresh context: no stored "Dismiss", no remembered mode.
async function openApp(browser: Browser, server: ScreenshotServer, shot: GuideShot, entry: Entry): Promise<{ context: BrowserContext; page: Page }> {
  const { mode, settings = "ready", emptyList } = entry;
  writeCopilotSettings(server.home, settings);
  const context = await browser.newContext({ viewport: { width: shot.width, height: shot.height }, deviceScaleFactor: scale, colorScheme: "light", reducedMotion: "reduce" });
  const page = await context.newPage();
  if (emptyList) await page.route(`**${emptyList}`, (route) => route.fulfill({ json: [] }));
  await page.clock.setFixedTime(new Date(FIXTURE_NOW));
  await page.goto(`http://127.0.0.1:${server.port}/`);
  await page.getByRole("button", { name: "Display" }).waitFor();
  if (mode === "Analyze") await page.getByText("Analyze", { exact: true }).click();
  if (!emptyList) await page.getByRole("button", { name: mode === "Analyze" ? GUIDE_SESSION.title : /^Cache Basics/ }).waitFor();
  return { context, page };
}

// The union of the locators' boxes, with `pad` px around it, for the clipped images.
async function unionClip(locators: Locator[], pad: number) {
  const boxes = await Promise.all(locators.map((locator) => locator.boundingBox()));
  const found = boxes.filter((box): box is NonNullable<typeof box> => box !== null);
  if (found.length !== locators.length) throw new Error("a clipped element is not on the page");
  const left = Math.max(0, Math.min(...found.map((box) => box.x)) - pad);
  const top = Math.max(0, Math.min(...found.map((box) => box.y)) - pad);
  const right = Math.max(...found.map((box) => box.x + box.width)) + pad;
  const bottom = Math.max(...found.map((box) => box.y + box.height)) + pad;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

async function save(page: Page, shot: GuideShot, options: { clip?: Locator[]; pad?: number; fullPage?: boolean } = {}): Promise<void> {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  const file = path.join(outDir, `${shot.name}.png`);
  if (options.clip) await page.screenshot({ path: file, clip: await unionClip(options.clip, options.pad ?? 4) });
  else await page.screenshot({ path: file, fullPage: options.fullPage ?? false });
  console.log(file);
}

const AUDIT_SESSION_TITLE = AUDIT_READ_SESSION_TITLE;
const rightColumn = (page: Page) => page.getByRole("tablist", { name: "Right column views" }).locator("xpath=..");

async function openGuideSession(page: Page): Promise<void> {
  await page.getByRole("button", { name: GUIDE_SESSION.title }).click();
  await page.getByRole("heading", { name: GUIDE_SESSION.title }).waitFor();
}

async function checkSessions(page: Page, titles: string[]): Promise<void> {
  for (const title of titles) await page.getByRole("button", { name: title }).locator("xpath=..").getByRole("checkbox").check();
}

// Each taker sets one state up and calls save(); the shot's mode and settings come from its entry.
interface Entry {
  mode: Mode;
  settings?: CopilotSettingsState;
  // An API path whose answer the page gets as an empty list.
  emptyList?: string;
  take(shoot: Shoot): Promise<void>;
}

const learnTable = (page: Page) => page.getByRole("table").first();

const ENTRIES: Record<string, Entry> = {
  "landing-page": { mode: "Learn", settings: "retention-warning", take: async ({ page, save }) => { await page.getByRole("alert").waitFor(); await save(); } },
  "learn-scenario": {
    mode: "Learn",
    take: async ({ page, save }) => {
      await page.getByRole("button", { name: /^Cache Basics/ }).click();
      await learnTable(page).waitFor();
      await save();
    },
  },
  "guide-trigger-tag": {
    mode: "Learn",
    take: async ({ page, save }) => {
      await page.getByRole("button", { name: /^Context Compaction/ }).click();
      await page.getByText("compaction", { exact: true }).last().waitFor();
      await save();
    },
  },
  "guide-scrubber": {
    mode: "Learn",
    take: async ({ page, save }) => {
      await page.getByRole("button", { name: /^Cache Basics/ }).click();
      await learnTable(page).waitFor();
      await page.locator("tbody tr").nth(3).click();
      await page.getByText(/Turn 4 of 8/).waitFor();
      await save();
    },
  },
  "guide-search": {
    mode: "Learn",
    take: async ({ page, save }) => {
      await page.locator("input[placeholder^=Search]").fill("compaction");
      await save();
    },
  },
  "guide-advice-trigger-bar": {
    mode: "Analyze",
    take: async ({ page, save }) => {
      await checkSessions(page, [GUIDE_SESSION.title, "Fix the bug"]);
      await page.getByRole("button", { name: "Export advice" }).waitFor();
      await save();
    },
  },
  "guide-advice-export-dialog": {
    mode: "Analyze",
    take: async ({ page, save }) => {
      await checkSessions(page, [GUIDE_SESSION.title, "Fix the bug"]);
      await page.getByRole("button", { name: "Export advice" }).click();
      await page.getByRole("dialog").waitFor();
      await page.getByRole("dialog").getByRole("button", { name: /preview/i }).click();
      await page.getByRole("dialog").getByText("```json").waitFor();
      await save();
    },
  },
  "guide-analyze-provider-select": {
    mode: "Analyze",
    take: async ({ page, save }) => { await save({ clip: [page.locator("header")], pad: 0 }); },
  },
  "guide-config-banner": {
    mode: "Learn",
    settings: "retention-warning",
    take: async ({ page, save }) => { await save({ clip: [page.getByRole("alert")], pad: 2 }); },
  },
  "guide-config-ok": {
    mode: "Learn",
    take: async ({ page, save }) => { await save({ clip: [page.getByText(/^Config ✓/)], pad: 8 }); },
  },
  "guide-analyze-table": {
    mode: "Analyze",
    take: async ({ page, save }) => {
      await openGuideSession(page);
      await save({ clip: [page.getByRole("table").first()], pad: 2 });
    },
  },
  "analyze-tabs": {
    mode: "Analyze",
    take: async ({ page, save }) => { await save({ clip: [rightColumn(page), page.getByText("No turn selected.")], pad: 4 }); },
  },
  "guide-analyze-explanation": {
    mode: "Analyze",
    take: async ({ page, save }) => {
      await openGuideSession(page);
      await page.getByText(/Tool calls this turn/i).waitFor();
      await save({ clip: [rightColumn(page)], pad: 4 });
    },
  },
  "guide-analyze-systemprompt": {
    mode: "Analyze",
    take: async ({ page, save }) => {
      await openGuideSession(page);
      await page.getByRole("tab", { name: "System prompt" }).click();
      await page.getByRole("button", { name: /Open system prompt inspector/i }).waitFor();
      await save();
    },
  },
  "guide-analyze-tools": {
    mode: "Analyze",
    take: async ({ page, save }) => {
      await openGuideSession(page);
      await page.getByRole("tab", { name: "Tools" }).click();
      await page.getByText(/loaded vs\. used/i).waitFor();
      await save({ clip: [rightColumn(page)], pad: 4 });
    },
  },
  "guide-system-prompt-inspector": {
    mode: "Analyze",
    take: async ({ page, save }) => {
      await openGuideSession(page);
      await page.getByRole("tab", { name: "System prompt" }).click();
      await page.getByRole("button", { name: /Open system prompt inspector/i }).click();
      await page.getByText("Raw", { exact: true }).click();
      await page.getByRole("button", { name: "Preamble" }).first().click();
      await save();
    },
  },
  // The lists come back empty from the API: the real empty state, without a second fixture home.
  "guide-empty-learn": {
    mode: "Learn",
    emptyList: "/api/learn/scenarios",
    take: async ({ page, save }) => { await page.getByText("No bundled Learn scenarios found").waitFor(); await save(); },
  },
  "guide-empty-analyze": {
    mode: "Analyze",
    emptyList: "/api/sessions",
    take: async ({ page, save }) => { await page.getByText("No Copilot Chat sessions found yet").waitFor(); await save(); },
  },
  "audit-session": {
    mode: "Analyze",
    take: async ({ page, save }) => {
      await page.getByRole("button", { name: AUDIT_SESSION_TITLE }).click();
      await page.getByRole("tab", { name: "Tool audit" }).click();
      await page.getByText(/Tool calls/).first().waitFor();
      await save({ fullPage: true });
    },
  },
  "audit-all-sessions": {
    mode: "Analyze",
    take: async ({ page, save }) => {
      await page.getByRole("tab", { name: "All sessions" }).click();
      await page.getByText("Tool-call audit across sessions").waitFor();
      await save({ fullPage: true });
    },
  },
};

async function main(): Promise<void> {
  const shots = selectGuideShots(requested);
  const missing = GUIDE_SHOTS.filter((shot) => !(shot.name in ENTRIES));
  if (missing.length > 0) throw new Error(`No taker for ${missing.map((shot) => shot.name).join(", ")}`);
  const server = await startScreenshotServer({ demo: true, auditSessions: true });
  writeGuideSystemPrompt(server.home);
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const shot of shots) {
      const entry = ENTRIES[shot.name]!;
      const { context, page } = await openApp(browser, server, shot, entry);
      try {
        await entry.take({ shot, page, server, save: (options) => save(page, shot, options) });
      } catch (error) {
        process.exitCode = 1;
        console.error(`${shot.name}: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
    server.stop();
  }
}

await main();
