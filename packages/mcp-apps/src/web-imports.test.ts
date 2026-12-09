// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const srcRoot = dirname(fileURLToPath(import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(entry.name) ? [path] : [];
  });
}

describe("mcp-apps imports from web", () => {
  it("takes only the Waterfall chart and theme.css from web", () => {
    const specifiers = new Set<string>();
    for (const file of sourceFiles(resolve(srcRoot))) {
      // This file names the specifiers it expects, so reading it would hide a removed import.
      if (file === fileURLToPath(import.meta.url)) continue;
      for (const match of readFileSync(file, "utf8").matchAll(/@agent-cost-analyzer\/web[^"'`\s)]*/g)) {
        specifiers.add(match[0]);
      }
    }
    // Formatters, primitives and view helpers come from ui-kit. Ledger v2 phase 4
    // moves Waterfall and phase 5 moves theme.css, which empties this list.
    expect([...specifiers].sort()).toEqual(["@agent-cost-analyzer/web/charts/Waterfall", "@agent-cost-analyzer/web/theme.css"]);
  });
});
