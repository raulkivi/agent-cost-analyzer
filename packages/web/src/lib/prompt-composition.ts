// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { PROMPT_CATEGORIES } from "./prompt-categories.js";
import type { PromptCategoryId } from "./prompt-categories.js";
import { formatTokens } from "./prompt-parts.js";
import { assignCategories } from "./system-prompt-menu.js";
import { formatShare } from "./system-prompt-part-sizes.js";
import type { PartSizes } from "./system-prompt-part-sizes.js";
import type { PromptNode } from "./system-prompt-parser.js";

export interface CompositionEntry {
  id: PromptCategoryId;
  label: string;
  tokens: number | null; // null: unknown, never 0
  shareTenths: number | null; // integer 0..1000 of the prompt total
  shareText: string; // "6.5%" or "unknown"
  tokensText: string; // "450" or "unknown"
  description: string; // the accessible name
}

// One entry per category that has a top-level part, in palette order.
// Tokens and shares sum the top-level parts' totals, so the shares add up
// to exactly 100.0%.
export function buildComposition(root: PromptNode, malformed: boolean, sizes: PartSizes | null): CompositionEntry[] {
  const categories = assignCategories(root, malformed);
  const sizeById = new Map((sizes?.parts ?? []).map((part) => [part.id, part]));
  const totals = new Map<PromptCategoryId, { tokens: number; tenths: number }>();

  for (const part of root.children) {
    const id = categories.get(part.id) ?? "other";
    const total = totals.get(id) ?? { tokens: 0, tenths: 0 };
    const size = sizeById.get(part.id);
    if (size) {
      total.tokens += size.estimatedTotalTokens;
      total.tenths += size.totalShareTenths;
    }
    totals.set(id, total);
  }

  return PROMPT_CATEGORIES.filter(({ id }) => totals.has(id)).map(({ id, label }) => {
    const total = totals.get(id)!;
    const known = sizes !== null;
    const tokens = known ? total.tokens : null;
    const shareTenths = known ? total.tenths : null;
    const shareText = shareTenths === null ? "unknown" : `${formatShare(shareTenths)}%`;
    return {
      id,
      label,
      tokens,
      shareTenths,
      shareText,
      tokensText: tokens === null ? "unknown" : formatTokens(tokens),
      description:
        tokens === null ? `${label}, size unknown` : `${label}, about ${formatTokens(tokens)} tokens, ${shareText}`,
    };
  });
}
