// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(resolve(packageRoot, "package.json"), "utf8")) as {
  private?: boolean;
  exports?: Record<string, string>;
};
const exportsMap = pkg.exports ?? {};

// The explicit list is the guard against a dumping ground: adding an export
// means editing it here, in a reviewed change. Pull requests 1.2 to 1.4 of
// Ledger v2 phase 1 extend it with the tokens, primitives and formatters.
const REQUIRED: string[] = [
  "./lib/ai-credits-usd",
  "./lib/format-ai-credits",
  "./lib/between-turns-text",
  "./lib/cost/cost-format",
  "./ui/Tag",
  "./ui/StatTile",
  "./ui/SegmentedControl",
  "./lib/savings/savings-view",
  "./lib/subagent-priced",
  "./lib/contrast",
  "./tokens/adapter-roles",
  "./tokens.css",
  "./tokens.json",
];

// Anything outside ui-kit itself, domain and react is a layering break: the
// kit must stay free of data sources, the host bridge and the apps that use it.
const ALLOWED_PACKAGES = /^(react|react-dom|@agent-cost-analyzer\/domain)(\/|$)/;
const FORBIDDEN = /api-client|\/host\/|\bfetch\s*\(/;

/** Follows relative imports of a module and returns every file reached. */
function closure(entry: string): string[] {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/(?:from|import)\s+["'](\.[^"']+)["']/g)) {
      const base = resolve(dirname(file), match[1]!.replace(/\.js$/, ""));
      const found = [".ts", ".tsx"].map((ext) => base + ext).find((p) => existsSync(p));
      if (found) queue.push(found);
    }
  }
  return [...seen];
}

function bareSpecifiers(source: string): string[] {
  return [...source.matchAll(/(?:from|import)\s+["']([^."'][^"']*)["']/g)].map((match) => match[1]!);
}

describe("@agent-cost-analyzer/ui-kit package exports", () => {
  it("stays private and lists exactly the required subpaths", () => {
    expect(pkg.private).toBe(true);
    expect(Object.keys(exportsMap).sort()).toEqual([...REQUIRED].sort());
  });

  it("points every subpath at an existing source file", () => {
    for (const [key, target] of Object.entries(exportsMap)) {
      expect(existsSync(resolve(packageRoot, target)), `${key} -> ${target}`).toBe(true);
    }
  });

  it("exports no module that reaches api-client, the host bridge or fetch", () => {
    for (const [key, target] of Object.entries(exportsMap)) {
      if (!/\.tsx?$/.test(target)) continue;
      for (const file of closure(resolve(packageRoot, target))) {
        expect(readFileSync(file, "utf8"), `${key} reaches ${file}`).not.toMatch(FORBIDDEN);
      }
    }
  });

  it("imports only ui-kit itself, domain and react", () => {
    for (const [key, target] of Object.entries(exportsMap)) {
      if (!/\.tsx?$/.test(target)) continue;
      for (const file of closure(resolve(packageRoot, target))) {
        for (const specifier of bareSpecifiers(readFileSync(file, "utf8"))) {
          expect(specifier, `${key} imports ${specifier} in ${file}`).toMatch(ALLOWED_PACKAGES);
        }
      }
    }
  });

  it("declares no dependency on a package that would invert the layering", () => {
    const declared = Object.keys((JSON.parse(readFileSync(resolve(packageRoot, "package.json"), "utf8")) as { dependencies?: Record<string, string> }).dependencies ?? {});
    expect(declared).toEqual(["@agent-cost-analyzer/domain"]);
  });
});
