// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { emitTokensCss, TokensError } from "./emit-tokens-css.js";

const IDENT = "must be a lowercase identifier (letters, digits and single hyphens, starting with a letter)";
const LT = [{ id: "light" }, { id: "dark" }];
// A minimal valid input with one color token; `value` and `name` are the thing under test.
const tok = (value: unknown, name: unknown = "color-bg") => ({
  version: 5,
  color: { themes: LT, tokens: [{ name, value }] },
});
// The output without the 4 banner lines.
const body = (css: string) => css.split("\n").slice(4).join("\n");
// Message of the TokensError that `emitTokensCss(input)` throws; fails if it throws something else or nothing.
function message(input: unknown): string {
  try {
    emitTokensCss(input);
  } catch (error) {
    expect(error).toBeInstanceOf(TokensError);
    return (error as TokensError).message;
  }
  throw new Error("did not throw");
}

const EXAMPLE = {
  name: "Mini",
  version: 5,
  meta: { source: "github", paths: { tokens: ["a.css"] } },
  color: {
    themes: [
      { id: "light", name: "Light" },
      { id: "dark", name: "Dark" },
    ],
    tokens: [
      { name: "color-bg", value: { light: "#ebe7e4", dark: "#161d27" }, usage: "Page ground." },
      { name: "color-accent", value: { light: "#5b7698" }, usage: "Accent." },
      { name: "color-focus", value: "{color-accent}", usage: "Focus ring." },
      { name: "color-ring", value: { light: "{color-accent}", dark: "#ffd54a" }, usage: "Ring." },
      { name: "color-scrim", value: { light: "rgba(11, 15, 20, 0.5)", dark: "rgba(0, 0, 0, 0.6)" }, usage: "Scrim." },
    ],
  },
  shadow: {
    tokens: [
      {
        name: "shadow-overlay",
        value: { light: "0 4px 16px rgba(37, 47, 61, 0.18)", dark: "0 4px 16px rgba(0, 0, 0, 0.5)" },
        usage: "Overlays.",
      },
    ],
  },
  spacing: { note: "space-N = 2N px", tokens: [{ name: "space-1", value: "2px", usage: "Gap." }] },
  radius: { tokens: [{ name: "radius-none", value: "0", usage: "Square." }] },
  size: { tokens: [{ name: "size-measure", value: "68ch", usage: "Prose." }] },
  type: {
    fonts: [],
    families: {
      sans: "\"IBM Plex Sans\", system-ui, sans-serif",
      mono: "\"IBM Plex Mono\", ui-monospace, monospace",
    },
    groups: [{ name: "Text", styles: [{ name: "body", fontSize: "13px", fontWeight: 400 }] }],
  },
};

const EXPECTED_EXAMPLE = `/* SPDX-FileCopyrightText: 2026 Raul Kivi
   SPDX-License-Identifier: MIT
*/
/* Generated from tokens.json (version 5) by emit-tokens-css. Do not edit by hand. */
html[data-color-mode="light"] {
  --color-bg:#ebe7e4;
  --color-accent:#5b7698;
  --color-focus:var(--color-accent);
  --color-ring:var(--color-accent);
  --color-scrim:rgba(11, 15, 20, 0.5);
  --shadow-overlay:0 4px 16px rgba(37, 47, 61, 0.18);
}

html[data-color-mode="dark"] {
  --color-bg:#161d27;
  --color-accent:#5b7698;
  --color-focus:var(--color-accent);
  --color-ring:#ffd54a;
  --color-scrim:rgba(0, 0, 0, 0.6);
  --shadow-overlay:0 4px 16px rgba(0, 0, 0, 0.5);
}

:root {
  --space-1:2px;
  --radius-none:0;
  --size-measure:68ch;
  --font-sans:"IBM Plex Sans", system-ui, sans-serif;
  --font-mono:"IBM Plex Mono", ui-monospace, monospace;
}
`;

describe("emitTokensCss", () => {
  it("T1 emits the full example output character for character", () => {
    expect(emitTokensCss(EXAMPLE)).toBe(EXPECTED_EXAMPLE);
  });

  it("T2 is deterministic and does not mutate its input", () => {
    const clone = structuredClone(EXAMPLE);
    const first = emitTokensCss(EXAMPLE);
    const second = emitTokensCss(EXAMPLE);
    expect(second).toBe(first);
    expect(EXAMPLE).toEqual(clone);
  });

  it("T3 follows the theme list order, not the value object key order", () => {
    const css = emitTokensCss({
      version: 5,
      color: {
        themes: [{ id: "dark" }, { id: "light" }],
        tokens: [{ name: "color-bg", value: { light: "#fff", dark: "#000" } }],
      },
    });
    expect(body(css)).toBe(
      `html[data-color-mode="dark"] {\n  --color-bg:#000;\n}\n\nhtml[data-color-mode="light"] {\n  --color-bg:#fff;\n}\n`,
    );
  });

  it("T4 falls back to the base theme when a theme key is missing", () => {
    const css = emitTokensCss({
      version: 5,
      color: {
        themes: [{ id: "dark" }, { id: "light" }],
        tokens: [{ name: "color-bg", value: { dark: "#000" } }],
      },
    });
    expect(body(css)).toBe(
      `html[data-color-mode="dark"] {\n  --color-bg:#000;\n}\n\nhtml[data-color-mode="light"] {\n  --color-bg:#000;\n}\n`,
    );
  });

  it("T5 keeps the fixed group order regardless of the input key order", () => {
    const css = emitTokensCss({
      type: { families: { sans: "a" } },
      size: { tokens: [{ name: "size-a", value: "1px" }] },
      radius: { tokens: [{ name: "radius-a", value: "2px" }] },
      spacing: { tokens: [{ name: "space-a", value: "3px" }] },
      shadow: { tokens: [{ name: "shadow-a", value: "none" }] },
      color: { themes: [{ id: "light" }], tokens: [{ name: "color-a", value: "#111" }] },
      version: 5,
    });
    expect(body(css)).toBe(
      `html[data-color-mode="light"] {\n  --color-a:#111;\n  --shadow-a:none;\n}\n\n:root {\n  --space-a:3px;\n  --radius-a:2px;\n  --size-a:1px;\n  --font-sans:a;\n}\n`,
    );
  });

  it("T6 writes no :root block when it has no lines", () => {
    const css = emitTokensCss({
      version: 5,
      color: { themes: [{ id: "light" }], tokens: [{ name: "color-bg", value: "#ffffff" }] },
    });
    expect(body(css)).toBe(`html[data-color-mode="light"] {\n  --color-bg:#ffffff;\n}\n`);
  });

  it("T7 writes an empty theme block when the theme has no tokens", () => {
    const css = emitTokensCss({
      version: 5,
      color: { themes: [{ id: "light" }], tokens: [] },
    });
    expect(body(css)).toBe(`html[data-color-mode="light"] {\n}\n`);
  });

  it("T8 writes :root for the non-themed groups", () => {
    const css = emitTokensCss({
      version: 5,
      color: { themes: [{ id: "light" }], tokens: [] },
      spacing: { tokens: [{ name: "space-1", value: "2px" }] },
    });
    expect(body(css)).toBe(`html[data-color-mode="light"] {\n}\n\n:root {\n  --space-1:2px;\n}\n`);
  });

  it("T9 resolves an alias that points at a later token", () => {
    const css = emitTokensCss({
      version: 5,
      color: {
        themes: [{ id: "light" }],
        tokens: [
          { name: "color-a", value: "{color-b}" },
          { name: "color-b", value: "#111111" },
        ],
      },
    });
    expect(body(css)).toBe(`html[data-color-mode="light"] {\n  --color-a:var(--color-b);\n  --color-b:#111111;\n}\n`);
  });

  it("T10 prints the version in the banner", () => {
    const one = emitTokensCss({ version: 1, color: { themes: [{ id: "a" }], tokens: [] } });
    expect(one.split("\n")[3]).toBe(
      "/* Generated from tokens.json (version 1) by emit-tokens-css. Do not edit by hand. */",
    );
    const thousand = emitTokensCss({ version: 1000, color: { themes: [{ id: "a" }], tokens: [] } });
    expect(thousand.split("\n")[3]).toContain("(version 1000)");
  });

  it("T11 writes families as font-<key> tokens in key order", () => {
    const css = emitTokensCss({
      version: 5,
      color: { themes: [{ id: "a" }], tokens: [] },
      type: { families: { mono: "\"M\", a, b", "ui-sans": "'S', c" } },
    });
    expect(body(css)).toBe(
      `html[data-color-mode="a"] {\n}\n\n:root {\n  --font-mono:"M", a, b;\n  --font-ui-sans:'S', c;\n}\n`,
    );
  });

  it("T12 ignores metadata and empty groups", () => {
    const css = emitTokensCss({
      name: 3,
      meta: 7,
      version: 5,
      color: {
        themes: [{ id: "light", name: 4 }],
        tokens: [{ name: "color-a", value: "#111", usage: 5, extra: { x: 1 } }],
      },
      spacing: { note: 1, tokens: [] },
      type: { fonts: 1, groups: "x", families: {} },
    });
    expect(body(css)).toBe(`html[data-color-mode="light"] {\n  --color-a:#111;\n}\n`);
  });

  it("T13 keeps inner spaces in values", () => {
    const css = emitTokensCss(tok("1px  2px"));
    expect(body(css)).toContain("--color-bg:1px  2px;");
  });

  it("T14 resolves aliases inside per-theme members", () => {
    const css = emitTokensCss({
      version: 5,
      color: {
        themes: LT,
        tokens: [{ name: "color-a", value: { light: "{space-1}", dark: "#000" } }],
      },
      spacing: { tokens: [{ name: "space-1", value: "2px" }] },
    });
    expect(body(css)).toBe(
      `html[data-color-mode="light"] {\n  --color-a:var(--space-1);\n}\n\nhtml[data-color-mode="dark"] {\n  --color-a:#000;\n}\n\n:root {\n  --space-1:2px;\n}\n`,
    );
  });

  it.each<[string, unknown, string, string]>([
    ["null", null, "$", "must be an object"],
    ["an array", [], "$", "must be an object"],
    ["a string", "x", "$", "must be an object"],
    ["undefined", undefined, "$", "must be an object"],
  ])("T15 rejects %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ["palette after version", { version: 5, palette: {} }, "$.palette", "unknown key"],
    ["palette before version", { palette: 1 }, "$.palette", "unknown key"],
  ])("T16 rejects the unknown key %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ["undefined", { version: undefined, color: { themes: LT, tokens: [] } }, "$.version", "must be an integer from 1 to 1000"],
    ["null", { version: null, color: { themes: LT, tokens: [] } }, "$.version", "must be an integer from 1 to 1000"],
    ["0", { version: 0, color: { themes: LT, tokens: [] } }, "$.version", "must be an integer from 1 to 1000"],
    ["-1", { version: -1, color: { themes: LT, tokens: [] } }, "$.version", "must be an integer from 1 to 1000"],
    ["1001", { version: 1001, color: { themes: LT, tokens: [] } }, "$.version", "must be an integer from 1 to 1000"],
    ["1.5", { version: 1.5, color: { themes: LT, tokens: [] } }, "$.version", "must be an integer from 1 to 1000"],
    ['"5"', { version: "5", color: { themes: LT, tokens: [] } }, "$.version", "must be an integer from 1 to 1000"],
    ["1e20", { version: 1e20, color: { themes: LT, tokens: [] } }, "$.version", "must be an integer from 1 to 1000"],
    ["NaN", { version: NaN, color: { themes: LT, tokens: [] } }, "$.version", "must be an integer from 1 to 1000"],
    ["Infinity", { version: Infinity, color: { themes: LT, tokens: [] } }, "$.version", "must be an integer from 1 to 1000"],
    ["-Infinity", { version: -Infinity, color: { themes: LT, tokens: [] } }, "$.version", "must be an integer from 1 to 1000"],
  ])("T17 rejects version %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ["missing", { version: 5 }, "$.color", "is required and must be an object"],
    ["an array", { version: 5, color: [] }, "$.color", "is required and must be an object"],
    ["null", { version: 5, color: null }, "$.color", "is required and must be an object"],
  ])("T18 rejects a bad color group (%s)", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ["missing themes", { version: 5, color: { tokens: [] } }, "$.color.themes", "must be a non-empty array"],
    ["empty themes", { version: 5, color: { themes: [] } }, "$.color.themes", "must be a non-empty array"],
    ["themes as a string", { version: 5, color: { themes: "light" } }, "$.color.themes", "must be a non-empty array"],
  ])("T19 rejects %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ["uppercase id", { version: 5, color: { themes: [{ id: "Light" }], tokens: [] } }, "$.color.themes[0].id", IDENT],
    ["missing id", { version: 5, color: { themes: [{ id: "a" }, {}], tokens: [] } }, "$.color.themes[1].id", IDENT],
    ["theme as a string", { version: 5, color: { themes: ["light"], tokens: [] } }, "$.color.themes[0].id", IDENT],
    ["empty id", { version: 5, color: { themes: [{ id: "" }], tokens: [] } }, "$.color.themes[0].id", IDENT],
  ])("T20 rejects %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    [
      "duplicate theme id",
      { version: 5, color: { themes: [{ id: "a" }, { id: "a" }], tokens: [] } },
      "$.color.themes[1].id",
      'duplicate theme id "a"',
    ],
  ])("T21 rejects %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ["missing tokens", { version: 5, color: { themes: LT } }, "$.color.tokens", "must be an array"],
  ])("T22 rejects %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ["null entry", { version: 5, color: { themes: LT, tokens: [null] } }, "$.color.tokens[0]", "must be an object"],
  ])("T23 rejects %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ...["Color-Bg", "color_bg", "", "-x", "x-", "color--bg", "1x", "color bg", 5].map(
      (name): [string, unknown, string, string] => [JSON.stringify(name), tok("#fff", name), "$.color.tokens[0].name", IDENT],
    ),
    ["missing name", { version: 5, color: { themes: LT, tokens: [{ value: "#fff" }] } }, "$.color.tokens[0].name", IDENT],
  ])("T24 rejects the name %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    [
      "duplicate in the same group",
      {
        version: 5,
        color: {
          themes: LT,
          tokens: [
            { name: "color-a", value: "#111" },
            { name: "color-a", value: "#222" },
          ],
        },
      },
      "$.color.tokens[1].name",
      'duplicate token name "color-a"',
    ],
    [
      "duplicate across groups",
      {
        version: 5,
        color: { themes: LT, tokens: [{ name: "space-1", value: "#111" }] },
        spacing: { tokens: [{ name: "space-1", value: "2px" }] },
      },
      "$.spacing.tokens[0].name",
      'duplicate token name "space-1"',
    ],
    [
      "family clashes with a token name",
      {
        version: 5,
        color: { themes: LT, tokens: [] },
        size: { tokens: [{ name: "font-sans", value: "1px" }] },
        type: { families: { sans: "a" } },
      },
      "$.type.families.sans",
      'duplicate token name "font-sans"',
    ],
  ])("T25 rejects %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>(
    [undefined, null, 5, 1e20, true, ["#fff"]].map(
      (value): [string, unknown, string, string] => [
        JSON.stringify(value),
        tok(value),
        "$.color.tokens[0].value",
        "must be a string or an object of strings",
      ],
    ),
  )("T26 rejects the value %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ['""', tok(""), "$.color.tokens[0].value", "is empty"],
    ['"   "', tok("   "), "$.color.tokens[0].value", "is empty"],
    ['" #fff"', tok(" #fff"), "$.color.tokens[0].value", "has leading or trailing whitespace"],
    ['"#fff\\n"', tok("#fff\n"), "$.color.tokens[0].value", "has leading or trailing whitespace"],
  ])("T27 rejects the value %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ['"var(--x)"', tok("var(--x)"), "$.color.tokens[0].value", 'must not contain "var("'],
    ['"1px var(--x)"', tok("1px var(--x)"), "$.color.tokens[0].value", 'must not contain "var("'],
    ['"VAR(--x)"', tok("VAR(--x)"), "$.color.tokens[0].value", 'must not contain "var("'],
  ])("T28 rejects the value %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    [
      '"color-mix(...)"',
      tok("color-mix(in srgb, red, blue)"),
      "$.color.tokens[0].value",
      'must not contain "color-mix("',
    ],
    ['"COLOR-MIX(x)"', tok("COLOR-MIX(x)"), "$.color.tokens[0].value", 'must not contain "color-mix("'],
    [
      '"color-mix with var(" (var( is checked first)',
      tok("color-mix(in srgb, var(--a), red)"),
      "$.color.tokens[0].value",
      'must not contain "var("',
    ],
  ])("T29 rejects the value %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ['"red;"', tok("red;"), "$.color.tokens[0].value", 'must not contain ";"'],
    ['"a;b{" (; checked first)', tok("a;b{"), "$.color.tokens[0].value", 'must not contain ";"'],
    ['"a{b"', tok("a{b"), "$.color.tokens[0].value", 'must not contain "{"'],
    ['"a}b"', tok("a}b"), "$.color.tokens[0].value", 'must not contain "}"'],
    ['"x /* y */"', tok("x /* y */"), "$.color.tokens[0].value", 'must not contain "/*"'],
    ['"a\\nb"', tok("a\nb"), "$.color.tokens[0].value", "must not contain a line break"],
    ['"a\\rb"', tok("a\rb"), "$.color.tokens[0].value", "must not contain a line break"],
  ])("T30 rejects the value %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    [
      "undeclared theme key",
      tok({ light: "#fff", dark: "#000", paper: "#fff" }),
      "$.color.tokens[0].value.paper",
      "is not a declared theme",
    ],
    ["non-string member", tok({ light: 5 }), "$.color.tokens[0].value.light", "must be a string"],
    ["empty member", tok({ light: "" }), "$.color.tokens[0].value.light", "is empty"],
    [
      "member with var(",
      tok({ light: "#fff", dark: "var(--x)" }),
      "$.color.tokens[0].value.dark",
      'must not contain "var("',
    ],
    [
      "members checked in key order",
      tok({ dark: "", light: "#fff" }),
      "$.color.tokens[0].value.dark",
      "is empty",
    ],
  ])("T31 rejects the object value %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ["missing base key", tok({ dark: "#000" }), "$.color.tokens[0].value", 'has no value for base theme "light"'],
    ["empty object", tok({}), "$.color.tokens[0].value", 'has no value for base theme "light"'],
    [
      "unknown key reported first",
      tok({ paper: "#fff" }),
      "$.color.tokens[0].value.paper",
      "is not a declared theme",
    ],
  ])("T32 rejects the object value %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    [
      "object value in an unthemed group",
      {
        version: 5,
        color: { themes: LT, tokens: [] },
        spacing: { tokens: [{ name: "space-1", value: { light: "2px" } }] },
      },
      "$.spacing.tokens[0].value",
      "must be a string (this group has no themes)",
    ],
  ])("T33 rejects %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ["unknown target", tok("{nope}"), "$.color.tokens[0].value", 'refers to unknown token "nope"'],
    ["empty target", tok("{}"), "$.color.tokens[0].value", 'refers to unknown token ""'],
  ])("T34 rejects the alias %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    [
      "target is itself an alias",
      {
        version: 5,
        color: {
          themes: LT,
          tokens: [
            { name: "color-a", value: "{color-b}" },
            { name: "color-b", value: "{color-c}" },
            { name: "color-c", value: "#111" },
          ],
        },
      },
      "$.color.tokens[0].value",
      'refers to "color-b", which is itself an alias',
    ],
    ["token aliases itself", tok("{color-bg}"), "$.color.tokens[0].value", 'refers to "color-bg", which is itself an alias'],
    [
      "target has an alias member",
      {
        version: 5,
        color: {
          themes: LT,
          tokens: [
            { name: "color-a", value: "{color-b}" },
            { name: "color-b", value: { light: "#111", dark: "{color-a}" } },
          ],
        },
      },
      "$.color.tokens[0].value",
      'refers to "color-b", which is itself an alias',
    ],
  ])("T35 rejects the alias %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ['"x {color-a}"', tok("x {color-a}"), "$.color.tokens[0].value", 'must not contain "{"'],
    ['"{color-a}b"', tok("{color-a}b"), "$.color.tokens[0].value", 'must not contain "{"'],
  ])("T36 rejects the value %s (not a whole-value alias)", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ["type is an array", { version: 5, color: { themes: LT, tokens: [] }, type: [] }, "$.type", "must be an object"],
    [
      "families is an array",
      { version: 5, color: { themes: LT, tokens: [] }, type: { families: [] } },
      "$.type.families",
      "must be an object",
    ],
    [
      "non-identifier family key",
      { version: 5, color: { themes: LT, tokens: [] }, type: { families: { Sans: "a" } } },
      "$.type.families.Sans",
      IDENT,
    ],
    [
      "non-string family value",
      { version: 5, color: { themes: LT, tokens: [] }, type: { families: { sans: 5 } } },
      "$.type.families.sans",
      "must be a string",
    ],
    [
      "empty family value",
      { version: 5, color: { themes: LT, tokens: [] }, type: { families: { sans: "" } } },
      "$.type.families.sans",
      "is empty",
    ],
    [
      "family value with a semicolon",
      { version: 5, color: { themes: LT, tokens: [] }, type: { families: { sans: "a;b" } } },
      "$.type.families.sans",
      'must not contain ";"',
    ],
  ])("T37 rejects %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ["spacing is an array", { version: 5, color: { themes: LT, tokens: [] }, spacing: [] }, "$.spacing", "must be an object"],
    ["spacing is null", { version: 5, color: { themes: LT, tokens: [] }, spacing: null }, "$.spacing", "must be an object"],
    [
      "spacing without tokens",
      { version: 5, color: { themes: LT, tokens: [] }, spacing: {} },
      "$.spacing.tokens",
      "must be an array",
    ],
    [
      "shadow tokens not an array",
      { version: 5, color: { themes: LT, tokens: [] }, shadow: { tokens: "x" } },
      "$.shadow.tokens",
      "must be an array",
    ],
  ])("T38 rejects %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it.each<[string, unknown, string, string]>([
    ["name checked before value", tok("", "Bad"), "$.color.tokens[0].name", IDENT],
    [
      "all values are read before aliases are resolved",
      {
        version: 5,
        color: {
          themes: LT,
          tokens: [
            { name: "color-a", value: "{nope}" },
            { name: "color-b", value: "" },
          ],
        },
      },
      "$.color.tokens[1].value",
      "is empty",
    ],
    [
      "version checked before color",
      { version: 0, color: 5 },
      "$.version",
      "must be an integer from 1 to 1000",
    ],
  ])("T39 rejects %s", (_label, input, path, reason) => {
    expect(message(input)).toBe(`tokens: ${path}: ${reason}`);
  });

  it("T40 exposes path, reason and name on the error object", () => {
    let caught: unknown;
    try {
      emitTokensCss({ version: 0, color: {} });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(TokensError);
    expect(caught).toBeInstanceOf(Error);
    expect((caught as TokensError).name).toBe("TokensError");
    expect((caught as TokensError).path).toBe("$.version");
    expect((caught as TokensError).reason).toBe("must be an integer from 1 to 1000");
    expect((caught as TokensError).message).toBe("tokens: $.version: must be an integer from 1 to 1000");
  });
});