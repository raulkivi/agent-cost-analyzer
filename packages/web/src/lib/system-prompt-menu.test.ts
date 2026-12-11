// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseSystemPrompt } from "./system-prompt-parser.js";
import { assignCategories, assignColors, buildMenu } from "./system-prompt-menu.js";
import { PROMPT_CATEGORIES, promptColor } from "./prompt-categories.js";
import type { PromptCategoryId } from "./prompt-categories.js";
import { contrastRatio, parseColor, readableTextOn, resolveCssColor } from "./contrast.js";

describe("buildMenu labels", () => {
  it("labels a repeated container's child using its own <name> content", () => {
    const text = "<skills><skill><name>graphify</name><description>d</description></skill></skills>";
    const { root, malformed } = parseSystemPrompt(text);

    const entries = buildMenu(root, malformed, text);

    const skill = entries.find((entry) => entry.node.tagName === "skill");
    expect(skill?.label).toBe("graphify");
  });

  it("labels an attachment using the basename of its filePath attribute and exposes the full path", () => {
    const text = '<attachment filePath="/home/user/repo/CLAUDE.md">content</attachment>';
    const { root, malformed } = parseSystemPrompt(text);

    const entries = buildMenu(root, malformed, text);

    const attachment = entries.find((entry) => entry.node.tagName === "attachment");
    expect(attachment?.label).toBe("CLAUDE.md");
    expect(attachment?.fullPath).toBe("/home/user/repo/CLAUDE.md");
  });

  it("labels an instruction using its child <file> content", () => {
    const text = "<instruction><file>rules.instructions.md</file></instruction>";
    const { root, malformed } = parseSystemPrompt(text);

    const entries = buildMenu(root, malformed, text);

    expect(entries[0].label).toBe("rules.instructions.md");
  });

  it("formats a plain tag name into Title Case when no better label is available", () => {
    const text = "<semantic_search_requirements>x</semantic_search_requirements><toolUseInstructions>y</toolUseInstructions>";
    const { root, malformed } = parseSystemPrompt(text);

    const entries = buildMenu(root, malformed, text);

    expect(entries.map((entry) => entry.label)).toEqual(["Semantic Search Requirements", "Tool Use Instructions"]);
  });

  it("disambiguates repeated root-level tags sharing the same tag name with an incrementing suffix", () => {
    const text = "<instructions>a</instructions><instructions>b</instructions>";
    const { root, malformed } = parseSystemPrompt(text);

    const entries = buildMenu(root, malformed, text);

    expect(entries.map((entry) => entry.label)).toEqual(["Instructions", "Instructions (2)"]);
  });

  it("labels the first untagged root child Preamble and the last Trailing content", () => {
    const text = "intro\n<section>x</section>\ntail text";
    const { root, malformed } = parseSystemPrompt(text);

    const entries = buildMenu(root, malformed, text);

    expect(entries.map((entry) => entry.label)).toEqual(["Preamble", "Section", "Trailing content"]);
  });

  it("labels the single fallback node as unparsed when the input was malformed", () => {
    // "a" is structural (has a genuine pair) but its second occurrence
    // never closes — a real malformation, not filtered-out noise.
    const text = "<a>x</a><a>never closes";
    const { root, malformed } = parseSystemPrompt(text);
    expect(malformed).toBe(true);

    const entries = buildMenu(root, malformed, text);

    expect(entries).toHaveLength(1);
    expect(entries[0].label).toBe("Full system prompt (unparsed)");
  });

  it("excludes nodes deeper than the menu depth cap", () => {
    const text = "<skills><skill><name><nested>x</nested></name></skill></skills>";
    const { root, malformed } = parseSystemPrompt(text);

    const entries = buildMenu(root, malformed, text);

    // skills(1) > skill(2) > name(3) are all in range; name's own child
    // "nested" (depth 4) never gets a menu entry of its own.
    expect(entries.map((entry) => entry.node.depth)).toEqual([1, 2, 3]);
    expect(entries.map((entry) => entry.node.tagName)).toEqual(["skills", "skill", "name"]);
  });
});

function colorsOf(text: string): { entries: ReturnType<typeof buildMenu>; colors: Map<string, string> } {
  const { root, malformed } = parseSystemPrompt(text);
  return { entries: buildMenu(root, malformed, text), colors: assignColors(root, malformed) };
}

describe("tag colors", () => {
  it("gives a tag the var() of its category token, with that category's fallback", () => {
    const { entries } = colorsOf("<securityRequirements>a</securityRequirements>");

    expect(entries[0].color).toBe(promptColor("identity"));
    expect(entries[0].color).toBe("var(--color-prompt-identity, #6250d6)");
  });

  it("maps every known tag to one of the ten category colors", () => {
    const known = [
      "securityRequirements", "coding_agent_instructions", "toolUseInstructions", "communicationStyle",
      "instructions", "skills", "memoryInstructions", "agents", "environment_info", "attachment",
    ];
    const allowed = new Set(PROMPT_CATEGORIES.map((category) => promptColor(category.id)));
    const text = known.map((tag) => `<${tag}>x</${tag}>`).join("\n");

    const { entries } = colorsOf(text);

    expect(entries).toHaveLength(known.length);
    for (const entry of entries) expect(allowed.has(entry.color)).toBe(true);
  });

  it("maps an unknown tag to the other category", () => {
    const { entries } = colorsOf("<neverHeardOfIt>x</neverHeardOfIt>");

    expect(entries[0].color).toBe(promptColor("other"));
  });

  it("maps a tag name longer than the mapping accepts to other instead of throwing", () => {
    const tag = `t${"x".repeat(300)}`;

    const { entries } = colorsOf(`<${tag}>x</${tag}>`);

    expect(entries[0].color).toBe(promptColor("other"));
  });

  it("gives a subpart its top-level ancestor's category, whatever its own tag is", () => {
    const { entries } = colorsOf("<skills><skill><securityRequirements>x</securityRequirements></skill></skills>");

    expect(entries.map((entry) => entry.node.tagName)).toEqual(["skills", "skill", "securityRequirements"]);
    for (const entry of entries) expect(entry.color).toBe(promptColor("skills"));
  });

  it("does not tint by depth: a nested part has exactly its ancestor's color", () => {
    const { entries } = colorsOf("<instructions><a><b>x</b></a></instructions>");

    expect(new Set(entries.map((entry) => entry.color))).toEqual(new Set([promptColor("yours")]));
    for (const entry of entries) expect(entry.color).not.toMatch(/color-mix/);
  });

  it("gives same-tag siblings the same color", () => {
    const { entries } = colorsOf("<instructions>a</instructions><instructions>b</instructions>");

    expect(entries[0].color).toBe(entries[1].color);
  });

  it("colors untagged text by the mapping module: a preamble is identity, trailing text is other", () => {
    const { entries } = colorsOf("intro\n<skills>x</skills>\ntail");

    expect(entries.map((entry) => entry.color)).toEqual([
      promptColor("identity"),
      promptColor("skills"),
      promptColor("other"),
    ]);
  });

  it("colors untagged text between tags as other", () => {
    const { entries } = colorsOf("<skills>x</skills>\nmiddle\n<agents>y</agents>");

    expect(entries.map((entry) => entry.label)).toEqual(["Skills", "Untagged text", "Agents"]);
    expect(entries[1].color).toBe(promptColor("other"));
  });

  it("colors a malformed prompt's single fallback node as other", () => {
    const { entries } = colorsOf("<a>x</a><a>never closes");

    expect(entries).toHaveLength(1);
    expect(entries[0].color).toBe(promptColor("other"));
  });
});

describe("assignColors", () => {
  it("covers nodes deeper than the menu's depth-3 cap with their ancestor's color", () => {
    const text = "<skills><skill><name><nested>x</nested></name></skill></skills>";
    const { root } = parseSystemPrompt(text);

    const colors = assignColors(root, false);

    const nested = root.children[0].children[0].children[0].children[0];
    expect(nested.depth).toBe(4);
    expect(colors.get(nested.id)).toBe(promptColor("skills"));
  });
});

describe("assignCategories", () => {
  it("gives every node, at every depth, its top-level ancestor's category id", () => {
    const text = "Intro.\n<skills><skill><name><nested>x</nested></name></skill></skills>\n<toolUseInstructions>t</toolUseInstructions>";
    const { root, malformed } = parseSystemPrompt(text);

    const categories = assignCategories(root, malformed);

    const [preamble, skills, tools] = root.children;
    expect(categories.get(preamble.id)).toBe("identity");
    expect(categories.get(skills.id)).toBe("skills");
    expect(categories.get(skills.children[0].children[0].children[0].id)).toBe("skills");
    expect(categories.get(tools.id)).toBe("tools");
  });

  it("agrees with assignColors", () => {
    const text = "<instructions>a</instructions>\n<mystery>b</mystery>";
    const { root, malformed } = parseSystemPrompt(text);

    const categories = assignCategories(root, malformed);
    const colors = assignColors(root, malformed);

    for (const [id, category] of categories) expect(colors.get(id)).toBe(promptColor(category));
    expect(categories.size).toBe(colors.size);
  });
});

describe("promptColor", () => {
  const tokensCss = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../ui-kit/src/tokens/tokens.css"), "utf8");

  // The fallback is what the VS Code webview and MCP Apps views paint, since
  // they set no data-color-mode and so never match tokens.css; it must stay
  // equal to the light token or the two hosts drift apart.
  function lightToken(name: string): string {
    const block = /html\[data-color-mode="light"\] \{([^}]*)\}/.exec(tokensCss)![1];
    const declared = new RegExp(`${name}:([^;\\n]+)`).exec(block)![1].trim();
    const alias = /^var\((--[\w-]+)\)$/.exec(declared);
    return alias ? lightToken(alias[1]) : declared;
  }

  it.each(PROMPT_CATEGORIES.map((category) => [category.id, category.token, category.fallback] as const))(
    "keeps the %s fallback equal to its light-mode token",
    (_id, token, fallback) => {
      expect(fallback).toBe(lightToken(token));
    },
  );

  it("wraps the token and fallback in one var()", () => {
    const id: PromptCategoryId = "tools";
    expect(promptColor(id)).toBe("var(--color-prompt-tools, #118a60)");
  });
});

// §3.5: label text on a category fill stays at 4.5:1 or more. The fallback
// is the fill in a host without tokens; the icicle picks black or white per
// fill (readableTextOn).
describe("category fill contrast", () => {
  it.each(PROMPT_CATEGORIES.map((category) => [category.id, category.fallback] as const))(
    "gives the %s fill a label color at 4.5:1 or more",
    (_id, fallback) => {
      const label = readableTextOn(fallback);
      expect(contrastRatio(parseColor(label), resolveCssColor(fallback))).toBeGreaterThanOrEqual(4.5);
    },
  );
});
