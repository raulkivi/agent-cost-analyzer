// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 task 2.4 (docs/plans/ledger-v2/route-grammar.md §7, §11): the
// webview has no browser Back, so the panel's header has a Back button that
// steps through the in-app history. Driven in a real VS Code.
import { browser, expect } from "@wdio/globals";
import { AnalyzerPanel, type PanelView } from "../support/analyzer-panel.js";
import { parseUiFixture, UI_FIXTURE_ENV } from "../support/ui-fixture-env.mts";
import { wdioVscodeHost as host } from "../support/vscode-host.js";
import { COMMAND_IDS } from "../../../src/commands/command-ids.js";

const fixture = parseUiFixture(process.env[UI_FIXTURE_ENV]);
const panel = new AnalyzerPanel(host);
const WAIT_MS = 30_000;

async function waitForBack(view: PanelView, state: "disabled" | "enabled"): Promise<void> {
  await browser.waitUntil(async () => (await view.backButtonState()) === state, { timeout: WAIT_MS, timeoutMsg: `the Back button did not become ${state}` });
}

async function waitForWebview(): Promise<void> {
  await browser.waitUntil(async () => (await (await browser.getWorkbench()).getAllWebviews()).length > 0, { timeout: WAIT_MS, timeoutMsg: "the panel's webview did not open" });
}

suite("Panel Back button (Ledger v2 task 2.4)", () => {
  setup(async () => {
    await host.waitForExtension();
    await panel.reset();
  });

  test("steps back through Learn, Analyze, a session and a turn, and is disabled at the start", async () => {
    await panel.openDashboard();
    await panel.inside(async (view) => {
      expect(await view.mode()).toBe("learn");
      await waitForBack(view, "disabled");
      await view.chooseOption("Analyze");
      await waitForBack(view, "enabled");
    });
    await host.command(COMMAND_IDS.openSession, fixture.largeSessionId);
    await panel.inside(async (view) => {
      await view.waitForTurnRows(fixture.largeSessionTurns);
      await view.selectTurn(3);
      await browser.waitUntil(async () => (await view.selectedTurnIndex()) === 3, { timeout: WAIT_MS });

      // The session entry, turn 3 included, is one step: Back leaves it.
      await view.clickBack();
      await browser.waitUntil(async () => (await view.turnRowCount()) === 0 && (await view.mode()) === "analyze", { timeout: WAIT_MS, timeoutMsg: "Back did not return to the Analyze list" });
      await waitForBack(view, "enabled");

      await view.clickBack();
      await browser.waitUntil(async () => (await view.mode()) === "learn", { timeout: WAIT_MS, timeoutMsg: "Back did not return to Learn" });
      await waitForBack(view, "disabled");
      // A screenshot of the header for the report, outside the repository.
      if (process.env.AICA_BACK_SHOT) await browser.saveScreenshot(process.env.AICA_BACK_SHOT);
    });
  });

  test("is disabled after the panel is hidden and shown again, until the user navigates", async () => {
    await panel.openSession(fixture.largeSessionId);
    await panel.inside(async (view) => {
      await view.waitForTurnRows(fixture.largeSessionTurns);
      await waitForBack(view, "enabled");
    });

    await host.command("workbench.action.files.newUntitledFile");
    await host.command(COMMAND_IDS.open);
    await waitForWebview();
    await panel.inside(async (view) => {
      await view.waitForTurnRows(fixture.largeSessionTurns);
      await waitForBack(view, "disabled");
      await view.chooseOption("Tool audit");
      await waitForBack(view, "enabled");
    });
  });
});
