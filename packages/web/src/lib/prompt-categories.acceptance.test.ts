// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PROMPT_CATEGORIES,
  categoryOfPath,
  categoryOfTag,
  categoryOfUntagged,
} from "./prompt-categories.js";
import { parseSystemPrompt } from "./system-prompt-parser.js";
import type { PromptNode } from "./system-prompt-parser.js";

const TABLE: ReadonlyArray<readonly [string, string]> = [
  ["securityRequirements", "identity"],
  ["coding_agent_instructions", "work"],
  ["Before_the_first_edit", "work"],
  ["Frontend_guidance", "work"],
  ["build_with_empathy", "work"],
  ["design_instructions", "work"],
  ["color_and_type", "work"],
  ["implementationDiscipline", "work"],
  ["toolUseInstructions", "tools"],
  ["toolSearchInstructions", "tools"],
  ["communicationStyle", "style"],
  ["outputFormatting", "style"],
  ["instructions", "yours"],
  ["skills", "skills"],
  ["skill", "skills"],
  ["memoryInstructions", "memory"],
  ["memoryGuidelines", "memory"],
  ["memoryScopes", "memory"],
  ["agents", "agents"],
  ["agent", "agents"],
  ["environment_info", "workspace"],
  ["notebookInstructions", "tools"],
  ["parallelizationStrategy", "tools"],
  ["semantic_search_requirements", "tools"],
  ["fileLinkification", "style"],
  ["communicationExamples", "style"],
  ["operationalSafety", "identity"],
  ["attachment", "workspace"],
];
const TABLE_MAP = new Map<string, string>(TABLE);

const EXPECTED_ORDER = [
  ["identity", "Identity and policy"],
  ["work", "How to work"],
  ["tools", "Tools"],
  ["style", "Response style"],
  ["yours", "Your additions"],
  ["skills", "Skills"],
  ["memory", "Memory"],
  ["agents", "Agents"],
  ["workspace", "Workspace context"],
  ["other", "Other"],
];

function tokenNames(): Set<string> {
  // vitest runs from packages/web.
  const url = resolve(process.cwd(), "../ui-kit/src/tokens/tokens.json");
  const names = new Set<string>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") {
      const rec = value as Record<string, unknown>;
      if (typeof rec.name === "string") names.add(rec.name);
      Object.values(rec).forEach(walk);
    }
  };
  walk(JSON.parse(readFileSync(url, "utf8")));
  return names;
}

describe("PROMPT_CATEGORIES", () => {
  it("has ten entries in the design order with labels", () => {
    expect(PROMPT_CATEGORIES.map((c) => [c.id, c.label])).toEqual(EXPECTED_ORDER);
  });
  it("has unique ids and token names --color-prompt-<id>", () => {
    expect(new Set(PROMPT_CATEGORIES.map((c) => c.id)).size).toBe(10);
    for (const c of PROMPT_CATEGORIES) expect(c.token).toBe(`--color-prompt-${c.id}`);
  });
  it("names a token in tokens.json for every category", () => {
    const names = tokenNames();
    for (const c of PROMPT_CATEGORIES) expect(names.has(c.token.slice(2))).toBe(true);
  });
  it("ends with other", () => {
    expect(PROMPT_CATEGORIES[9]?.id).toBe("other");
  });
});

describe("categoryOfTag", () => {
  it.each(TABLE)("maps %s to %s", (tag, id) => {
    expect(categoryOfTag(tag)).toBe(id);
  });
  it.each([
    "file", "name", "description",
    "instruction", "preamble",
    "somethingNew",
  ])("maps the unlisted tag %s to other", (tag) => {
    expect(categoryOfTag(tag)).toBe("other");
  });
  it("is case-sensitive", () => {
    expect(categoryOfTag("toolUseInstructions")).toBe("tools");
    expect(categoryOfTag("TOOLUSEINSTRUCTIONS")).toBe("other");
    expect(categoryOfTag("tooluseinstructions")).toBe("other");
    expect(categoryOfTag("Instructions")).toBe("other");
    expect(categoryOfTag("before_the_first_edit")).toBe("other");
    expect(categoryOfTag("frontend_guidance")).toBe("other");
  });
  it("does not trim", () => {
    expect(categoryOfTag(" instructions")).toBe("other");
    expect(categoryOfTag("instructions ")).toBe("other");
    expect(categoryOfTag("instructions\n")).toBe("other");
    expect(categoryOfTag("\tinstructions")).toBe("other");
  });
  it("does not match tags carrying attributes, brackets or a prefix", () => {
    expect(categoryOfTag('instructions filePath="a"')).toBe("other");
    expect(categoryOfTag("<instructions>")).toBe("other");
    expect(categoryOfTag("ns:instructions")).toBe("other");
    expect(categoryOfTag("x.instructions")).toBe("other");
  });
  it("maps empty and whitespace-only strings to other", () => {
    expect(categoryOfTag("")).toBe("other");
    expect(categoryOfTag("   ")).toBe("other");
    expect(categoryOfTag("\n\t")).toBe("other");
  });
  it.each([
    "__proto__", "constructor", "toString", "hasOwnProperty", "valueOf", "prototype",
    "isPrototypeOf", "__defineGetter__",
  ])("maps the object property name %s to other", (tag) => {
    expect(categoryOfTag(tag)).toBe("other");
  });
  it("accepts a tag of exactly 256 characters and rejects 257", () => {
    expect(categoryOfTag("a".repeat(256))).toBe("other");
    expect(() => categoryOfTag("a".repeat(257))).toThrow(RangeError);
  });
  it("rejects a far longer tag with RangeError", () => {
    expect(() => categoryOfTag("a".repeat(1_000_000))).toThrow(RangeError);
  });
  it("checks length before lookup (a long tag starting with a known name)", () => {
    expect(() => categoryOfTag("instructions" + "x".repeat(300))).toThrow(RangeError);
  });
  it.each([undefined, null, 1, 0, NaN, {}, [], true, Symbol("s")])(
    "throws TypeError for non-string %s",
    (value) => {
      expect(() => categoryOfTag(value as unknown as string)).toThrow(TypeError);
    },
  );
});

describe("categoryOfPath", () => {
  it("returns the category of a single top-level tag", () => {
    expect(categoryOfPath(["toolUseInstructions"])).toBe("tools");
    expect(categoryOfPath(["unknownTag"])).toBe("other");
  });
  it("returns the top-level ancestor's category, whatever the subpart tags are", () => {
    expect(categoryOfPath(["Frontend_guidance", "build_with_empathy"])).toBe("work");
    expect(categoryOfPath(["toolUseInstructions", "securityRequirements"])).toBe("tools");
    expect(categoryOfPath(["instructions", "environment_info", "outputFormatting"])).toBe("yours");
    expect(categoryOfPath(["unknownTag", "toolUseInstructions"])).toBe("other");
    expect(categoryOfPath(["securityRequirements", "unknownTag", "x"])).toBe("identity");
    expect(categoryOfPath(["environment_info", "instructions"])).toBe("workspace");
    expect(categoryOfPath(["skills", "skill"])).toBe("skills");
    expect(categoryOfPath(["instructions", "skill"])).toBe("yours");
    expect(categoryOfPath(["memoryInstructions", "agent"])).toBe("memory");
    expect(categoryOfPath(["toolUseInstructions", "memoryScopes"])).toBe("tools");
    expect(categoryOfPath(["agents", "instructions"])).toBe("agents");
    expect(categoryOfPath(["environment_info", "agent"])).toBe("workspace");
  });
  it("does not validate entries after the first", () => {
    expect(categoryOfPath(["instructions", null, "", "a".repeat(1000)])).toBe("yours");
  });
  it("maps an untagged top-level entry (null) to other", () => {
    expect(categoryOfPath([null])).toBe("other");
  });
  it("accepts 64 entries and rejects 65", () => {
    const path = Array.from({ length: 64 }, () => "color_and_type");
    expect(categoryOfPath(path)).toBe("work");
    expect(() => categoryOfPath([...path, "x"])).toThrow(RangeError);
  });
  it("rejects a path far beyond the maximum depth", () => {
    expect(() => categoryOfPath(Array.from({ length: 100_000 }, () => "instructions"))).toThrow(
      RangeError,
    );
  });
  it("rejects an empty path with RangeError", () => {
    expect(() => categoryOfPath([])).toThrow(RangeError);
  });
  it("applies the tag rules to the first element", () => {
    expect(() => categoryOfPath(["a".repeat(257)])).toThrow(RangeError);
    expect(() => categoryOfPath([1 as unknown as string])).toThrow(TypeError);
    expect(() => categoryOfPath([undefined as unknown as string])).toThrow(TypeError);
    expect(categoryOfPath(["__proto__", "instructions"])).toBe("other");
    expect(categoryOfPath(["constructor"])).toBe("other");
    expect(categoryOfPath([""])).toBe("other");
  });
  it.each([undefined, null, "instructions", 1, {}, { length: 1, 0: "instructions" }])(
    "throws TypeError for non-array %s",
    (value) => {
      expect(() => categoryOfPath(value as unknown as string[])).toThrow(TypeError);
    },
  );
});

describe("categoryOfUntagged", () => {
  it("maps preamble to identity", () => {
    expect(categoryOfUntagged("preamble")).toBe("identity");
  });
  it("maps trailing and unparsed text to other", () => {
    expect(categoryOfUntagged("trailing")).toBe("other");
    expect(categoryOfUntagged("unparsed")).toBe("other");
  });
  it.each(["", "Preamble", "other", "__proto__", undefined, null, 3])(
    "throws TypeError for invalid kind %s",
    (kind) => {
      expect(() => categoryOfUntagged(kind as never)).toThrow(TypeError);
    },
  );
});

describe("with the real parser", () => {
  const text = [
    "You are an assistant.",
    "<securityRequirements>",
    "rules",
    "</securityRequirements>",
    "<toolUseInstructions>",
    "use tools",
    "<instructions>",
    "nested yours inside tools",
    "</instructions>",
    "</toolUseInstructions>",
    "<instructions>",
    "mine",
    "<toolSearchInstructions>",
    "deep",
    "<securityRequirements>",
    "deeper",
    "</securityRequirements>",
    "</toolSearchInstructions>",
    "</instructions>",
    "<mysteryTag>",
    "<environment_info>",
    "env",
    "</environment_info>",
    "</mysteryTag>",
    "Closing remarks.",
  ].join("\n");

  it("gives every node a category by the path rule", () => {
    const parsed = parseSystemPrompt(text);
    expect(parsed.malformed).toBe(false);
    const seen: Array<[string | null, string]> = [];
    const visit = (node: PromptNode, path: Array<string | null>, kind: "preamble" | "trailing"): void => {
      const here = [...path, node.tagName];
      const top = here[0] ?? null;
      const category = top === null ? categoryOfUntagged(kind) : categoryOfPath(here);
      const expected =
        top === null ? (kind === "preamble" ? "identity" : "other") : (TABLE_MAP.get(top) ?? "other");
      expect(category).toBe(expected);
      expect(PROMPT_CATEGORIES.some((c) => c.id === category)).toBe(true);
      seen.push([node.tagName, category]);
      node.children.forEach((child) => visit(child, here, kind));
    };
    parsed.root.children.forEach((child, index) => {
      visit(child, [], index === 0 ? "preamble" : "trailing");
    });
    expect(seen).toEqual([
      [null, "identity"],
      ["securityRequirements", "identity"],
      ["toolUseInstructions", "tools"],
      ["instructions", "tools"],
      ["instructions", "yours"],
      ["toolSearchInstructions", "yours"],
      ["securityRequirements", "yours"],
      ["mysteryTag", "other"],
      ["environment_info", "other"],
      [null, "other"],
    ]);
  });
});
