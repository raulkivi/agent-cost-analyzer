// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Ledger v2 phase 5, step 12 (migration.md): the twelve old ramp names the
// role alias block mapped must not be used or defined any more. A name stays
// only where its role computes to a different color in the VS Code webview or
// an MCP App host, which set no data-color-mode: replacing the use would move
// that host's color, and the step promises no visible change. Each exception
// says where the two differ; remove it when the use goes.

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

const EXCEPTIONS: Record<string, string> = {
  "--color-accent-100": "equal in every host that sends its variables; with no --vscode-* variable at all the webview's fallbacks differ (accent text on --color-accent-tint is 4.2:1, theme-contrast.test.ts holds the old name to 4.5:1)",
  "--color-accent-600": "theme-vscode.css:154 reads it as a fallback behind the button hover color; --color-accent is the button color there, a different blue",
  "--color-control-border": "in the webview and MCP Apps it is undefined, so the filter chips and notes fall back to the divider; --color-border-strong is the input border or a Ledger gray there",
  "--color-neutral-100": "the webview and MCP Apps mix the editor or host text into the ground; --color-surface-sunken is the side bar or host tertiary ground there",
  "--color-accent-800": "the webview uses the editor text color and MCP Apps the pressed fill; --color-accent-fill-hover is the button hover color or the hover fill there",
  "--color-divider": "MCP Apps draw it with the host's primary border, --color-border with its tertiary one",
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const file = path.join(dir, entry);
    if (statSync(file).isDirectory()) return entry === "node_modules" || entry === "dist" ? [] : sourceFiles(file);
    return /\.(tsx?|css|html)$/.test(entry) && !/\.(test|spec)\.tsx?$/.test(entry) ? [file] : [];
  });
}

const roots = ["web/src", "mcp-apps/src", "ui-kit/src"].map((dir) => path.join(packagesDir, dir));
const files = roots.flatMap(sourceFiles).filter((file) => !/test-support/.test(file));
const mentions = (name: string): string[] =>
  files.filter((file) => new RegExp(`${name}(?![\\w-])`).test(read(file))).map((file) => path.relative(packagesDir, file));

describe("the twelve old role-alias names", () => {
  it.each(OLD_NAMES.filter((name) => !(name in EXCEPTIONS)))("%s is neither used nor defined in any stylesheet or component", (name) => {
    expect(mentions(name)).toEqual([]);
  });

  it.each(Object.keys(EXCEPTIONS))("%s is still used, so its exception stands", (name) => {
    expect(OLD_NAMES).toContain(name);
    expect(mentions(name), "remove the exception once the name is gone").not.toEqual([]);
  });

  it("the alias block maps only the names that stay", () => {
    const theme = read(path.join(srcDir, "theme.css"));
    const block = theme.match(/html\[data-color-mode="light"\],\s*html\[data-color-mode="dark"\],\s*html\[data-color-mode="paper"\],\s*html\[data-color-mode="contrast"\]\s*\{([^}]*)\}/);
    const mapped = [...(block?.[1] ?? "").matchAll(/(--[\w-]+)\s*:\s*var\(--[\w-]+\)/g)].map((m) => m[1]);
    expect(mapped.sort()).toEqual(Object.keys(EXCEPTIONS).filter((name) => name !== "--color-accent-600").sort());
  });
});
