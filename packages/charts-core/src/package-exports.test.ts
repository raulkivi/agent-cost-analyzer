// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as core from "./index.js";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(resolve(packageRoot, "package.json"), "utf8")) as {
  private?: boolean;
  exports?: Record<string, string>;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

// The explicit lists are the guard against a dumping ground: a new export
// means editing them here, in a reviewed change (Ledger v2 phase 4).
// "./testing" is the renderer contract (tests only): the main entry never
// re-exports it, and the check below keeps it free of the DOM and any test framework.
const SUBPATHS = [".", "./testing"];
const RUNTIME_EXPORTS = [
  "alignToPeriods",
  "bars",
  "barsSummary",
  "barsTable",
  "columnsOverTime",
  "columnsOverTimeSummary",
  "columnsOverTimeTable",
  "coverageText",
  "drawnValue",
  "fromCoverage",
  "fromNullable",
  "isIdle",
  "known",
  "layoutBars",
  "layoutColumnsOverTime",
  "layoutLines",
  "layoutPartition",
  "layoutTimeline",
  "layoutWaterfall",
  "lines",
  "linesSummary",
  "linesTable",
  "maxOf",
  "OTHER_KEY",
  "partial",
  "partition",
  "partitionSummary",
  "partitionTable",
  "periodsBetween",
  "runningTotal",
  "PARTLY_KNOWN_TEXT",
  "scaleKit",
  "sharedTop",
  "smallMultiplePanels",
  "smallMultiples",
  "startedData",
  "startOf",
  "sumOf",
  "timeline",
  "timelineSummary",
  "timelineTable",
  "toTable",
  "unknown",
  "UNKNOWN_TEXT",
  "waterfall",
  "waterfallSummary",
  "waterfallTable",
  "waterfallValueText",
];

// The core may reach domain and nothing else at run time: no React, no
// styles, no other workspace package (the renderers in web and mcp-apps
// depend on the core, never the other way round).
const ALLOWED_PACKAGES = /^@agent-cost-analyzer\/domain(\/|$)/;
const TEST_ONLY_PACKAGES = /^(vitest|fast-check|node:)/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const files = sourceFiles(resolve(packageRoot, "src"));
const isTest = (file: string) => /\.test\.tsx?$/.test(file);

function specifiers(source: string): string[] {
  return [...source.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)].map((match) => match[1]!);
}

// Code with comments and string contents removed, so a comment that names
// `document` does not trip the DOM check.
function codeOnly(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").replace(/"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, '""');
}

describe("@agent-cost-analyzer/charts-core package exports", () => {
  it("stays private and lists exactly the required subpaths", () => {
    expect(pkg.private).toBe(true);
    expect(Object.keys(pkg.exports ?? {}).sort()).toEqual([...SUBPATHS].sort());
  });

  it("points every subpath at an existing source file", () => {
    for (const [key, target] of Object.entries(pkg.exports ?? {})) {
      expect(existsSync(resolve(packageRoot, target)), `${key} -> ${target}`).toBe(true);
    }
  });

  it("exports exactly the listed runtime names", () => {
    expect(Object.keys(core).sort()).toEqual([...RUNTIME_EXPORTS].sort());
  });

  it("keeps the renderer contract out of the main entry", () => {
    const entry = readFileSync(resolve(packageRoot, "src/index.ts"), "utf8");
    expect(specifiers(entry).filter((specifier) => /testing/.test(specifier))).toEqual([]);
    expect(Object.keys(core).filter((name) => /^(check|contract)/.test(name))).toEqual([]);
  });

  it("types the renderer contract's DOM structurally and imports no test framework", () => {
    const testing = files.filter((file) => file.includes("/src/testing/") && !isTest(file));
    expect(testing.length).toBeGreaterThan(1);
    for (const file of testing) {
      for (const specifier of specifiers(readFileSync(file, "utf8"))) {
        expect(specifier, `${file} imports ${specifier}`).toMatch(/^\.\.?\//);
      }
    }
  });

  it("declares domain as its only dependency and no peer", () => {
    expect(Object.keys(pkg.dependencies ?? {})).toEqual(["@agent-cost-analyzer/domain"]);
    expect(pkg.peerDependencies).toBeUndefined();
  });

  it("imports nothing but itself and domain, and no stylesheet", () => {
    expect(files.length).toBeGreaterThan(1);
    for (const file of files) {
      for (const specifier of specifiers(readFileSync(file, "utf8"))) {
        expect(specifier, `${file} imports ${specifier}`).not.toMatch(/\.(css|scss|less)$/);
        if (specifier.startsWith(".")) continue;
        if (isTest(file) && TEST_ONLY_PACKAGES.test(specifier)) continue;
        expect(specifier, `${file} imports ${specifier}`).toMatch(ALLOWED_PACKAGES);
      }
    }
  });

  it("never touches the DOM or the window", () => {
    for (const file of files.filter((candidate) => !isTest(candidate))) {
      expect(codeOnly(readFileSync(file, "utf8")), file).not.toMatch(/\b(document|window|globalThis|HTMLElement|SVGElement)\b/);
    }
  });

  it("holds no JSX file", () => {
    expect(files.filter((file) => file.endsWith(".tsx"))).toEqual([]);
  });
});
