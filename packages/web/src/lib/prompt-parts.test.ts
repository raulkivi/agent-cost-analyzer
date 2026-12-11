// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { computePartSizes } from "./system-prompt-part-sizes.js";
import { parseSystemPrompt } from "./system-prompt-parser.js";
import { buildPartBlocks, formatTokens, partBreadcrumb, partSizeText, visibleBlocks } from "./prompt-parts.js";

const TEXT =
  "Intro.\n" +
  "<Frontend_guidance>\nLead text.\n<build_with_empathy>Design for people.</build_with_empathy>\nAfter text.\n</Frontend_guidance>\n" +
  "<toolSearchInstructions>Describe it.</toolSearchInstructions>";

function blocks(text = TEXT, withSizes = true) {
  const { root, malformed } = parseSystemPrompt(text);
  return buildPartBlocks(root, malformed, text, withSizes ? computePartSizes(root) : null);
}

describe("buildPartBlocks", () => {
  it("lists parts in document order, with a continued block after a parent's subparts", () => {
    expect(blocks().map((block) => [block.kind, block.name, block.depth])).toEqual([
      ["part", "Preamble", 1],
      ["part", "Frontend Guidance", 1],
      ["part", "Build With Empathy", 2],
      ["continued", "Frontend Guidance", 1],
      ["part", "Tool Search Instructions", 1],
    ]);
  });

  it("carries the literal tag, the category and the exact text of each part", () => {
    const [preamble, frontend, , continued, tools] = blocks();

    expect(preamble.tag).toBeNull();
    expect(preamble.categoryId).toBe("identity");
    expect(frontend.tag).toBe("<Frontend_guidance>");
    expect(frontend.categoryId).toBe("work");
    expect(frontend.text).toBe("\nLead text.\n");
    expect(continued.text).toBe("\nAfter text.\n");
    expect(tools.categoryId).toBe("tools");
    expect(tools.text).toBe("Describe it.");
  });

  it("puts the opening tag on a part's first block and the closing tag on its last", () => {
    const [, frontend, child, continued, tools] = blocks();

    expect([frontend.openTag, frontend.closeTag]).toEqual(["<Frontend_guidance>", null]);
    expect([child.openTag, child.closeTag]).toEqual(["<build_with_empathy>", "</build_with_empathy>"]);
    expect([continued.openTag, continued.closeTag]).toEqual([null, "</Frontend_guidance>"]);
    expect([tools.openTag, tools.closeTag]).toEqual(["<toolSearchInstructions>", "</toolSearchInstructions>"]);
  });

  it("keeps the exact attributes in the opening tag", () => {
    const text = '<attachment filePath="/a/CLAUDE.md">x</attachment>';
    expect(blocks(text)[0].openTag).toBe('<attachment filePath="/a/CLAUDE.md">');
  });

  it("emits a continued block for a parent with no text after its subparts, so Raw can close it", () => {
    const text = "<instructions><skill>a</skill></instructions>";
    const result = blocks(text);

    expect(result.map((block) => block.kind)).toEqual(["part", "part", "continued"]);
    expect(result[2].text).toBe("");
    expect(result[2].closeTag).toBe("</instructions>");
  });

  it("skips whitespace-only text between subparts", () => {
    const text = "<instructions><skill>a</skill>\n<skill>b</skill></instructions>";
    expect(blocks(text).map((block) => block.kind)).toEqual(["part", "part", "part", "continued"]);
  });

  it("keeps a level-three part's deeper tags inside its own text", () => {
    const text = "<a><b><c>x<d>deep</d></c></b></a>";
    const result = blocks(text);

    const level3 = result.find((block) => block.depth === 3)!;
    expect(level3.text).toBe("x<d>deep</d>");
    expect(result.some((block) => block.depth === 4)).toBe(false);
  });

  it("records each block's path of part ids, outermost first", () => {
    const result = blocks();
    expect(result[2].path).toEqual([result[1].nodeId, result[2].nodeId]);
    expect(result[3].path).toEqual([result[1].nodeId]);
  });

  it("marks which parts have subparts", () => {
    const result = blocks();
    expect(result.map((block) => block.hasChildren)).toEqual([false, true, false, true, false]);
  });

  it("reads the size of a part as unknown when sizes are unavailable", () => {
    expect(blocks(TEXT, false).filter((block) => block.kind === "part").every((block) => block.size === "size unknown")).toBe(true);
  });

  it("shows tokens and share for a leaf, and total, own and share for a parent", () => {
    const [, frontend, child] = blocks();

    expect(child.size).toMatch(/^≈ \d+ tok · \d+\.\d%$/);
    expect(frontend.size).toMatch(/^≈ \d+ tok total · \d+ own · \d+\.\d%$/);
  });

  it("treats a malformed prompt as one unparsed part", () => {
    const result = blocks("<a>\nx\n<b>y</a>\n</b>");
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("Full system prompt (unparsed)");
    expect(result[0].categoryId).toBe("other");
    expect(result[0].tag).toBeNull();
  });
});

describe("partSizeText", () => {
  it("reads a missing size as unknown, never 0", () => {
    expect(partSizeText(undefined, false)).toBe("size unknown");
  });
});

describe("formatTokens", () => {
  it("groups thousands", () => {
    expect(formatTokens(2790)).toBe("2,790");
  });
});

describe("partBreadcrumb", () => {
  it("lists the category, then each ancestor, then the part", () => {
    const text = "<skills><skill><name>graphify</name></skill></skills>";
    const result = blocks(text);
    const name = result.find((block) => block.depth === 3)!;

    expect(partBreadcrumb(result, name.nodeId)).toEqual(["Skills", "Skills", "graphify", "Name"]);
  });

  it("is null for an id that is not a part", () => {
    expect(partBreadcrumb(blocks(), "nope")).toBeNull();
  });
});

describe("visibleBlocks", () => {
  const all = blocks();
  const none = new Set<string>();
  const names = (list: ReturnType<typeof blocks>) => list.map((block) => `${block.kind}:${block.name}`);

  it("shows everything in Raw, and hides a continued block without text in Readable", () => {
    const text = "<instructions><skill>a</skill></instructions>";
    const list = blocks(text);

    expect(visibleBlocks(list, { format: "raw", collapsed: none, category: null })).toHaveLength(3);
    expect(visibleBlocks(list, { format: "readable", collapsed: none, category: null })).toHaveLength(2);
  });

  it("keeps a collapsed part's heading and hides its subparts and its continued text", () => {
    const frontend = all[1].nodeId;

    const shown = visibleBlocks(all, { format: "readable", collapsed: new Set([frontend]), category: null });

    expect(names(shown)).toEqual(["part:Preamble", "part:Frontend Guidance", "part:Tool Search Instructions"]);
  });

  it("filters to one category, subparts included", () => {
    const shown = visibleBlocks(all, { format: "readable", collapsed: none, category: "work" });

    expect(names(shown)).toEqual(["part:Frontend Guidance", "part:Build With Empathy", "continued:Frontend Guidance"]);
  });
});
