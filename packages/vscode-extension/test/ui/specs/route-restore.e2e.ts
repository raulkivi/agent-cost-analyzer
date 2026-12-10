// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 task 2.3 (docs/plans/ledger-v2/route-grammar.md §7, §11): the
// panel's page is destroyed whenever the panel is hidden, so the web app keeps
// its last route in the webview's state and restores it, and the commands
// that imply a view navigate through the route. Driven in a real VS Code.
import { browser, expect } from "@wdio/globals";
import { COMMAND_IDS } from "../../../src/commands/command-ids.js";
import { AnalyzerPanel } from "../support/analyzer-panel.js";
import { SidebarViews } from "../support/sidebar-views.js";
import { parseUiFixture, UI_FIXTURE_ENV } from "../support/ui-fixture-env.mts";
import { wdioVscodeHost as host } from "../support/vscode-host.js";

const fixture = parseUiFixture(process.env[UI_FIXTURE_ENV]);
const panel = new AnalyzerPanel(host);
const sidebar = new SidebarViews();
const WAIT_MS = 30_000;
const TURN = 5;
const SCENARIO = "Cache Basics: An 8-Turn Session";

// Another editor tab takes the panel's place: VS Code destroys the hidden
// panel's page (retainContextWhenHidden is off) and rebuilds it when shown.
async function hidePanel(): Promise<void> {
  await host.command("workbench.action.files.newUntitledFile");
  await browser.waitUntil(
    async () => {
      const workbench = await browser.getWorkbench();
      const [webview] = await workbench.getAllWebviews();
      return webview === undefined || !(await webview.elem.isDisplayed());
    },
    { timeout: WAIT_MS, timeoutMsg: "the panel's webview stayed visible" },
  );
}

async function waitForWebview(): Promise<void> {
  await browser.waitUntil(async () => (await (await browser.getWorkbench()).getAllWebviews()).length > 0, { timeout: WAIT_MS, timeoutMsg: "the panel's webview did not open" });
}

suite("Panel restores its route (Ledger v2 task 2.3)", () => {
  setup(async () => {
    await host.waitForExtension();
    await panel.reset();
  });

  test("a hidden panel shows the same session and turn when it is shown again", async () => {
    await panel.openSession(fixture.largeSessionId);
    await panel.inside(async (view) => {
      await view.waitForTurnRows(fixture.largeSessionTurns);
      await view.selectTurn(TURN);
      await browser.waitUntil(async () => (await view.selectedTurnIndex()) === TURN, { timeout: WAIT_MS, timeoutMsg: "the turn was not selected" });
    });

    await hidePanel();
    // The status bar's command and the Command Palette's: reveal what is open.
    await host.command(COMMAND_IDS.open);
    await waitForWebview();

    await panel.inside(async (view) => {
      await view.waitForTurnRows(fixture.largeSessionTurns);
      await browser.waitUntil(async () => (await view.selectedTurnIndex()) === TURN, { timeout: WAIT_MS, timeoutMsg: "the turn was not restored" });
      expect(await view.mode()).toBe("analyze");
    });
  });

  test("Open Learn mode shows Learn from whatever view was stored", async () => {
    await panel.openSession(fixture.usageSessionId);
    await panel.inside((view) => view.waitForText(fixture.usageSessionTitle));

    await host.command(COMMAND_IDS.openLearnMode);
    await waitForWebview();
    await panel.inside(async (view) => {
      await browser.waitUntil(async () => (await view.mode()) === "learn", { timeout: WAIT_MS, timeoutMsg: "the panel did not switch to Learn" });
    });

    // Hidden while in Analyze, then the command: the rebuilt page restores
    // Analyze first and the held event moves it to Learn.
    await panel.openSession(fixture.usageSessionId);
    await panel.inside((view) => view.waitForText(fixture.usageSessionTitle));
    await hidePanel();
    await host.command(COMMAND_IDS.openLearnMode);
    await waitForWebview();
    await panel.inside(async (view) => {
      await browser.waitUntil(async () => (await view.mode()) === "learn", { timeout: WAIT_MS, timeoutMsg: "the rebuilt panel did not switch to Learn" });
    });
  });

  test("Open Learn mode leaves a Learn scenario that is already open", async () => {
    await panel.openScenario("cache-basics");
    await panel.inside((view) => view.waitForText(SCENARIO));

    await host.command(COMMAND_IDS.openLearnMode);
    await waitForWebview();
    await panel.inside(async (view) => {
      await browser.pause(1000);
      expect(await view.mode()).toBe("learn");
      expect(await view.hasText(SCENARIO)).toBe(true);
    });
  });

  test("a session picked in the side bar opens, also when another view was stored", async () => {
    await panel.openSession(fixture.largeSessionId);
    await panel.inside((view) => view.waitForTurnRows(fixture.largeSessionTurns));
    await hidePanel();

    await sidebar.select("sessions", fixture.usageSessionTitle);
    await waitForWebview();
    await panel.inside(async (view) => {
      await view.waitForText(fixture.usageSessionTitle);
      expect(await view.mode()).toBe("analyze");
    });
  });
});
