// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Ledger v2 step 8: the cost direction comes from --color-cost-up and
// --color-cost-down only. The old names must not come back in any package's
// source, so a copy of the waterfall's colors cannot drift from the roles.
const packagesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const RETIRED = ["--color-diverging-", "--view-text-rise", "--view-text-fall"];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (entry === "node_modules" || entry === "dist") return [];
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(css|ts|tsx|js|mjs|cjs)$/.test(entry) && !/\.test\.[cm]?[jt]sx?$/.test(entry) ? [full] : [];
  });
}

describe("retired cost color names", () => {
  const packageSources = readdirSync(packagesDir)
    .map((pkg) => path.join(packagesDir, pkg, "src"))
    .filter((src) => statSync(src, { throwIfNoEntry: false })?.isDirectory())
    .flatMap(sourceFiles);

  it("scans the sources of every package", () => {
    expect(packageSources.length).toBeGreaterThan(50);
  });

  it.each(RETIRED)("no source under packages/*/src (tests excluded) still uses %s", (name) => {
    const hits = packageSources.filter((file) => readFileSync(file, "utf-8").includes(name)).map((file) => path.relative(packagesDir, file));
    expect(hits).toEqual([]);
  });
});
