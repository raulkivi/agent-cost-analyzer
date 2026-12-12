// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Ledger v2 step 8: a rise and a fall written as text take the cost-direction
// text roles, and a failed estimate takes the danger text role (a failure is
// not a cost direction). The sign is written beside each, so color is never alone.
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (...parts: string[]) => readFileSync(path.join(here, ...parts), "utf8");

describe("MCP Apps text colors for cost direction", () => {
  it("colors a replay's cost increase and decrease, in the change and in the money", () => {
    const css = read("replay", "replay.css");
    expect(css).toMatch(/\.rp-change--increase \{ color: var\(--color-cost-up-text\); \}/);
    expect(css).toMatch(/\.rp-change--decrease \{ color: var\(--color-cost-down-text\); \}/);
    expect(css).toMatch(/\.rp-money--increase \{ color: var\(--color-cost-up-text\); \}/);
    expect(css).toMatch(/\.rp-money--decrease \{ color: var\(--color-cost-down-text\); \}/);
  });

  it("colors a failed estimate with the danger text role", () => {
    expect(read("estimate", "estimate.css")).toMatch(/\.est-failed \{ color: var\(--color-danger-text\); \}/);
  });

  it("drops the host-mixed rise and fall names from the host mapping", () => {
    const host = read("..", "theme", "theme-mcp-host.css");
    expect(host).not.toMatch(/--view-text-(rise|fall)\b/);
    expect(host).toMatch(/--color-cost-up-text: var\(--color-rust-text\);/);
    expect(host).toMatch(/--color-cost-down-text: var\(--ledger-color-cost-down-text\);/);
  });
});
