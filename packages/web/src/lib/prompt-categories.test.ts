// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, it, expect } from "vitest";
import {
  PROMPT_CATEGORIES,
  MAX_PATH_DEPTH,
  MAX_TAG_LENGTH,
  categoryOfTag,
  categoryOfPath,
  categoryOfUntagged,
} from "./prompt-categories.js";
import { parseSystemPrompt } from "./system-prompt-parser.js";
import type { PromptCategoryId, UntaggedKind } from "./prompt-categories.js";

const ALL_IDS: PromptCategoryId[] = ["identity", "work", "tools", "style", "yours", "skills", "memory", "agents", "workspace", "other"];

describe("PROMPT_CATEGORIES", () => {
  it("has exactly ten entries with the stated ids, labels and tokens", () => {
    expect(PROMPT_CATEGORIES).toHaveLength(10);
    expect(PROMPT_CATEGORIES.map((c) => c.id)).toEqual(ALL_IDS);
    expect(PROMPT_CATEGORIES.map((c) => c.label)).toEqual([
      "Identity and policy",
      "How to work",
      "Tools",
      "Response style",
      "Your additions",
      "Skills",
      "Memory",
      "Agents",
      "Workspace context",
      "Other",
    ]);
    expect(PROMPT_CATEGORIES.map((c) => c.token)).toEqual(ALL_IDS.map((id) => `--color-prompt-${id}`));
    expect(new Set(PROMPT_CATEGORIES.map((c) => c.id)).size).toBe(10);
    expect(PROMPT_CATEGORIES[9].id).toBe("other");
  });
});

describe("categoryOfTag", () => {
  it.each([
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
    ["custom_instructions", "yours"],
    ["editFileInstructions", "tools"],
    ["reminderInstructions", "work"],
  ] as const)("maps %s to %s", (tag, category) => {
    expect(categoryOfTag(tag)).toBe(category);
  });

  it("maps every unlisted tag to other", () => {
    const unlisted = [
      "file",
      "name",
      "description",
      "instruction",
      "somethingNew",
      "preamble",
    ];
    for (const tag of unlisted) {
      expect(categoryOfTag(tag)).toBe("other");
    }
  });

  it.each(["TOOLUSEINSTRUCTIONS", "tooluseinstructions", "Instructions", "before_the_first_edit", "frontend_guidance"])(
    "treats %j as other (exact case-sensitive match)",
    (tag) => {
      expect(categoryOfTag(tag)).toBe("other");
    },
  );

  it.each([" instructions", "instructions ", "instructions\n", "\tinstructions"])(
    "treats %j as other (no trimming)",
    (tag) => {
      expect(categoryOfTag(tag)).toBe("other");
    },
  );

  it.each(['instructions filePath="a"', "<instructions>", "ns:instructions", "x.instructions"])(
    "treats %j as other (no partial matching)",
    (tag) => {
      expect(categoryOfTag(tag)).toBe("other");
    },
  );

  it.each(["", "   ", "\n\t"])("treats %j as other (no exception for empty or whitespace)", (tag) => {
    expect(categoryOfTag(tag)).toBe("other");
  });

  it.each(["__proto__", "constructor", "toString", "hasOwnProperty", "valueOf", "prototype", "isPrototypeOf", "__defineGetter__"])(
    "returns other for prototype name %j",
    (tag) => {
      expect(categoryOfTag(tag)).toBe("other");
    },
  );

  it("enforces the tag length limit before lookup", () => {
    expect(categoryOfTag("a".repeat(MAX_TAG_LENGTH))).toBe("other");
    expect(() => categoryOfTag("a".repeat(MAX_TAG_LENGTH + 1))).toThrow(RangeError);
    expect(() => categoryOfTag("a".repeat(1_000_000))).toThrow(RangeError);
    expect(() => categoryOfTag("instructions" + "x".repeat(300))).toThrow(RangeError);
  });

  it("throws TypeError for non-string input", () => {
    for (const bad of [undefined, null, 1, 0, NaN, {}, [], true, Symbol("s")]) {
      expect(() => categoryOfTag(bad as unknown as string)).toThrow(TypeError);
    }
  });
});

describe("categoryOfPath", () => {
  it.each([
    [["toolUseInstructions"], "tools"],
    [["Frontend_guidance", "build_with_empathy"], "work"],
    [["toolUseInstructions", "securityRequirements"], "tools"],
    [["instructions", "environment_info", "outputFormatting"], "yours"],
    [["unknownTag", "toolUseInstructions"], "other"],
    [["securityRequirements", "unknownTag", "x"], "identity"],
    [["skills", "skill"], "skills"],
    [["instructions", "skill"], "yours"],
    [["memoryInstructions", "agent"], "memory"],
    [["toolUseInstructions", "memoryScopes"], "tools"],
    [["agents", "instructions"], "agents"],
    [["environment_info", "agent"], "workspace"],
    [["__proto__", "instructions"], "other"],
    [[null], "other"],
  ] as const)("returns %s as %s", (tags, category) => {
    expect(categoryOfPath(tags)).toBe(category);
  });

  it("ignores later entries entirely", () => {
    expect(categoryOfPath(["instructions", null, "", "a".repeat(1000)])).toBe("yours");
  });

  it("enforces the path depth limit before reading elements", () => {
    expect(categoryOfPath(Array<string>(MAX_PATH_DEPTH).fill("color_and_type"))).toBe("work");
    expect(() => categoryOfPath(Array<string>(MAX_PATH_DEPTH + 1).fill("color_and_type"))).toThrow(RangeError);
    expect(() => categoryOfPath(Array<string>(100000).fill("color_and_type"))).toThrow(RangeError);
    expect(() => categoryOfPath([])).toThrow(RangeError);
  });

  it("propagates categoryOfTag errors for the first element", () => {
    expect(() => categoryOfPath(["a".repeat(257)])).toThrow(RangeError);
    expect(() => categoryOfPath([1 as unknown as string])).toThrow(TypeError);
    expect(() => categoryOfPath([undefined as unknown as string])).toThrow(TypeError);
  });

  it("throws TypeError for non-array input", () => {
    for (const bad of [undefined, null, "instructions", 1, {}, { length: 1, 0: "instructions" }]) {
      expect(() => categoryOfPath(bad as unknown as readonly (string | null)[])).toThrow(TypeError);
    }
  });
});

describe("categoryOfUntagged", () => {
  it.each([
    ["preamble", "identity"],
    ["trailing", "other"],
    ["unparsed", "other"],
  ] as const)("maps %s to %s", (kind, category) => {
    expect(categoryOfUntagged(kind)).toBe(category);
  });

  it.each(["", "Preamble", "other", "__proto__", undefined, null, 3])("throws TypeError for %j", (kind) => {
    expect(() => categoryOfUntagged(kind as unknown as UntaggedKind)).toThrow(TypeError);
  });
});

describe("integration with parseSystemPrompt", () => {
  it("categorizes every node of a parsed prompt via categoryOfPath or categoryOfUntagged", () => {
    const text =
      "Intro preamble text.\n" +
      "<toolUseInstructions>Prefer tools.</toolUseInstructions>\n" +
      "<instructions>User rules.<environment_info>OS: linux</environment_info></instructions>\n" +
      "Trailing note.";
    const { root, malformed } = parseSystemPrompt(text);
    expect(malformed).toBe(false);
    expect(root.children).toHaveLength(4); // preamble, toolUseInstructions, instructions, trailing

    // Untagged kind comes from the node's position: first root child is the
    // preamble, later untagged children are trailing text.
    const kindOf = (node: { tagName: string | null }, index: number): UntaggedKind =>
      node.tagName === null && index === 0 ? "preamble" : "trailing";

    const walk = (nodes: typeof root.children, path: readonly string[]): void => {
      nodes.forEach((node, index) => {
        const nextPath = node.tagName === null ? path : [...path, node.tagName];
        const category =
          node.tagName === null
            ? categoryOfUntagged(kindOf(node, index))
            : categoryOfPath(nextPath.length > 0 ? nextPath : [null]);
        expect(ALL_IDS).toContain(category);
        walk(node.children, nextPath);
      });
    };
    walk(root.children, []);

    expect(categoryOfPath(["toolUseInstructions"])).toBe("tools");
    // A subpart keeps its top-level ancestor's category even though its
    // own tag maps elsewhere.
    expect(categoryOfPath(["instructions", "environment_info"])).toBe("yours");
    expect(categoryOfUntagged("preamble")).toBe("identity");
    expect(categoryOfUntagged("trailing")).toBe("other");

    const categories = root.children.map((child, index) =>
      child.tagName === null ? categoryOfUntagged(kindOf(child, index)) : categoryOfPath([child.tagName]),
    );
    expect(categories).toEqual(["identity", "tools", "yours", "other"]);
  });
});