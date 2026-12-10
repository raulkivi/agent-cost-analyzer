// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SENTENCE_MODULE = path.resolve(import.meta.dirname, "turn-usage-sentence.ts");
const TSX_LOADER = path.resolve(import.meta.dirname, "../../../../node_modules/tsx/dist/loader.mjs");

// Node reads the locale once, at process start, so a locale other than the
// test run's en-US needs a child process. Figures in the app follow the system
// locale by owner decision (2026-12-10): hard-coding en-US into the formatter
// would fail here.
function sentenceUnder(locale: string): string {
  const script = `
    import { describeTurnUsage } from ${JSON.stringify(SENTENCE_MODULE)};
    const known = (value) => ({ known: true, value });
    console.log(describeTurnUsage({ uncachedInput: known(1234567), cacheWrite: known(0), cacheRead: known(0), output: known(2500), model: "m" }));
  `;
  return execFileSync(process.execPath, ["--import", TSX_LOADER, "--input-type=module", "-e", script], {
    env: { ...process.env, LC_ALL: locale, LANG: locale },
    encoding: "utf8",
  }).trim();
}

describe("describeTurnUsage follows the system locale", () => {
  it("groups digits the en-US way under en-US", () => {
    expect(sentenceUnder("en_US.UTF-8")).toBe("This turn sent 1,234,567 new input tokens, producing 2,500 output tokens using m.");
  });

  it("groups digits the German way under de-DE", () => {
    expect(sentenceUnder("de_DE.UTF-8")).toBe("This turn sent 1.234.567 new input tokens, producing 2.500 output tokens using m.");
  });
});
