// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const PACKAGE_DIR = path.resolve(import.meta.dirname, "../..");
const COMPONENT = path.resolve(import.meta.dirname, "SystemPromptBreakdown.tsx");
const TSX_LOADER = path.resolve(PACKAGE_DIR, "../../node_modules/tsx/dist/loader.mjs");

// Node reads the locale once, at process start, so a locale other than the
// test run's en-US needs a child process that renders the real component.
// Figures in the app follow the system locale by owner decision (2026-12-10):
// hard-coding en-US into the component would fail here.
function renderedTokenCountUnder(locale: string): string | undefined {
  const script = `
    import { renderToStaticMarkup } from "react-dom/server";
    import { createElement } from "react";
    import { SystemPromptBreakdown } from ${JSON.stringify(COMPONENT)};
    const components = [{ kind: "built-in", label: "Base", tokenCount: { known: true, value: 1234567 } }];
    console.log(renderToStaticMarkup(createElement(SystemPromptBreakdown, { components })).match(/1[.,\\u00a0\\u202f ]234[.,\\u00a0\\u202f ]567/)?.[0]);
  `;
  const out = execFileSync(process.execPath, ["--import", TSX_LOADER, "--input-type=module", "-e", script], {
    cwd: PACKAGE_DIR,
    env: { ...process.env, LC_ALL: locale, LANG: locale },
    encoding: "utf8",
  }).trim();
  return out === "undefined" ? undefined : out;
}

describe("SystemPromptBreakdown follows the system locale", () => {
  it("groups digits the en-US way under en-US", () => {
    expect(renderedTokenCountUnder("en_US.UTF-8")).toBe("1,234,567");
  });

  it("groups digits the German way under de-DE", () => {
    expect(renderedTokenCountUnder("de_DE.UTF-8")).toBe("1.234.567");
  });
});
