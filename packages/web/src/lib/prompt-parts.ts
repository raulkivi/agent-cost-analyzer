// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { PROMPT_CATEGORIES } from "./prompt-categories.js";
import type { PromptCategoryId } from "./prompt-categories.js";
import { assignCategories, buildMenu, MAX_MENU_DEPTH } from "./system-prompt-menu.js";
import { formatShare } from "./system-prompt-part-sizes.js";
import type { PartSize, PartSizes } from "./system-prompt-part-sizes.js";
import type { PromptNode } from "./system-prompt-parser.js";

// One block of the Readable and Raw panes. A part with subparts yields its
// own block, its subparts' blocks, and a "continued" block for the text
// that follows them, so the panes keep document order.
export interface PartBlock {
  kind: "part" | "continued";
  nodeId: string;
  path: string[]; // ids of the part and its ancestors, outermost first
  depth: number; // 1 for a top-level part
  categoryId: PromptCategoryId;
  name: string;
  tag: string | null; // "<toolUseInstructions>", null for untagged text
  size: string; // heading size text; "" on a continued block
  hasChildren: boolean;
  text: string; // exact captured text of this chunk
  openTag: string | null; // exact, with attributes
  closeTag: string | null;
}

const NUMBER_FORMAT = new Intl.NumberFormat("en-US");

export function formatTokens(tokens: number): string {
  return NUMBER_FORMAT.format(tokens);
}

// A part whose size is missing reads "unknown", never 0.
export function partSizeText(size: PartSize | undefined, hasChildren: boolean): string {
  if (!size) return "size unknown";
  const share = `${formatShare(size.totalShareTenths)}%`;
  return hasChildren
    ? `≈ ${formatTokens(size.estimatedTotalTokens)} tok total · ${formatTokens(size.estimatedOwnTokens)} own · ${share}`
    : `≈ ${formatTokens(size.estimatedTotalTokens)} tok · ${share}`;
}

export function buildPartBlocks(
  root: PromptNode,
  malformed: boolean,
  text: string,
  sizes: PartSizes | null,
): PartBlock[] {
  const categories = assignCategories(root, malformed);
  const names = new Map(buildMenu(root, malformed, text).map((entry) => [entry.node.id, entry.label]));
  const sizeById = new Map((sizes?.parts ?? []).map((part) => [part.id, part]));
  const blocks: PartBlock[] = [];

  function emit(node: PromptNode, ancestors: string[]): void {
    const path = [...ancestors, node.id];
    // Below the menu's depth cap a part's tags stay in its text.
    const children = node.depth < MAX_MENU_DEPTH ? node.children : [];
    const tagged = node.tagName !== null;
    const openTag = tagged ? text.slice(node.start, node.contentStart) : null;
    const closeTag = tagged ? text.slice(node.contentEnd, node.end) : null;
    const base = {
      nodeId: node.id,
      path,
      depth: node.depth,
      categoryId: categories.get(node.id) ?? "other",
      name: names.get(node.id) ?? node.tagName ?? "Untagged text",
      tag: tagged ? `<${node.tagName}>` : null,
      hasChildren: children.length > 0,
    };
    const bodyStart = tagged ? node.contentStart : node.start;
    const bodyEnd = tagged ? node.contentEnd : node.end;
    const size = partSizeText(sizeById.get(node.id), children.length > 0);

    if (children.length === 0) {
      blocks.push({ ...base, kind: "part", size, text: text.slice(bodyStart, bodyEnd), openTag, closeTag });
      return;
    }
    blocks.push({
      ...base,
      kind: "part",
      size,
      text: text.slice(bodyStart, children[0].start),
      openTag,
      closeTag: null,
    });
    children.forEach((child, index) => {
      emit(child, path);
      const last = index === children.length - 1;
      const chunk = text.slice(child.end, last ? bodyEnd : children[index + 1].start);
      // The last chunk is kept even when empty: Raw shows the closing tag in it.
      if (last || chunk.trim() !== "") {
        blocks.push({
          ...base,
          kind: "continued",
          size: "",
          text: chunk,
          openTag: null,
          closeTag: last ? closeTag : null,
        });
      }
    });
  }

  for (const node of root.children) emit(node, []);
  return blocks;
}

// category > each ancestor > the part, as the description panel's breadcrumb.
export function partBreadcrumb(blocks: readonly PartBlock[], nodeId: string): string[] | null {
  const block = blocks.find((candidate) => candidate.kind === "part" && candidate.nodeId === nodeId);
  if (!block) return null;
  const category = PROMPT_CATEGORIES.find((candidate) => candidate.id === block.categoryId);
  const names = block.path.map(
    (id) => blocks.find((candidate) => candidate.kind === "part" && candidate.nodeId === id)?.name ?? id,
  );
  return [category?.label ?? block.categoryId, ...names];
}

export type PartFormat = "readable" | "raw";

export interface PartFilter {
  format: PartFormat;
  collapsed: ReadonlySet<string>; // ids of the parts whose subparts are hidden
  category: PromptCategoryId | null; // null shows every category
}

export function visibleBlocks(blocks: readonly PartBlock[], filter: PartFilter): PartBlock[] {
  return blocks.filter((block) => {
    if (filter.category !== null && block.categoryId !== filter.category) return false;
    // A part's own block stays when it is collapsed; its subparts and its
    // continued text go.
    const hiders = block.kind === "part" ? block.path.slice(0, -1) : block.path;
    if (hiders.some((id) => filter.collapsed.has(id))) return false;
    // Readable has no tags to show in a continued block that has no text.
    return !(filter.format === "readable" && block.kind === "continued" && block.text.trim() === "");
  });
}
