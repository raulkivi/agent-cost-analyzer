// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { MAX_DEPTH } from "./system-prompt-part-sizes.js";

// Design source: docs/plans/ledger-v2/mockups/source/SystemPrompt.dc.html
// and packages/ui-kit/src/tokens/tokens.json (color-prompt-* entries).
export const PROMPT_CATEGORIES = [
  { id: "identity", label: "Identity and policy", token: "--color-prompt-identity" },
  { id: "work", label: "How to work", token: "--color-prompt-work" },
  { id: "tools", label: "Tools", token: "--color-prompt-tools" },
  { id: "style", label: "Response style", token: "--color-prompt-style" },
  { id: "yours", label: "Your additions", token: "--color-prompt-yours" },
  { id: "skills", label: "Skills", token: "--color-prompt-skills" },
  { id: "memory", label: "Memory", token: "--color-prompt-memory" },
  { id: "agents", label: "Agents", token: "--color-prompt-agents" },
  { id: "workspace", label: "Workspace context", token: "--color-prompt-workspace" },
  { id: "other", label: "Other", token: "--color-prompt-other" },
] as const;

export type PromptCategoryId = (typeof PROMPT_CATEGORIES)[number]["id"];

// Same value as MAX_DEPTH in system-prompt-part-sizes.ts: the prompt tree
// and the category path can never be deeper than the parser allows.
export const MAX_PATH_DEPTH = MAX_DEPTH;
export const MAX_TAG_LENGTH = 256;

export type UntaggedKind = "preamble" | "trailing" | "unparsed";

// Accepted mockup tag assignment. A Map (not an object) so prototype key
// names like "__proto__" cannot accidentally hit Object.prototype members.
const TAG_CATEGORY = new Map<string, PromptCategoryId>([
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
  // Placed by the owner on 2026-12-10.
  ["notebookInstructions", "tools"],
  ["parallelizationStrategy", "tools"],
  ["semantic_search_requirements", "tools"],
  ["fileLinkification", "style"],
  ["communicationExamples", "style"],
  ["operationalSafety", "identity"],
  ["attachment", "workspace"],
]);

function assertTagName(tag: string): void {
  // Type check first: a non-string would break .length silently.
  if (typeof tag !== "string") {
    throw new TypeError(`tag must be a string, got ${typeof tag}`);
  }
  if (tag.length > MAX_TAG_LENGTH) {
    throw new RangeError(`tag length ${tag.length} exceeds MAX_TAG_LENGTH (${MAX_TAG_LENGTH})`);
  }
}

export function categoryOfTag(tag: string): PromptCategoryId {
  assertTagName(tag);
  // Exact, case-sensitive equality; anything unlisted (including every
  // prototype key name) falls back to "other".
  return TAG_CATEGORY.get(tag) ?? "other";
}

export function categoryOfPath(tags: readonly (string | null)[]): PromptCategoryId {
  if (!Array.isArray(tags)) {
    throw new TypeError("tags must be an array");
  }
  if (tags.length === 0) {
    throw new RangeError("tags must not be empty");
  }
  if (tags.length > MAX_PATH_DEPTH) {
    throw new RangeError(`tags length ${tags.length} exceeds MAX_PATH_DEPTH (${MAX_PATH_DEPTH})`);
  }
  // Only the top-level ancestor decides the category: a subpart keeps its
  // ancestor's color even when its own tag belongs to another category.
  const first = tags[0];
  if (first === null) {
    return "other";
  }
  return categoryOfTag(first);
}

export function categoryOfUntagged(kind: UntaggedKind): PromptCategoryId {
  // Explicit === comparisons rather than a lookup: prototype key names
  // must never resolve.
  if (kind === "preamble") {
    return "identity";
  }
  if (kind === "trailing" || kind === "unparsed") {
    return "other";
  }
  throw new TypeError(`unknown untagged kind: ${String(kind)}`);
}
