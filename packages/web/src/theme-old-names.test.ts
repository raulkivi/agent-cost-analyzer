// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Ledger v2 phase 5, step 12 (migration.md): the twelve old ramp names the
// role alias block mapped are neither used nor defined any more, in any
// stylesheet or component. Five of them differed from their role in the VS Code
// webview or an MCP App host (which set no data-color-mode), so each got a
// role of its own in tokens.json instead; the adapters give it the color the
// old name computed to there (theme-vscode-adapter.test.ts and
// theme-mcp-host-adapter.test.ts pin them).

const srcDir = path.dirname(fileURLToPath(import.meta.url));
const packagesDir = path.join(srcDir, "../..");
const read = (file: string): string => readFileSync(file, "utf-8");

const OLD_NAMES = [
  "--color-neutral-700",
  "--color-accent-100",
  "--color-accent-600",
  "--color-accent-2-100",
  "--color-accent-2",
  "--color-accent-2-600",
  "--color-control-border",
  "--color-neutral-100",
  "--color-accent-700",
  "--color-accent-800",
  "--color-accent-900",
  "--color-divider",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const file = path.join(dir, entry);
    if (statSync(file).isDirectory()) return entry === "node_modules" || entry === "dist" ? [] : sourceFiles(file);
    return /\.(tsx?|css|html)$/.test(entry) && !/\.(test|spec)\.tsx?$/.test(entry) ? [file] : [];
  });
}

const roots = ["web/src", "mcp-apps/src", "ui-kit/src", "vscode-extension/src"].map((dir) => path.join(packagesDir, dir));
const files = roots.flatMap(sourceFiles).filter((file) => !/test-support/.test(file));
const mentions = (name: string): string[] =>
  files.filter((file) => new RegExp(`${name}(?![\\w-])`).test(read(file))).map((file) => path.relative(packagesDir, file));

describe("the twelve old role-alias names", () => {
  it.each(OLD_NAMES)("%s is neither used nor defined in any stylesheet or component", (name) => {
    expect(mentions(name)).toEqual([]);
  });

  it("scans the stylesheets the three products load", () => {
    const scanned = files.map((file) => path.relative(packagesDir, file));
    for (const sheet of ["web/src/theme.css", "web/src/theme-vscode.css", "mcp-apps/src/theme/theme-mcp-host.css", "mcp-apps/src/theme/views.css"]) {
      expect(scanned).toContain(sheet);
    }
  });
});
