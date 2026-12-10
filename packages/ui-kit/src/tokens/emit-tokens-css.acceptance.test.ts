// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { TokensError, emitTokensCss } from "./emit-tokens-css.js";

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
      { name: "shadow-overlay", value: { light: "0 4px 16px rgba(37, 47, 61, 0.18)", dark: "0 4px 16px rgba(0, 0, 0, 0.5)" }, usage: "Overlays." },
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

const GOLDEN = "/* SPDX-FileCopyrightText: 2026 Raul Kivi\n   SPDX-License-Identifier: MIT\n*/\n/* Generated from tokens.json (version 5) by emit-tokens-css. Do not edit by hand. */\nhtml[data-color-mode=\"light\"] {\n  --color-bg:#ebe7e4;\n  --color-accent:#5b7698;\n  --color-focus:var(--color-accent);\n  --color-ring:var(--color-accent);\n  --color-scrim:rgba(11, 15, 20, 0.5);\n  --shadow-overlay:0 4px 16px rgba(37, 47, 61, 0.18);\n}\n\nhtml[data-color-mode=\"dark\"] {\n  --color-bg:#161d27;\n  --color-accent:#5b7698;\n  --color-focus:var(--color-accent);\n  --color-ring:#ffd54a;\n  --color-scrim:rgba(0, 0, 0, 0.6);\n  --shadow-overlay:0 4px 16px rgba(0, 0, 0, 0.5);\n}\n\n:root {\n  --space-1:2px;\n  --radius-none:0;\n  --size-measure:68ch;\n  --font-sans:\"IBM Plex Sans\", system-ui, sans-serif;\n  --font-mono:\"IBM Plex Mono\", ui-monospace, monospace;\n}\n";

const IDENT_MSG =
  "must be a lowercase identifier (letters, digits and single hyphens, starting with a letter)";
const LT = [{ id: "light" }, { id: "dark" }];
const tok = (value: unknown, name: unknown = "color-bg") => ({
  version: 5,
  color: { themes: LT, tokens: [{ name, value }] },
});
const body = (css: string) => css.split("\n").slice(4).join("\n");
function message(input: unknown): string {
  try {
    emitTokensCss(input);
  } catch (error) {
    expect(error).toBeInstanceOf(TokensError);
    return (error as TokensError).message;
  }
  throw new Error("did not throw");
}

describe("success", () => {
  it("T1 golden", () => {
    expect(emitTokensCss(EXAMPLE)).toBe(GOLDEN);
  });
  it("T2 deterministic, no mutation", () => {
    const copy = structuredClone(EXAMPLE);
    expect(emitTokensCss(EXAMPLE)).toBe(emitTokensCss(EXAMPLE));
    expect(EXAMPLE).toEqual(copy);
  });
  it("T3 theme order and value key order", () => {
    const css = emitTokensCss({
      version: 5,
      color: { themes: [{ id: "dark" }, { id: "light" }], tokens: [{ name: "color-bg", value: { light: "#fff", dark: "#000" } }] },
    });
    expect(body(css)).toBe(
      'html[data-color-mode="dark"] {\n  --color-bg:#000;\n}\n\nhtml[data-color-mode="light"] {\n  --color-bg:#fff;\n}\n',
    );
  });
  it("T4 base is the first listed theme", () => {
    const css = emitTokensCss({
      version: 5,
      color: { themes: [{ id: "dark" }, { id: "light" }], tokens: [{ name: "color-bg", value: { dark: "#000" } }] },
    });
    expect(body(css)).toBe(
      'html[data-color-mode="dark"] {\n  --color-bg:#000;\n}\n\nhtml[data-color-mode="light"] {\n  --color-bg:#000;\n}\n',
    );
  });
  it("T5 group order does not follow key order", () => {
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
      'html[data-color-mode="light"] {\n  --color-a:#111;\n  --shadow-a:none;\n}\n\n:root {\n  --space-a:3px;\n  --radius-a:2px;\n  --size-a:1px;\n  --font-sans:a;\n}\n',
    );
  });
  it("T6 single theme, no root tokens", () => {
    const css = emitTokensCss({ version: 5, color: { themes: [{ id: "light" }], tokens: [{ name: "color-bg", value: "#ffffff" }] } });
    expect(body(css)).toBe('html[data-color-mode="light"] {\n  --color-bg:#ffffff;\n}\n');
  });
  it("T7 empty theme", () => {
    const css = emitTokensCss({ version: 5, color: { themes: [{ id: "light" }], tokens: [] } });
    expect(body(css)).toBe('html[data-color-mode="light"] {\n}\n');
  });
  it("T8 empty theme with root tokens", () => {
    const css = emitTokensCss({ version: 5, color: { themes: [{ id: "light" }], tokens: [] }, spacing: { tokens: [{ name: "space-1", value: "2px" }] } });
    expect(body(css)).toBe('html[data-color-mode="light"] {\n}\n\n:root {\n  --space-1:2px;\n}\n');
  });
  it("T9 forward alias", () => {
    const input = { version: 5, color: { themes: [{ id: "light" }], tokens: [{ name: "color-a", value: "{color-b}" }, { name: "color-b", value: "#111111" }] } };
    expect(body(emitTokensCss(input))).toBe('html[data-color-mode="light"] {\n  --color-a:var(--color-b);\n  --color-b:#111111;\n}\n');
  });
  it("T10 version bounds", () => {
    expect(emitTokensCss({ version: 1, color: { themes: [{ id: "a" }], tokens: [] } }).split("\n")[3]).toBe(
      "/* Generated from tokens.json (version 1) by emit-tokens-css. Do not edit by hand. */",
    );
    expect(emitTokensCss({ version: 1000, color: { themes: [{ id: "a" }], tokens: [] } }).split("\n")[3]).toContain("(version 1000)");
  });
  it("T11 families keep order, quotes, commas and hyphenated keys", () => {
    const css = emitTokensCss({ version: 5, color: { themes: [{ id: "a" }], tokens: [] }, type: { families: { mono: "\"M\", a, b", "ui-sans": "'S', c" } } });
    expect(body(css)).toBe('html[data-color-mode="a"] {\n}\n\n:root {\n  --font-mono:"M", a, b;\n  --font-ui-sans:\'S\', c;\n}\n');
  });
  it("T12 ignores metadata", () => {
    const css = emitTokensCss({ name: 3, meta: 7, version: 5, color: { themes: [{ id: "light", name: 4 }], tokens: [{ name: "color-a", value: "#111", usage: 5, extra: { x: 1 } }] }, spacing: { note: 1, tokens: [] }, type: { fonts: 1, groups: "x", families: {} } });
    expect(body(css)).toBe('html[data-color-mode="light"] {\n  --color-a:#111;\n}\n');
  });
  it("T13 inner spaces kept", () => {
    expect(body(emitTokensCss(tok("1px  2px")))).toContain("--color-bg:1px  2px;");
  });
  it("T14 alias in object member, to root token", () => {
    const css = emitTokensCss({ version: 5, color: { themes: LT, tokens: [{ name: "color-a", value: { light: "{space-1}", dark: "#000" } }] }, spacing: { tokens: [{ name: "space-1", value: "2px" }] } });
    expect(body(css)).toBe('html[data-color-mode="light"] {\n  --color-a:var(--space-1);\n}\n\nhtml[data-color-mode="dark"] {\n  --color-a:#000;\n}\n\n:root {\n  --space-1:2px;\n}\n');
  });
});

const cases: [string, unknown, string][] = [
  ["T15 null", null, "tokens: $: must be an object"],
  ["T15 array", [], "tokens: $: must be an object"],
  ["T15 string", "x", "tokens: $: must be an object"],
  ["T15 undefined", undefined, "tokens: $: must be an object"],
  ["T16 unknown key", { version: 5, palette: {} }, "tokens: $.palette: unknown key"],
  ["T16 unknown key beats version", { palette: 1 }, "tokens: $.palette: unknown key"],
  ...([undefined, null, 0, -1, 1001, 1.5, "5", 1e20, NaN, Infinity, -Infinity] as unknown[]).map((v, i): [string, unknown, string] => [
    `T17 version ${i} ${String(v)}`,
    { version: v, color: { themes: LT, tokens: [] } },
    "tokens: $.version: must be an integer from 1 to 1000",
  ]),
  ["T18 color missing", { version: 5 }, "tokens: $.color: is required and must be an object"],
  ["T18 color array", { version: 5, color: [] }, "tokens: $.color: is required and must be an object"],
  ["T18 color null", { version: 5, color: null }, "tokens: $.color: is required and must be an object"],
  ["T19 themes missing", { version: 5, color: { tokens: [] } }, "tokens: $.color.themes: must be a non-empty array"],
  ["T19 themes empty", { version: 5, color: { themes: [], tokens: [] } }, "tokens: $.color.themes: must be a non-empty array"],
  ["T19 themes string", { version: 5, color: { themes: "light", tokens: [] } }, "tokens: $.color.themes: must be a non-empty array"],
  ["T20 theme id uppercase", { version: 5, color: { themes: [{ id: "Light" }], tokens: [] } }, `tokens: $.color.themes[0].id: ${IDENT_MSG}`],
  ["T20 theme id missing", { version: 5, color: { themes: [{ id: "a" }, {}], tokens: [] } }, `tokens: $.color.themes[1].id: ${IDENT_MSG}`],
  ["T20 theme entry string", { version: 5, color: { themes: ["light"], tokens: [] } }, `tokens: $.color.themes[0].id: ${IDENT_MSG}`],
  ["T20 theme id empty", { version: 5, color: { themes: [{ id: "" }], tokens: [] } }, `tokens: $.color.themes[0].id: ${IDENT_MSG}`],
  ["T21 theme duplicate", { version: 5, color: { themes: [{ id: "a" }, { id: "a" }], tokens: [] } }, 'tokens: $.color.themes[1].id: duplicate theme id "a"'],
  ["T22 color.tokens missing", { version: 5, color: { themes: LT } }, "tokens: $.color.tokens: must be an array"],
  ["T23 entry null", { version: 5, color: { themes: LT, tokens: [null] } }, "tokens: $.color.tokens[0]: must be an object"],
  ...(["Color-Bg", "color_bg", "", "-x", "x-", "color--bg", "1x", "color bg", 5] as unknown[]).map((n, i): [string, unknown, string] => [
    `T24 name ${i} ${String(n)}`,
    tok("#fff", n),
    `tokens: $.color.tokens[0].name: ${IDENT_MSG}`,
  ]),
  ["T24 name missing", { version: 5, color: { themes: LT, tokens: [{ value: "#fff" }] } }, `tokens: $.color.tokens[0].name: ${IDENT_MSG}`],
  ["T25 duplicate in group", { version: 5, color: { themes: LT, tokens: [{ name: "color-a", value: "#111" }, { name: "color-a", value: "#222" }] } }, 'tokens: $.color.tokens[1].name: duplicate token name "color-a"'],
  ["T25 duplicate across groups", { version: 5, color: { themes: LT, tokens: [{ name: "space-1", value: "#111" }] }, spacing: { tokens: [{ name: "space-1", value: "2px" }] } }, 'tokens: $.spacing.tokens[0].name: duplicate token name "space-1"'],
  ["T25 duplicate font", { version: 5, color: { themes: LT, tokens: [] }, size: { tokens: [{ name: "font-sans", value: "1px" }] }, type: { families: { sans: "a" } } }, 'tokens: $.type.families.sans: duplicate token name "font-sans"'],
  ...([undefined, null, 5, 1e20, true, ["#fff"]] as unknown[]).map((v, i): [string, unknown, string] => [
    `T26 value type ${i}`,
    tok(v),
    "tokens: $.color.tokens[0].value: must be a string or an object of strings",
  ]),
  ["T27 empty", tok(""), "tokens: $.color.tokens[0].value: is empty"],
  ["T27 blank", tok("   "), "tokens: $.color.tokens[0].value: is empty"],
  ["T27 leading space", tok(" #fff"), "tokens: $.color.tokens[0].value: has leading or trailing whitespace"],
  ["T27 trailing newline", tok("#fff\n"), "tokens: $.color.tokens[0].value: has leading or trailing whitespace"],
  ["T28 var", tok("var(--x)"), 'tokens: $.color.tokens[0].value: must not contain "var("'],
  ["T28 var inside", tok("1px var(--x)"), 'tokens: $.color.tokens[0].value: must not contain "var("'],
  ["T28 VAR upper", tok("VAR(--x)"), 'tokens: $.color.tokens[0].value: must not contain "var("'],
  ["T29 color-mix", tok("color-mix(in srgb, red, blue)"), 'tokens: $.color.tokens[0].value: must not contain "color-mix("'],
  ["T29 COLOR-MIX", tok("COLOR-MIX(x)"), 'tokens: $.color.tokens[0].value: must not contain "color-mix("'],
  ["T29 both", tok("color-mix(in srgb, var(--a), red)"), 'tokens: $.color.tokens[0].value: must not contain "var("'],
  ["T30 semicolon", tok("red;"), 'tokens: $.color.tokens[0].value: must not contain ";"'],
  ["T30 open brace", tok("a{b"), 'tokens: $.color.tokens[0].value: must not contain "{"'],
  ["T30 close brace", tok("a}b"), 'tokens: $.color.tokens[0].value: must not contain "}"'],
  ["T30 comment", tok("x /* y */"), 'tokens: $.color.tokens[0].value: must not contain "/*"'],
  ["T30 semicolon first", tok("a;b{"), 'tokens: $.color.tokens[0].value: must not contain ";"'],
  ["T30 newline", tok("a\nb"), "tokens: $.color.tokens[0].value: must not contain a line break"],
  ["T30 carriage return", tok("a\rb"), "tokens: $.color.tokens[0].value: must not contain a line break"],
  ["T31 unknown theme", tok({ light: "#fff", dark: "#000", paper: "#fff" }), "tokens: $.color.tokens[0].value.paper: is not a declared theme"],
  ["T31 member number", tok({ light: 5 }), "tokens: $.color.tokens[0].value.light: must be a string"],
  ["T31 member empty", tok({ light: "" }), "tokens: $.color.tokens[0].value.light: is empty"],
  ["T31 member var", tok({ light: "#fff", dark: "var(--x)" }), 'tokens: $.color.tokens[0].value.dark: must not contain "var("'],
  ["T31 member order", tok({ dark: "", light: "#fff" }), "tokens: $.color.tokens[0].value.dark: is empty"],
  ["T32 base missing", tok({ dark: "#000" }), 'tokens: $.color.tokens[0].value: has no value for base theme "light"'],
  ["T32 empty object", tok({}), 'tokens: $.color.tokens[0].value: has no value for base theme "light"'],
  ["T32 unknown beats base", tok({ paper: "#fff" }), "tokens: $.color.tokens[0].value.paper: is not a declared theme"],
  ["T33 root object", { version: 5, color: { themes: LT, tokens: [] }, spacing: { tokens: [{ name: "space-1", value: { light: "2px" } }] } }, "tokens: $.spacing.tokens[0].value: must be a string (this group has no themes)"],
  ["T34 alias unknown", tok("{nope}"), 'tokens: $.color.tokens[0].value: refers to unknown token "nope"'],
  ["T34 alias empty", tok("{}"), 'tokens: $.color.tokens[0].value: refers to unknown token ""'],
  ["T35 alias chain", { version: 5, color: { themes: LT, tokens: [{ name: "color-a", value: "{color-b}" }, { name: "color-b", value: "{color-c}" }, { name: "color-c", value: "#111" }] } }, 'tokens: $.color.tokens[0].value: refers to "color-b", which is itself an alias'],
  ["T35 alias self", tok("{color-bg}"), 'tokens: $.color.tokens[0].value: refers to "color-bg", which is itself an alias'],
  ["T35 alias member", { version: 5, color: { themes: LT, tokens: [{ name: "color-a", value: "{color-b}" }, { name: "color-b", value: { light: "#111", dark: "{color-a}" } }] } }, 'tokens: $.color.tokens[0].value: refers to "color-b", which is itself an alias'],
  ["T36 alias partial", tok("x {color-a}"), 'tokens: $.color.tokens[0].value: must not contain "{"'],
  ["T36 alias suffix", tok("{color-a}b"), 'tokens: $.color.tokens[0].value: must not contain "{"'],
  ["T37 type array", { version: 5, color: { themes: LT, tokens: [] }, type: [] }, "tokens: $.type: must be an object"],
  ["T37 families array", { version: 5, color: { themes: LT, tokens: [] }, type: { families: [] } }, "tokens: $.type.families: must be an object"],
  ["T37 family key", { version: 5, color: { themes: LT, tokens: [] }, type: { families: { Sans: "a" } } }, `tokens: $.type.families.Sans: ${IDENT_MSG}`],
  ["T37 family number", { version: 5, color: { themes: LT, tokens: [] }, type: { families: { sans: 5 } } }, "tokens: $.type.families.sans: must be a string"],
  ["T37 family empty", { version: 5, color: { themes: LT, tokens: [] }, type: { families: { sans: "" } } }, "tokens: $.type.families.sans: is empty"],
  ["T37 family semicolon", { version: 5, color: { themes: LT, tokens: [] }, type: { families: { sans: "a;b" } } }, 'tokens: $.type.families.sans: must not contain ";"'],
  ["T38 spacing array", { version: 5, color: { themes: LT, tokens: [] }, spacing: [] }, "tokens: $.spacing: must be an object"],
  ["T38 spacing null", { version: 5, color: { themes: LT, tokens: [] }, spacing: null }, "tokens: $.spacing: must be an object"],
  ["T38 spacing no tokens", { version: 5, color: { themes: LT, tokens: [] }, spacing: {} }, "tokens: $.spacing.tokens: must be an array"],
  ["T38 shadow tokens string", { version: 5, color: { themes: LT, tokens: [] }, shadow: { tokens: "x" } }, "tokens: $.shadow.tokens: must be an array"],
  ["T39 name before value", tok("", "Bad"), `tokens: $.color.tokens[0].name: ${IDENT_MSG}`],
  ["T39 structure before alias", { version: 5, color: { themes: LT, tokens: [{ name: "color-a", value: "{nope}" }, { name: "color-b", value: "" }] } }, "tokens: $.color.tokens[1].value: is empty"],
  ["T39 version before color", { version: 0, color: 5 }, "tokens: $.version: must be an integer from 1 to 1000"],
];

describe("errors", () => {
  it.each(cases)("%s", (_name, input, expected) => {
    expect(message(input)).toBe(expected);
  });
  it("T40 error object", () => {
    try {
      emitTokensCss({ version: 0, color: {} });
      throw new Error("x");
    } catch (error) {
      expect(error).toBeInstanceOf(TokensError);
      expect(error).toBeInstanceOf(Error);
      const e = error as TokensError;
      expect(e.name).toBe("TokensError");
      expect(e.path).toBe("$.version");
      expect(e.reason).toBe("must be an integer from 1 to 1000");
      expect(e.message).toBe("tokens: $.version: must be an integer from 1 to 1000");
    }
  });
});
