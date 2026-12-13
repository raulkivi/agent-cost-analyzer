// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Page } from "@playwright/test";
import { expect, test } from "../support/app-fixture.js";
import { AUDIT_READ_SESSION_TITLE } from "../support/fixture-home.mts";

// The "All sessions" tool-call outcomes chart draws one MM-DD label per day.
// Its labels once touched at the 28px column step; the visible labels are
// thinned so no two overlap, at any width.
test.use({ auditSessions: true });

interface Box {
  readonly x: number;
  readonly width: number;
}

async function openAllSessions(page: Page, baseURL: string): Promise<void> {
  await page.goto(baseURL);
  await page.getByText("Analyze", { exact: true }).click();
  const switched = page.waitForResponse((response) => response.url().endsWith("/api/log-providers/active") && response.ok());
  await page.getByRole("combobox", { name: "Log provider" }).selectOption("vscode");
  await switched;
  // The tabs belong to the session pane: open any session first.
  await page.getByRole("button", { name: AUDIT_READ_SESSION_TITLE }).click();
  // Narrow widths swap the tabs for a View select.
  // The center View select is a label; the Replay picker shares the class on a div.
  const select = page.locator("label.view-select select");
  const tab = page.getByRole("tab", { name: "All sessions" });
  await expect(select.or(tab)).toBeVisible();
  if (await select.isVisible()) await select.selectOption({ label: "All sessions" });
  else await tab.click();
  await expect(page.getByText("Tool-call audit across sessions")).toBeVisible();
}

async function visibleLabelBoxes(page: Page): Promise<Box[]> {
  const chart = page.getByRole("group", { name: /^Tool-call outcomes per day/ });
  await expect(chart).toBeVisible();
  return chart.locator("text.chart-axis-text:not([data-number])").evaluateAll((nodes) =>
    nodes
      .filter((node) => (node.textContent ?? "").trim() !== "")
      .map((node) => {
        const { x, width } = node.getBoundingClientRect();
        return { x, width };
      })
      .sort((a, b) => a.x - b.x),
  );
}

for (const width of [1440, 360]) {
  test(`the per-day outcome chart's visible date labels do not overlap at ${width}px`, async ({ page, app }) => {
    await page.setViewportSize({ width, height: 900 });
    await openAllSessions(page, app.baseURL);
    const boxes = await visibleLabelBoxes(page);
    expect(boxes.length).toBeGreaterThan(1);
    for (let index = 1; index < boxes.length; index += 1) {
      const previous = boxes[index - 1]!;
      expect(boxes[index]!.x, `label ${index} starts after label ${index - 1} ends`).toBeGreaterThanOrEqual(previous.x + previous.width);
    }
  });
}
