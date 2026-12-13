// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
// Port of docs/plans/ledger-v2/tools/contrast.py: the same pairs and
// thresholds, read from tokens.json with the fallback to the first theme and
// the {alias} references resolved per theme. The Python tool stays as the
// reference; the pair counts below are pinned to its counts so a pair dropped
// from the port fails instead of passing quietly.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio, parseColor } from "../lib/contrast.js";

type Pair = readonly [string, string];

const tokensJson = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "tokens.json"), "utf8")) as {
  color: { themes: { id: string }[]; tokens: { name: string; value: string | Record<string, string> }[] };
};
const THEMES = tokensJson.color.themes.map((theme) => theme.id);
const BASE_THEME = THEMES[0] as string;
const TOKENS = new Map(tokensJson.color.tokens.map((token) => [token.name, token.value]));

function valueOf(name: string, theme: string): string {
  const raw = TOKENS.get(name);
  if (raw === undefined) throw new Error(`unknown token ${name}`);
  const value = typeof raw === "string" ? raw : (raw[theme] ?? (raw[BASE_THEME] as string));
  const alias = /^\{(.+)\}$/.exec(value);
  return alias ? valueOf(alias[1] as string, theme) : value;
}

const ratio = (a: string, b: string, theme: string): number =>
  contrastRatio(parseColor(valueOf(a, theme)), parseColor(valueOf(b, theme)));

const GROUNDS = ["color-bg", "color-surface", "color-surface-sunken"] as const;
const TEXT_ROLES = [
  "color-text",
  "color-text-muted",
  "color-accent-text",
  "color-rust-text",
  "color-danger-text",
  "color-cost-down-text",
  "color-cost-up-text",
];
const MARK_ROLES = [
  "color-border-strong",
  "color-accent",
  "color-rust",
  "color-focus",
  "color-cost-up",
  "color-cost-down",
  "color-cost-unknown",
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((index) => `color-series-${index}`),
  ...["success", "error", "interrupted", "denied", "unknown"].map((status) => `color-status-${status}`),
];
const PROMPT = ["identity", "work", "tools", "style", "yours", "skills", "memory", "agents", "workspace", "other"].map(
  (name) => `color-prompt-${name}`,
);

// Text and figures: 4.5:1.
const TEXT_PAIRS: Pair[] = [
  ...TEXT_ROLES.flatMap((role) => GROUNDS.map((ground): Pair => [role, ground])),
  ["color-text", "color-accent-tint"],
  ["color-text", "color-surface-overlay"],
  ["color-text-muted", "color-surface-overlay"],
  ["color-accent-text", "color-accent-tint"],
  ["color-on-accent", "color-accent-fill"],
  ["color-danger-text", "color-danger-tint"],
  ["color-rust-text", "color-rust-tint"],
  ["color-text", "color-rust-tint"],
  ["color-text", "color-danger-tint"],
  ["color-json-key", "color-surface-sunken"],
  ["color-json-literal", "color-surface-sunken"],
  ["color-json-punct", "color-surface-sunken"],
  ["color-on-accent", "color-accent-fill-hover"],
  ["color-on-accent", "color-accent-fill-active"],
];

// Marks, control edges and series colors: 3:1.
const MARK_PAIRS: Pair[] = [
  ...MARK_ROLES.flatMap((role) => ["color-bg", "color-surface"].map((ground): Pair => [role, ground])),
  ["color-border-strong", "color-surface-overlay"],
  ...["success", "error", "interrupted", "denied"].map((status): Pair => [`color-status-${status}`, "color-accent-tint"]),
  ["color-danger-text", "color-surface-sunken"],
  ...PROMPT.flatMap((category) => ["color-surface", "color-bg"].map((ground): Pair => [category, ground])),
];

// High contrast reaches AAA: 7:1 for these text roles on the three grounds
// (cost-up-text is not among them in the Python tool), 4.5:1 for every mark.
const HC_TEXT_ROLES = TEXT_ROLES.slice(0, 6);
const HC_TEXT_PAIRS: Pair[] = HC_TEXT_ROLES.flatMap((role) => GROUNDS.map((ground): Pair => [role, ground]));

// Meanings that must never share a value within a theme.
const MEANING_GROUPS: Record<string, string[]> = {
  status: ["color-status-success", "color-status-error", "color-status-interrupted", "color-status-denied"],
  cost: ["color-cost-up", "color-cost-down"],
  brand: ["color-accent"],
};
// Pairs that must also differ in lightness, so color-blind readers can tell them apart.
const LIGHTNESS_PAIRS: readonly [string, string, number][] = [
  ["color-cost-up", "color-cost-down", 1.6],
  ["color-status-success", "color-status-error", 1.25],
];

// Color tokens no pair above uses, each with the reason it is not a contrast
// subject. A new token is covered by a pair or listed here, never silently skipped.
const NOT_CHECKED: Record<string, string> = {
  "color-border": "A decorative hairline between regions; the control edge color-border-strong carries the 3:1 rule.",
  "color-border-hairline": "An alias of color-border in the standalone app; only the host adapters give it a value of its own.",
  "color-border-frame": "An alias of color-border-strong, which the mark pairs above hold at 3:1.",
  "color-surface-detail": "An alias of color-surface-sunken, a ground the text pairs above check.",
  "color-surface-selected": "An alias of color-accent-tint, a ground the text pairs above check.",
  "color-accent-ink": "An alias of color-accent-fill-hover (its pair with color-on-accent is above). The MCP Apps contrast test checks it as ink on the selected-row ground.",
  "color-wash-hover": "A translucent hover wash over any ground; rgba is not parsed. The component contrast tests in web check text on it.",
  "color-wash-accent-hover": "A translucent accent wash over any ground; rgba is not parsed. The component contrast tests in web check text on it.",
  "color-selection-wash": "The highlight behind selected text, a translucent accent; text keeps its own color on it and the browser draws it.",
  "color-grid-major": "A decorative graph-paper line at 4%, below any contrast threshold by design.",
  "color-grid-minor": "A decorative graph-paper line at 2%, below any contrast threshold by design.",
  "color-scrim": "A translucent layer behind dialogs and drawers, not text or a mark; rgba is not parsed.",
};

// Stand-in roles (migration.md step 4 follow-up): the text each opaque ground
// of the list box, the selection and the severity tags carries. Kept apart from
// TEXT_PAIRS, whose count is pinned to the Python tool's.
const STAND_IN_TEXT_PAIRS: Pair[] = [
  ["color-on-severity-strong", "color-severity-critical"],
  ["color-on-severity-strong", "color-severity-high"],
  ["color-on-severity-strong", "color-selection-ground"],
  ["color-on-severity-pale", "color-severity-medium"],
  ["color-on-severity-pale", "color-severity-low"],
  ["color-on-surface-excluded", "color-surface-excluded"],
  ["color-text", "color-surface-alternative"],
  ["color-text", "color-listbox-ground"],
];

interface PairCheck {
  checked: number;
  failures: string[];
}

function checkPairs(theme: string, pairs: Pair[], need: number): PairCheck {
  const failures: string[] = [];
  for (const [a, b] of pairs) {
    const got = ratio(a, b, theme);
    if (got < need) failures.push(`${theme} ${a} on ${b}: ${got.toFixed(2)} < ${need}`);
  }
  return { checked: pairs.length, failures };
}

function sharedMeanings(theme: string): string[] {
  const seen = new Map<string, { group: string; name: string }>();
  const failures: string[] = [];
  for (const [group, names] of Object.entries(MEANING_GROUPS)) {
    for (const name of names) {
      const value = valueOf(name, theme).toLowerCase();
      const earlier = seen.get(value);
      if (earlier && earlier.group !== group) failures.push(`${theme} ${name} shares ${value} with ${earlier.name}`);
      if (!earlier) seen.set(value, { group, name });
    }
  }
  return failures;
}

describe("the port of contrast.py", () => {
  it("covers the same pairs as the Python tool (counts pinned to its output)", () => {
    expect(THEMES).toEqual(["light", "dark", "paper", "contrast"]);
    expect(TEXT_PAIRS).toHaveLength(35);
    expect(new Set(TEXT_PAIRS.map((pair) => pair.join("|"))).size).toBe(35);
    expect(MARK_PAIRS).toHaveLength(66);
    expect(new Set(MARK_PAIRS.map((pair) => pair.join("|"))).size).toBe(66);
    expect(PROMPT).toHaveLength(10);
    expect(Object.values(MEANING_GROUPS).flat()).toHaveLength(7);
    expect(LIGHTNESS_PAIRS).toHaveLength(2);
    expect(HC_TEXT_PAIRS).toHaveLength(18);
  });
});

describe.each(THEMES)("contrast in the %s theme", (theme) => {
  it("keeps every text pair at 4.5:1", () => {
    const result = checkPairs(theme, TEXT_PAIRS, 4.5);
    expect(result.checked).toBe(35);
    expect(result.failures).toEqual([]);
  });

  it("keeps every mark, control edge and series color at 3:1", () => {
    const result = checkPairs(theme, MARK_PAIRS, 3);
    expect(result.checked).toBe(66);
    expect(result.failures).toEqual([]);
  });

  it("gives the ten prompt categories ten distinct colors", () => {
    const values = PROMPT.map((name) => valueOf(name, theme).toLowerCase());
    expect(values).toHaveLength(10);
    expect(new Set(values).size).toBe(10);
  });

  it("keeps every prompt category off the status, cost and brand colors", () => {
    const reserved = new Map(Object.values(MEANING_GROUPS).flat().map((name) => [valueOf(name, theme).toLowerCase(), name]));
    const clashes = PROMPT.flatMap((name) => {
      const meaning = reserved.get(valueOf(name, theme).toLowerCase());
      return meaning ? [`${theme} ${name} shares its value with ${meaning}`] : [];
    });
    expect(clashes).toEqual([]);
  });

  it("shares no value between the status, cost and brand meanings", () => {
    expect(sharedMeanings(theme)).toEqual([]);
  });

  it("separates cost up from down and success from error by lightness, not hue alone", () => {
    const failures = LIGHTNESS_PAIRS.flatMap(([a, b, need]) => {
      const got = ratio(a, b, theme);
      return got < need ? [`${theme} ${a} vs ${b} lightness ${got.toFixed(2)} < ${need}`] : [];
    });
    expect(failures).toEqual([]);
  });
});

describe.each(THEMES)("stand-in text pairs in the %s theme", (theme) => {
  it("keeps the text on each list box, selection and severity ground at 4.5:1", () => {
    const result = checkPairs(theme, STAND_IN_TEXT_PAIRS, 4.5);
    expect(result.checked).toBe(8);
    expect(result.failures).toEqual([]);
  });
});

describe("contrast in the High contrast theme", () => {
  it("reaches 7:1 for text and 4.5:1 for every mark and control edge", () => {
    const text = checkPairs("contrast", HC_TEXT_PAIRS, 7);
    const marks = checkPairs("contrast", MARK_PAIRS, 4.5);
    expect([text.checked, marks.checked]).toEqual([18, 66]);
    expect([...text.failures, ...marks.failures]).toEqual([]);
  });
});

describe("coverage of the color tokens", () => {
  const used = new Set<string>([
    ...TEXT_PAIRS.flat(),
    ...MARK_PAIRS.flat(),
    ...HC_TEXT_PAIRS.flat(),
    ...STAND_IN_TEXT_PAIRS.flat(),
    ...PROMPT,
    ...Object.values(MEANING_GROUPS).flat(),
    ...LIGHTNESS_PAIRS.flatMap(([a, b]) => [a, b]),
  ]);

  it("checks every color token or lists it as not checked, with a reason", () => {
    const missing = [...TOKENS.keys()].filter((name) => !used.has(name) && !(name in NOT_CHECKED));
    expect(missing).toEqual([]);
  });

  it("keeps the not-checked list honest: real tokens that no pair uses", () => {
    for (const [name, reason] of Object.entries(NOT_CHECKED)) {
      expect(TOKENS.has(name), `${name} exists`).toBe(true);
      expect(used.has(name), `${name} is used by a pair`).toBe(false);
      expect(reason.length).toBeGreaterThan(20);
    }
  });

  it("names only tokens that exist", () => {
    expect([...used].filter((name) => !TOKENS.has(name))).toEqual([]);
  });
});
