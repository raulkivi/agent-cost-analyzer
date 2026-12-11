// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { createRequire } from "node:module";
import type { Frame, Page } from "@playwright/test";

// Plan §12.4.1: the axe check at every stop of a scenario, in a real
// browser, so colour contrast is measured too (jsdom can't). WCAG 2.2 A/AA,
// as the component suite's test-support/axe.ts.
const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

// `only`: axe rule ids to run instead of the WCAG tags, to check one rule (such
// as color-contrast) on a part the full check excludes.
// `exclude`: CSS selectors of parts a scenario doesn't own, each with its
// reason at the call site. A frame is checked like a page: the MCP Apps
// suite (packages/mcp-apps/e2e) checks the view inside the host's iframe.
export async function axeViolations(page: Page | Frame, options: { exclude?: string[]; only?: string[] } = {}): Promise<string[]> {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async ({ exclude, only }) => {
    const axe = (window as unknown as { axe: { run: (context: Document | object, options: object) => Promise<{ violations: { id: string; help: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const context = exclude.length === 0 ? document : { include: [document], exclude: exclude.map((selector) => [selector]) };
    const results = await axe.run(context, {
      runOnly: only.length > 0 ? { type: "rule", values: only } : { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      resultTypes: ["violations"],
    });
    return results.violations.flatMap((violation) => violation.nodes.map((node) => `${violation.id}: ${violation.help} — ${node.target.join(" ")}`));
  }, { exclude: options.exclude ?? [], only: options.only ?? [] });
}
