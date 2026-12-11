// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 5, migration step 4a: the stylelint config enforces the color rules on component CSS only.
import assert from "node:assert/strict";
import { test } from "node:test";
import stylelint from "stylelint";
import config from "../stylelint.config.mjs";

async function lint(code) {
  const { results } = await stylelint.lint({ code, config });
  return results[0].warnings.map((warning) => ({
    rule: warning.rule,
    line: warning.line,
  }));
}

test("the config enables exactly the two color rules", () => {
  assert.deepEqual(Object.keys(config.rules).sort(), [
    "color-no-hex",
    "function-disallowed-list",
  ]);
  assert.deepEqual(config.rules["function-disallowed-list"], ["color-mix"]);
});

test("a component rule with a hex color and one with color-mix() are reported", async () => {
  const warnings = await lint(
    [
      ".card { color: #fff; }",
      ".tint { background: color-mix(in srgb, red 50%, transparent); }",
    ].join("\n"),
  );

  assert.deepEqual(warnings, [
    { rule: "color-no-hex", line: 1 },
    { rule: "function-disallowed-list", line: 2 },
  ]);
});

test("a custom-property definition with a hex or color-mix() is not reported", async () => {
  const warnings = await lint(
    [
      ":root {",
      "  --color-bg: #f2f2f3;",
      "  --shadow-sm: 0 1px 2px color-mix(in srgb, #2b2b2d 14%, transparent);",
      "}",
    ].join("\n"),
  );

  assert.deepEqual(warnings, []);
});

test("only the component rule is reported when a definition sits beside it", async () => {
  const warnings = await lint(
    [":root { --color-bg: #f2f2f3; }", ".card { color: #fff; }"].join("\n"),
  );

  assert.deepEqual(warnings, [{ rule: "color-no-hex", line: 2 }]);
});
