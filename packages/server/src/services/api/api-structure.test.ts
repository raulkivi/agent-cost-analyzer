// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Ledger v2 phase 6 (docs/plans/ledger-v2/architecture-plan.md): ApiService
// is split into one router per feature. Every folder under services/api/ is
// a feature folder; the files directly in services/api/ are the shared
// concerns (errors, failure wording, query type) and the composer,
// api-service.ts. This file guards the pattern task 6.1a set, by reading
// file text only.

const apiDir = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(apiDir, "../..");
const composerFile = join(apiDir, "api-service.ts");

// Each later split (task 6.1b) moves a feature out and lowers this to the
// file's new line count, so the composer can only shrink.
const API_SERVICE_MAX_LINES = 583;
const API_SERVICE_MAX_LINES = 583;

// A feature router is transport-neutral: it never reaches a transport, a
// composition root or the composer that assembles it.
const FORBIDDEN_TARGETS = [
  composerFile,
  join(srcDir, "app.ts"),
  join(srcDir, "server.ts"),
  join(srcDir, "standalone-app.ts"),
  join(srcDir, "http"),
  join(srcDir, "mcp"),
  join(srcDir, "composition"),
];
const FORBIDDEN_PACKAGES = /^(express|supertest|vscode|@modelcontextprotocol\/)/;

const featureFolders = readdirSync(apiDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== "__snapshots__")
  .map((entry) => entry.name)
  .sort();

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

// Static and dynamic imports and re-exports.
function specifiersOf(source: string): string[] {
  return [...source.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["']([^"']+)["']/g)].map((match) => match[1]!);
}

function isInside(path: string, target: string): boolean {
  return path === target || path.replace(/\.js$/, ".ts") === target || path.startsWith(target + sep);
}

// The public methods of the file's exported router class: two-space indent
// inside the class body, not private, not the constructor.
function publicMethodsOf(routerSource: string): string[] {
  const start = routerSource.search(/^export class \w+Router\b/m);
  if (start < 0) return [];
  const body = routerSource.slice(start, routerSource.indexOf("\n}\n", start));
  return [...body.matchAll(/^ {2}(?:async )?([a-z]\w*)\(/gm)].map((match) => match[1]!).filter((name) => name !== "constructor");
}

// The body of one ApiService method, or undefined when it has none.
function composerMethodBody(source: string, name: string): string | undefined {
  const start = source.search(new RegExp(`\\n {2}(?:async )?${name}\\(`));
  if (start < 0) return undefined;
  const open = source.indexOf("{\n", start);
  const close = source.indexOf("\n  }\n", open);
  return source.slice(open + 2, close).trim();
}

describe("services/api feature routers (Ledger v2 phase 6)", () => {
  it("has at least the sessions feature split out", () => {
    expect(featureFolders).toContain("sessions");
  });

  it.each(featureFolders)("%s has a router and its own unit test", (feature) => {
    expect(existsSync(join(apiDir, feature, `${feature}-router.ts`)), `${feature}/${feature}-router.ts`).toBe(true);
    expect(existsSync(join(apiDir, feature, `${feature}-router.test.ts`)), `${feature}/${feature}-router.test.ts`).toBe(true);
  });

  it.each(featureFolders)("%s imports no other feature, no transport, no composition root and not the composer", (feature) => {
    const featureDir = join(apiDir, feature);
    const otherFeatures = featureFolders.filter((other) => other !== feature).map((other) => join(apiDir, other));
    for (const file of filesUnder(featureDir)) {
      const where = relative(srcDir, file);
      for (const specifier of specifiersOf(readFileSync(file, "utf8"))) {
        if (!specifier.startsWith(".")) {
          expect(specifier, `${where} imports ${specifier}`).not.toMatch(FORBIDDEN_PACKAGES);
          continue;
        }
        const target = resolve(dirname(file), specifier);
        for (const forbidden of [...FORBIDDEN_TARGETS, ...otherFeatures]) {
          expect(isInside(target, forbidden), `${where} imports ${specifier}`).toBe(false);
        }
      }
    }
  });

  it.each(featureFolders)("ApiService only delegates the %s router's methods", (feature) => {
    const routerSource = readFileSync(join(apiDir, feature, `${feature}-router.ts`), "utf8");
    const composer = readFileSync(composerFile, "utf8");
    const methods = publicMethodsOf(routerSource);

    expect(methods.length).toBeGreaterThan(0);
    for (const method of methods) {
      const body = composerMethodBody(composer, method);
      expect(body, `ApiService.${method}`).toBeDefined();
      // One statement: return <something>.<method>(...);
      expect(body, `ApiService.${method} is a one-statement delegation`).toMatch(new RegExp(`^return [^;]*\\.${method}\\([^;]*\\);$`));
    }
  });

  it("keeps api-service.ts at or under its ceiling", () => {
    const lines = readFileSync(composerFile, "utf8").split("\n").length - 1;

    expect(lines).toBeLessThanOrEqual(API_SERVICE_MAX_LINES);
  });
});
