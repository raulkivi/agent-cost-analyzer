// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { categoryOfTag, categoryOfUntagged, MAX_TAG_LENGTH, promptColor } from "./prompt-categories.js";
import type { PromptCategoryId, UntaggedKind } from "./prompt-categories.js";
import type { PromptNode } from "./system-prompt-parser.js";

// Menu/coloring stops at depth 3 (root tag > its subtag > that subtag's own
// entries, e.g. <skills> > <skill> > — matching the "tags and subtags"
// granularity a reader actually wants to navigate by. Anything deeper
// (a skill's own <name>/<description>/<file>) still renders as plain text
// within its depth-3 ancestor's colored block — see lib/prompt-parts.ts.
export const MAX_MENU_DEPTH = 3;

export interface MenuEntry {
  node: PromptNode;
  label: string;
  fullPath?: string;
  color: string;
}

function formatTagName(tagName: string): string {
  const spaced = tagName.replace(/[_-]+/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  return spaced
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function findChild(node: PromptNode, tagName: string): PromptNode | undefined {
  return node.children.find((child) => child.tagName === tagName);
}

export interface NodeLabel {
  label: string;
  fullPath?: string;
}

// Shared by buildMenu and the composition icicle chart, so a node's label
// (and the "(2)"-style disambiguation of repeated sibling tag names) reads
// identically wherever it's shown. `labelCounts` is caller-owned so each
// walk (menu vs. chart) gets its own independent count.
export function labelForNode(
  node: PromptNode,
  parent: PromptNode,
  malformed: boolean,
  text: string,
  labelCounts: Map<string, number>,
): NodeLabel {
  if (node.tagName === null) {
    if (malformed) return { label: "Full system prompt (unparsed)" };
    if (parent.children[0] === node) return { label: "Preamble" };
    if (parent.children[parent.children.length - 1] === node) return { label: "Trailing content" };
    return { label: "Untagged text" };
  }

  const nameChild = findChild(node, "name");
  if (nameChild) return { label: text.slice(nameChild.contentStart, nameChild.contentEnd).trim() };

  if (node.attrs.filePath) {
    const segments = node.attrs.filePath.split("/");
    return { label: segments[segments.length - 1] || node.attrs.filePath, fullPath: node.attrs.filePath };
  }

  const fileChild = findChild(node, "file");
  if (fileChild) return { label: text.slice(fileChild.contentStart, fileChild.contentEnd).trim() };

  const key = `${parent.id}|${node.tagName}`;
  const count = (labelCounts.get(key) ?? 0) + 1;
  labelCounts.set(key, count);
  const base = formatTagName(node.tagName);
  return { label: count > 1 ? `${base} (${count})` : base };
}

function untaggedKind(node: PromptNode, parent: PromptNode, malformed: boolean): UntaggedKind | null {
  if (malformed) return "unparsed";
  if (parent.children[0] === node) return "preamble";
  if (parent.children[parent.children.length - 1] === node) return "trailing";
  return null;
}

// Every node, at every depth: the icicle zooms past the menu's depth-3 cap
// and needs a category for each. A part takes the category of its top-level
// ancestor, so nesting never changes it; untagged text at the top level
// follows the mapping module's rule, and middle untagged text, which that
// rule does not name, is "other".
export function assignCategories(root: PromptNode, malformed: boolean): Map<string, PromptCategoryId> {
  const categories = new Map<string, PromptCategoryId>();

  function walk(node: PromptNode, topLevel: PromptCategoryId | null): void {
    for (const child of node.children) {
      const category =
        topLevel ??
        (child.tagName === null
          ? categoryForUntagged(untaggedKind(child, node, malformed))
          : categoryOfTagName(child.tagName));
      categories.set(child.id, category);
      walk(child, category);
    }
  }
  walk(root, null);
  return categories;
}

// The same assignment as var() colors, for the swatches and the icicle.
export function assignColors(root: PromptNode, malformed: boolean): Map<string, string> {
  const colors = new Map<string, string>();
  for (const [id, category] of assignCategories(root, malformed)) colors.set(id, promptColor(category));
  return colors;
}

// The parser accepts any tag length; the mapping rejects an over-long one,
// which for display purposes is just an unknown tag.
function categoryOfTagName(tagName: string): PromptCategoryId {
  return tagName.length > MAX_TAG_LENGTH ? "other" : categoryOfTag(tagName);
}

function categoryForUntagged(kind: UntaggedKind | null): PromptCategoryId {
  return kind === null ? "other" : categoryOfUntagged(kind);
}

export function buildMenu(root: PromptNode, malformed: boolean, text: string): MenuEntry[] {
  const colors = assignColors(root, malformed);
  const entries: MenuEntry[] = [];
  const labelCounts = new Map<string, number>();

  function walk(node: PromptNode): void {
    for (const child of node.children) {
      if (child.depth > MAX_MENU_DEPTH) continue;
      const { label, fullPath } = labelForNode(child, node, malformed, text, labelCounts);
      entries.push({ node: child, label, fullPath, color: colors.get(child.id) ?? promptColor("other") });
      walk(child);
    }
  }
  walk(root);
  return entries;
}
