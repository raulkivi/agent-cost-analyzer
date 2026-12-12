// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Page object for the AI Credits Analyzer panel (step 10.16): opens it, and
// gives specs domain verbs for what is inside its webview. Specs never write
// selectors; the web app is reached through accessible names (`aria/`) and
// the few data-testids it has.
import { browser } from "@wdio/globals";
import { COMMAND_IDS } from "../../../src/commands/command-ids.js";
import { INTERNAL_COMMAND_IDS } from "../../../src/diagnostics/test-hooks.js";
import { layoutFor } from "../../../../web/src/lib/layout.js";
import type { VscodeHost } from "./vscode-host.js";
import { enterWebview, leaveWebview } from "./webview-frame.js";

export const PANEL_TITLE = "AI Credits Analyzer";
const WAIT_MS = 30_000;

// What a spec can do inside the webview. Only valid within `AnalyzerPanel.inside`.
export class PanelView {
  turnRowCount(): Promise<number> {
    return browser.execute(() => document.querySelectorAll("table tbody tr").length);
  }

  async waitForTurnRows(count: number): Promise<void> {
    await browser.waitUntil(async () => (await this.turnRowCount()) >= count, { timeout: WAIT_MS, timeoutMsg: `${count} turn rows did not render` });
  }

  // The selected turn's row (0-based), or -1 when none is.
  selectedTurnIndex(): Promise<number> {
    return browser.execute(() => Array.from(document.querySelectorAll("table tbody tr")).findIndex((row) => row.getAttribute("aria-selected") === "true"));
  }

  // The header's own Back button (Ledger v2 task 2.4): "missing" when the page
  // has none, else whether a click would do anything.
  backButtonState(): Promise<"missing" | "disabled" | "enabled"> {
    return browser.execute(() => {
      const button = document.querySelector<HTMLButtonElement>("header.nav button[aria-label='Back']");
      return button === null ? "missing" : button.disabled ? "disabled" : "enabled";
    });
  }

  async clickBack(): Promise<void> {
    const button = await browser.$("header.nav button[aria-label='Back']");
    await button.waitForClickable({ timeout: WAIT_MS });
    await button.click();
  }

  // The mode switch's value: "learn" or "analyze".
  mode(): Promise<string | null> {
    return browser.execute(() => (document.querySelector("input[name='mode']:checked") as HTMLInputElement | null)?.value ?? null);
  }

  // Enter on the nth turn row (§3.5): in the narrow layout this opens the
  // turn's details drawer.
  async openTurnDetails(index: number): Promise<void> {
    await browser.execute((position) => (document.querySelectorAll("table tbody tr")[position] as HTMLElement).focus(), index);
    await browser.keys(["Enter"]);
  }

  // Clicks the nth (0-based) turn row.
  async selectTurn(index: number): Promise<void> {
    await browser.execute((position) => (document.querySelectorAll("table tbody tr")[position] as HTMLElement).click(), index);
  }

  // One option of the center view tabs (Turns, Tool audit, All sessions,
  // Dashboard, Savings) or of a segmented control (Analyze, Learn). Radios are
  // visually hidden, so their label is clicked. The Dashboard's views are also
  // role=tab, and "Savings" is both: use chooseDashboardView for those.
  // The right column's tabs are also role=tab but sit later in the page: use showTab.
  async chooseOption(label: string): Promise<void> {
    const clicked = await browser.execute((text) => {
      const option = Array.from(document.querySelectorAll<HTMLElement>("[role='tab'], label.seg-opt")).find((element) => (element.textContent ?? "").trim() === text);
      option?.click();
      return option !== undefined;
    }, label);
    if (!clicked) throw new Error(`No option "${label}" in the panel`);
  }

  // Step 15.14: the Dashboard's view switch, tabs or (below 700 px of the
  // Dashboard's width) a select. The tabs are found through their own tablist,
  // as the center views are tabs too.
  // The switch renders after the Dashboard's own heading, so wait for the
  // option before choosing it (a single check raced the render in CI).
  async chooseDashboardView(label: string): Promise<void> {
    await browser.waitUntil(
      () =>
        browser.execute((text) => {
          const select = document.querySelector<HTMLSelectElement>("select[aria-label='Dashboard view']");
          if (Array.from(select?.options ?? []).some((candidate) => candidate.text === text)) return true;
          return Array.from(document.querySelectorAll<HTMLElement>("[role='tablist'][aria-label='Dashboard views'] [role='tab']")).some((element) => (element.textContent ?? "").trim() === text);
        }, label),
      { timeout: WAIT_MS, timeoutMsg: `No option "${label}" in the Dashboard's view switch` },
    );
    const viaSelect = await browser.execute((text) => {
      const select = document.querySelector<HTMLSelectElement>("select[aria-label='Dashboard view']");
      const option = Array.from(select?.options ?? []).find((candidate) => candidate.text === text);
      if (!select || !option) return false;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(select, option.value);
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }, label);
    if (viaSelect) return;
    const clicked = await browser.execute((text) => {
      const tabs = document.querySelectorAll<HTMLElement>("[role='tablist'][aria-label='Dashboard views'] [role='tab']");
      const tab = Array.from(tabs).find((element) => (element.textContent ?? "").trim() === text);
      tab?.click();
      return tab !== undefined;
    }, label);
    if (!clicked) throw new Error(`No tab "${label}" in the Dashboard's view switch`);
  }

  // The right column's tabs (Explanation, System prompt, Tools): role="tab" buttons.
  async showTab(label: string): Promise<void> {
    const clicked = await browser.execute((text) => {
      const tab = Array.from(document.querySelectorAll<HTMLElement>("[role='tab']")).find((element) => (element.textContent ?? "").trim() === text);
      tab?.click();
      return tab !== undefined;
    }, label);
    if (!clicked) throw new Error(`No tab "${label}" in the panel`);
  }

  explanationText(): Promise<string> {
    return browser.execute(() => document.body.innerText);
  }

  async clickButton(name: string): Promise<void> {
    const button = await browser.$(`button=${name}`);
    await button.waitForClickable({ timeout: WAIT_MS });
    await button.click();
  }

  // Learn mode (step 13.7): picks a model in the "Simulate on" select. The
  // select is React-controlled, so the value goes through the native setter
  // and a bubbling change event, as a person's pick would.
  async chooseSimulationModel(modelId: string): Promise<void> {
    const chosen = await browser.execute((id) => {
      const select = document.querySelector<HTMLSelectElement>(".vendor-picker select");
      if (select === null) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      setter?.call(select, id);
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return select.value === id;
    }, modelId);
    if (!chosen) throw new Error(`No simulated model "${modelId}" in the picker`);
  }

  // Step 14.7: picks a model in Analyze mode's "Replay on" select (the
  // shared VendorPicker, as Learn's), the same way as chooseSimulationModel.
  // The picker fills once the vendor profiles load, so it waits for the model.
  async chooseReplayModel(modelId: string): Promise<void> {
    await browser.waitUntil(() => this.pickReplayModel(modelId), { timeout: WAIT_MS, timeoutMsg: `No replay model "${modelId}" in the Replay on picker` });
  }

  private pickReplayModel(modelId: string): Promise<boolean> {
    return browser.execute((id) => {
      const select = document.querySelector<HTMLSelectElement>(".replay-on-picker select");
      if (select === null || select.disabled) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      setter?.call(select, id);
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return select.value === id;
    }, modelId);
  }

  // Compare models' "Add model" picker: adds a model to the comparison
  // (it lists the session's own model, the replay model and each vendor's
  // default; any other model is added here).
  async addCompareModel(modelId: string): Promise<void> {
    await browser.waitUntil(
      () =>
        browser.execute((id) => {
          const select = document.querySelector<HTMLSelectElement>("[aria-label='Comparison settings'] select");
          if (select === null || select.disabled) return false;
          if (!Array.from(select.options).some((option) => option.value === id)) return false;
          const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
          setter?.call(select, id);
          select.dispatchEvent(new Event("change", { bubbles: true }));
          return true;
        }, modelId),
      { timeout: WAIT_MS, timeoutMsg: `No model "${modelId}" in Compare models' Add model picker` },
    );
  }

  // The replay summary strip's simulated total as shown ("1.59"), or null
  // while there is no strip for that model.
  replaySimulatedTotal(modelId: string): Promise<string | null> {
    return browser.execute((id) => {
      const strip = document.querySelector("[aria-label='Replay summary']");
      const group = strip?.querySelector("[role='group'][aria-label='Simulated total']");
      if (!group || !(group.textContent ?? "").includes(id)) return null;
      return group.querySelector(".replay-total-value")?.textContent?.trim() ?? null;
    }, modelId);
  }

  // The model each Simulated column group of the turns table is for, and
  // how many simulated cells the body has.
  simulatedColumns(): Promise<{ models: string[]; cells: number }> {
    return browser.execute(() => ({
      models: Array.from(document.querySelectorAll("table thead th.sim-group .sim-group-model")).map((model) => (model.textContent ?? "").trim()),
      cells: document.querySelectorAll("table tbody td.sim-cell").length,
    }));
  }

  // Compare models' table, one row per model: its simulated total as shown
  // and whether it is tagged as the session's measured model.
  compareModelRows(): Promise<{ model: string; total: string; measured: boolean }[]> {
    return browser.execute(() => {
      const table = Array.from(document.querySelectorAll("table")).find((candidate) =>
        (candidate.querySelector("caption")?.textContent ?? "").startsWith("Simulated cost of this session on each model"),
      );
      return Array.from(table?.querySelectorAll("tbody tr") ?? []).map((row) => {
        const cells = row.querySelectorAll("td");
        return {
          model: (cells[0]?.querySelector(".mono")?.textContent ?? "").trim(),
          total: (cells[3]?.textContent ?? "").trim(),
          measured: (cells[0]?.textContent ?? "").includes("Measured model"),
        };
      });
    });
  }

  // The turns table's Cache column as the words a screen reader hears, one
  // per row ("Cache hit", "Cache outcome unknown", ...).
  cacheOutcomes(): Promise<string[]> {
    return browser.execute(() => {
      const headers = Array.from(document.querySelectorAll("table thead th"));
      const column = headers.findIndex((header) => (header.textContent ?? "").trim() === "Cache");
      if (column < 0) return [];
      return Array.from(document.querySelectorAll("table tbody tr")).map(
        (row) => row.children[column]?.querySelector(".sr-only")?.textContent?.trim() ?? "",
      );
    });
  }

  // Step 10.19: the subagent markers of the turns table, one per turn that
  // has runs: the words a screen reader hears (aria-label), the tooltip
  // (title), whether it is the dashed unknown marker, and the row it is in.
  subagentMarkers(): Promise<{ row: number; label: string; title: string; unknown: boolean }[]> {
    return browser.execute(() =>
      Array.from(document.querySelectorAll<HTMLElement>("table tbody .subagent-marker[role='img']")).map((marker) => ({
        row: Array.from(document.querySelectorAll("table tbody tr")).indexOf(marker.closest("tr") as Element),
        label: marker.getAttribute("aria-label") ?? "",
        title: marker.getAttribute("title") ?? "",
        unknown: marker.classList.contains("subagent-marker--unknown"),
      })),
    );
  }

  // The Explanation panel's "Subagent runs this turn" block: a line per run
  // and the turn totals, or null while the block is not shown.
  subagentBlock(): Promise<{ runs: string[]; totals: string } | null> {
    return browser.execute(() => {
      const block = Array.from(document.querySelectorAll("section")).find((section) => (section.querySelector(".subagent-block-title")?.textContent ?? "").trim() === "Subagent runs this turn");
      if (!block) return null;
      // innerText, not textContent: the rendered text keeps a space between the spans.
      const clean = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
      return {
        runs: Array.from(block.querySelectorAll<HTMLElement>("li")).map((item) => clean(item.innerText)),
        totals: clean(block.querySelector<HTMLElement>("[role='group'][aria-label='Turn totals']")?.innerText),
      };
    });
  }

  // Whether a row's marker lies inside the row's box (not pushed out of the viewport).
  markerWithinRow(row: number): Promise<boolean> {
    return browser.execute((position) => {
      const tableRow = document.querySelectorAll("table tbody tr")[position];
      const marker = tableRow?.querySelector(".subagent-marker");
      if (!tableRow || !marker) return false;
      const box = marker.getBoundingClientRect();
      return box.width > 0 && box.left >= 0 && box.right <= document.documentElement.clientWidth;
    }, row);
  }

  // The narrow layout's visible drawer line about subagent runs (board answer 6).
  drawerSubagentLine(): Promise<string | null> {
    return browser.execute(() => document.querySelector(".turn-metrics-subagents")?.textContent?.trim() ?? null);
  }

  hasText(text: string): Promise<boolean> {
    return browser.execute((needle) => document.body.innerText.includes(needle), text);
  }

  async waitForText(text: string): Promise<void> {
    await browser.waitUntil(() => this.hasText(text), { timeout: WAIT_MS, timeoutMsg: `"${text}" did not appear in the panel` });
  }

  bodyClass(): Promise<string> {
    return browser.execute(() => document.body.className);
  }

  layout(): Promise<string | null> {
    return browser.execute(() => document.querySelector("main")?.getAttribute("data-layout") ?? null);
  }

  cssVariable(name: string): Promise<string> {
    return browser.execute((variable) => getComputedStyle(document.documentElement).getPropertyValue(variable).trim(), name);
  }

  // Under xvfb the workbench window produces no frames of its own accord, so
  // a resized panel's ResizeObserver callbacks (the responsive layout) never
  // run. Capturing a screenshot forces one; poll after calling this.
  async requestFrame(): Promise<void> {
    await browser.takeScreenshot();
  }

  async dismissConfigBanner(): Promise<void> {
    if (await this.hasText("Dismiss")) await this.clickButton("Dismiss");
  }

  hasFocus(): Promise<boolean> {
    return browser.execute(() => document.hasFocus());
  }

  // Puts the page's focus on its body, so the next Tab starts from the top.
  async focusPanel(): Promise<void> {
    await browser.execute(() => {
      document.body.tabIndex = -1;
      document.body.focus();
    });
  }

  // After a frame: before one, a just-resized webview still reports its old size.
  async width(): Promise<number> {
    await this.requestFrame();
    return browser.execute(() => window.innerWidth);
  }

  horizontalOverflow(): Promise<{ scrollWidth: number; clientWidth: number }> {
    return browser.execute(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  }
}

export class AnalyzerPanel {
  constructor(private readonly host: VscodeHost) {}

  // A clean start: no panel from before, no marks or trace.
  async reset(): Promise<void> {
    await this.host.command("workbench.action.closeAllEditors");
    await this.host.hook(INTERNAL_COMMAND_IDS.resetDiagnostics);
  }

  // What clicking a Learn tree row does. The tree itself only draws the rows
  // that fit the window (a short CI screen shows a handful), so specs that
  // don't test the tree open a scenario by id.
  async openScenario(scenarioId: string): Promise<void> {
    await this.host.waitForExtension();
    await this.run(COMMAND_IDS.openScenario, scenarioId);
    await this.settleLayout();
  }

  async openSession(sessionId: string): Promise<void> {
    await this.host.waitForExtension();
    await this.run(COMMAND_IDS.openSession, sessionId);
    await this.settleLayout();
  }

  // The responsive layout follows the panel's width through a ResizeObserver,
  // which runs only in a painted frame, and a runner with no GPU or window
  // manager paints none by itself: a panel measured while it was still small
  // stays in the narrow layout (no Columns button, no right-column tabs) after
  // it has grown. Force frames until the layout matches the width.
  async settleLayout(): Promise<void> {
    await this.inside(async (view) => {
      await browser.waitUntil(
        async () => {
          await view.requestFrame();
          return (await view.layout()) === layoutFor(await view.width(), { listColumn: false });
        },
        { timeout: 30_000, interval: 500, timeoutMsg: "the panel's layout did not follow its width" },
      );
    });
  }

  // Moves keyboard focus into the open panel with the workbench command (the
  // way a keyboard user would: the editor group takes focus, and a webview
  // editor passes it on). The focus arrives a moment later, so ask again until
  // a Tab moves the page's focus off its body. (document.hasFocus() stays
  // false under xvfb, which has no window manager to focus the window, even
  // though key events reach the page.)
  async focusIntoPanel(): Promise<void> {
    await browser.waitUntil(
      async () => {
        await this.host.command("workbench.action.focusActiveEditorGroup");
        await browser.pause(300);
        return this.inside(async (view) => {
          await view.focusPanel();
          await browser.keys(["Tab"]);
          const moved = await browser.execute(() => document.activeElement !== document.body);
          await view.focusPanel();
          return moved;
        });
      },
      { timeout: 30_000, interval: 300, timeoutMsg: "keyboard focus did not move into the panel" },
    );
  }

  async openDashboard(): Promise<void> {
    await this.host.waitForExtension();
    await this.run(COMMAND_IDS.open);
  }

  // Runs a command that should open the panel, once more if the panel has not
  // shown after a while (the first command can land before the extension has
  // finished starting).
  private async run(command: string, ...args: unknown[]): Promise<void> {
    await this.host.command(command, ...args);
    try {
      await this.waitForWebview(10_000);
    } catch {
      await this.host.command(command, ...args);
      await this.waitForWebview(WAIT_MS);
    }
  }

  private async waitForWebview(timeout: number): Promise<void> {
    const workbench = await browser.getWorkbench();
    await browser.waitUntil(async () => (await workbench.getAllWebviews()).length > 0, { timeout, timeoutMsg: "the panel's webview did not open" });
  }

  // Runs `body` inside the panel's webview, then returns to the workbench.
  async inside<T>(body: (view: PanelView) => Promise<T>): Promise<T> {
    const workbench = await browser.getWorkbench();
    const [webview] = await workbench.getAllWebviews();
    if (!webview) throw new Error(`No ${PANEL_TITLE} webview is open`);
    await enterWebview(browser, webview);
    try {
      return await body(new PanelView());
    } finally {
      await leaveWebview(browser);
    }
  }
}
