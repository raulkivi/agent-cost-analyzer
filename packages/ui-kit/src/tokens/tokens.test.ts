// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { emitTokensCss } from "./emit-tokens-css.js";
import { syncTokensCss } from "./sync-tokens-css.ts";

const here = dirname(fileURLToPath(import.meta.url));
const jsonText = readFileSync(join(here, "tokens.json"), "utf8");
const tokens = JSON.parse(jsonText) as {
  color: { themes: { id: string }[]; tokens: { name: string; value: string | Record<string, string> }[] };
};
const themeIds = tokens.color.themes.map((theme) => theme.id);
const baseId = themeIds[0] as string;

// A token with an object value that lacks some theme takes the base theme's
// value there, as the emitter does. Pinned as a list so a new gap is a
// deliberate edit here, not an accident in the JSON.
const FALLS_BACK_TO_BASE = [
  "color-focus",
  "color-danger-text",
  "color-cost-down",
  "color-cost-down-text",
  "color-cost-unknown",
  "color-status-success",
  "color-status-error",
  "color-status-interrupted",
  "color-status-denied",
  "color-status-unknown",
  "color-series-1",
  "color-series-2",
  "color-series-3",
  "color-series-4",
  "color-series-5",
  "color-series-6",
  "color-series-7",
  "color-series-8",
  "color-json-key",
  "color-json-literal",
  "color-json-punct",
  "color-prompt-skills",
  "color-prompt-memory",
  "color-prompt-agents",
];

const tmpRoot = (): string => mkdtempSync(join(tmpdir(), "tokens-"));

const aliasTarget = (value: string): string | undefined => /^\{(.+)\}$/.exec(value)?.[1];

describe("tokens.json", () => {
  it("declares the four themes of the plan, light first", () => {
    expect(themeIds).toEqual(["light", "dark", "paper", "contrast"]);
  });

  it("gives every color token a value in the base theme", () => {
    for (const token of tokens.color.tokens) {
      const value = typeof token.value === "string" ? token.value : token.value[baseId];
      expect(value, `${token.name} in ${baseId}`).toEqual(expect.any(String));
    }
  });

  it("pins the color tokens that fall back to the base theme in some theme", () => {
    const gaps = tokens.color.tokens
      .filter((token) => typeof token.value !== "string" && themeIds.some((id) => !(id in (token.value as object))))
      .map((token) => token.name);
    expect(gaps).toEqual(FALLS_BACK_TO_BASE);
    expect(gaps).toHaveLength(24);
  });

  it("holds no var( or color-mix( anywhere in the file", () => {
    expect(jsonText).not.toMatch(/var\(/i);
    expect(jsonText).not.toMatch(/color-mix\(/i);
  });

  it("points every alias at an existing token that is not itself an alias", () => {
    const byName = new Map(tokens.color.tokens.map((token) => [token.name, token.value]));
    const values = tokens.color.tokens.flatMap((token) =>
      typeof token.value === "string" ? [token.value] : Object.values(token.value),
    );
    const targets = values.map(aliasTarget).filter((target): target is string => target !== undefined);
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) {
      expect(byName.has(target), `alias target ${target} exists`).toBe(true);
      const resolved = byName.get(target) as string | Record<string, string>;
      const resolvedValues = typeof resolved === "string" ? [resolved] : Object.values(resolved);
      for (const value of resolvedValues) {
        expect(aliasTarget(value), `${target} is not an alias`).toBeUndefined();
      }
    }
  });

  // Ledger v2 phase 5, step 12: five roles exist because the VS Code webview and
  // the MCP Apps hosts compute the old ramp name to a different color than the
  // parent role. In the standalone app each is its parent, in all four themes.
  it.each([
    ["color-border-hairline", "color-border"],
    ["color-border-frame", "color-border-strong"],
    ["color-surface-detail", "color-surface-sunken"],
    ["color-surface-selected", "color-accent-tint"],
    ["color-accent-ink", "color-accent-fill-hover"],
  ])("%s follows %s in every theme, so the standalone app shows no change", (role, parent) => {
    expect(tokens.color.tokens.find((token) => token.name === role)?.value).toBe(`{${parent}}`);
  });

  it("is accepted by the emitter", () => {
    expect(() => emitTokensCss(JSON.parse(jsonText))).not.toThrow();
  });
});

describe("generated tokens.css", () => {
  it("is up to date with tokens.json", () => {
    // Run `npm run tokens:build --workspace=packages/ui-kit` to refresh it.
    expect(syncTokensCss(here, "check")).toEqual({ isCurrent: true, file: "tokens.css" });
  });

  it("is written by the build and reported as drifted by the check", () => {
    const dir = join(tmpRoot(), "case");
    mkdirSync(dir);
    writeFileSync(join(dir, "tokens.json"), jsonText);
    expect(syncTokensCss(dir, "check")).toEqual({ isCurrent: false, file: "tokens.css" });
    expect(syncTokensCss(dir, "write")).toEqual({ isCurrent: true, file: "tokens.css" });
    expect(readFileSync(join(dir, "tokens.css"), "utf8")).toBe(emitTokensCss(JSON.parse(jsonText)));
    writeFileSync(join(dir, "tokens.css"), "/* stale */\n");
    expect(syncTokensCss(dir, "check")).toEqual({ isCurrent: false, file: "tokens.css" });
  });
});

// Only the standalone app loads the generated file, from web's main.tsx and
// before theme.css, whose declarations win every name the two share (step 3
// of the migration plan; web's theme-roles.test.ts pins that). The MCP Apps
// views and the extension keep their own host adapters until step 5.
describe("consumers of tokens.css", () => {
  const SOURCE_ROOTS = ["web", "mcp-apps", "vscode-extension"].map((name) => resolve(here, "../../..", name, "src"));
  const IMPORTERS = ["web/src/main.tsx"];

  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) return sourceFiles(path);
      return /\.(tsx?|css|html|mjs|cjs|js)$/.test(entry) ? [path] : [];
    });
  }

  it("is imported by web's main.tsx and by nothing else in web, mcp-apps or the extension", () => {
    const importers = SOURCE_ROOTS.flatMap(sourceFiles)
      .filter((file) => !/\.test\.tsx?$/.test(file))
      .filter((file) => /ui-kit\/tokens\.(css|json)|tokens\/tokens\.css/.test(readFileSync(file, "utf8")))
      .map((file) => relative(resolve(here, "../../.."), file).replace(/\/src\//, "/src/"));
    expect(importers).toEqual(IMPORTERS);
  });
});
