// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Estimated token sizes and percentage shares per system-prompt part,
// from character offsets only — never the text — so the web bundle stays
// tokenizer-free (the server's gpt-tokenizer must not enter it).

export const CHARS_PER_TOKEN = 4;
export const MAX_DEPTH = 64;
export const MAX_NODES = 100_000;
export const MAX_TEXT_LENGTH = 50_000_000;
export const MAX_ESTIMATED_TOKENS = 1_000_000_000_000;

export interface PartSizeInput {
  id: string;
  start: number; // offset of the node's first character
  end: number; // offset after the node's last character
  children: readonly PartSizeInput[];
}

export type TokenEstimator = (chars: number) => number;

export interface PartSize {
  id: string;
  parentId: string | null; // null for a top-level part (a child of the root)
  depth: number; // 1 for a top-level part, 2 for its children, and so on
  ownChars: number;
  totalChars: number;
  estimatedOwnTokens: number;
  estimatedTotalTokens: number;
  ownShareTenths: number; // integer 0..1000, tenths of a percent of the prompt total
  totalShareTenths: number; // integer 0..1000
}

export interface PartSizes {
  estimatedTotalTokens: number; // sum of the top-level parts' estimatedTotalTokens
  parts: PartSize[]; // every node below the root, pre-order
}

function assertOffset(value: unknown, what: string): void {
  if (typeof value !== "number") throw new TypeError(`${what} must be a number`);
  // The range check comes before any arithmetic on the value.
  if (!Number.isInteger(value) || value < 0 || value > MAX_TEXT_LENGTH) {
    throw new RangeError(`${what} must be an integer in 0..${MAX_TEXT_LENGTH}`);
  }
}

export function estimateTokensFromChars(chars: number): number {
  assertOffset(chars, "chars");
  return Math.ceil(chars / CHARS_PER_TOKEN);
}

export function formatShare(tenths: number): string {
  if (typeof tenths !== "number" || !Number.isInteger(tenths) || tenths < 0 || tenths > 1000) {
    throw new RangeError("tenths must be an integer in 0..1000");
  }
  return `${Math.floor(tenths / 10)}.${tenths % 10}`;
}

const overBudget = `estimated token totals exceed MAX_ESTIMATED_TOKENS (${MAX_ESTIMATED_TOKENS})`;

interface Entry {
  node: PartSizeInput;
  depth: number;
  parentIndex: number; // index of the parent entry; -1 only for the root
}

function validateTree(root: PartSizeInput): Entry[] {
  const seenIds = new Set<string>();
  const entries: Entry[] = [];
  const validate = (node: PartSizeInput, depth: number, parentIndex: number, floor: number): void => {
    // Depth is checked first so a cyclic tree ends here, not the stack.
    if (depth > MAX_DEPTH) throw new RangeError(`tree depth exceeds MAX_DEPTH (${MAX_DEPTH})`);
    if (entries.length - 1 >= MAX_NODES) throw new RangeError(`tree has more than MAX_NODES (${MAX_NODES}) parts`);
    if (typeof node !== "object" || node === null) throw new TypeError("node must be a non-null object");
    if (typeof node.id !== "string") throw new TypeError("node.id must be a string");
    if (!Array.isArray(node.children)) throw new TypeError("node.children must be an array");
    assertOffset(node.start, "start");
    assertOffset(node.end, "end");
    if (node.start > node.end) throw new RangeError("start must not exceed end");
    if (parentIndex >= 0) {
      const parent = entries[parentIndex].node;
      if (node.start < parent.start || node.end > parent.end) throw new RangeError("child must lie inside its parent");
      if (node.start < floor) throw new RangeError("children must not overlap and must be in order");
    }
    if (seenIds.has(node.id)) throw new RangeError(`duplicate id: "${node.id}"`);
    seenIds.add(node.id);
    const index = entries.length;
    entries.push({ node, depth, parentIndex });
    // A sibling's floor is the previous sibling's end; adjacent is valid.
    let siblingFloor = node.start;
    for (const child of node.children) {
      validate(child, depth + 1, index, siblingFloor);
      siblingFloor = child.end;
    }
  };
  validate(root, 0, -1, 0);
  return entries;
}

export function computePartSizes(
  root: PartSizeInput,
  estimateTokens: TokenEstimator = estimateTokensFromChars
): PartSizes {
  if (typeof estimateTokens !== "function") throw new TypeError("estimateTokens must be a function");
  // The whole tree is validated before the estimator is ever called. Entry
  // 0 is the root, never a part: every part index below is shifted by one.
  const entries = validateTree(root);
  const count = entries.length - 1;

  const ownChars: number[] = new Array(count);
  const totalChars: number[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const node = entries[i + 1].node;
    let childSpans = 0;
    for (const child of node.children) childSpans += child.end - child.start;
    totalChars[i] = node.end - node.start;
    ownChars[i] = totalChars[i] - childSpans;
  }

  const ownTokens: number[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const result = estimateTokens(ownChars[i]);
    // Checked right after the call, before the result enters any sum.
    if (typeof result !== "number" || !Number.isSafeInteger(result) || result < 0 || result > MAX_ESTIMATED_TOKENS) {
      throw new RangeError(`estimateTokens returned a value outside 0..${MAX_ESTIMATED_TOKENS}`);
    }
    ownTokens[i] = result;
  }

  // Pre-order puts every child after its parent, so a reverse pass adds
  // child totals into the parent before the parent is finalized.
  const totalTokens: number[] = new Array(count).fill(0);
  let promptTotal = 0;
  for (let i = count - 1; i >= 0; i--) {
    const total = totalTokens[i] + ownTokens[i];
    if (total > MAX_ESTIMATED_TOKENS) throw new RangeError(overBudget);
    totalTokens[i] = total;
    const parent = entries[i + 1].parentIndex;
    if (parent === 0) promptTotal += total;
    else totalTokens[parent - 1] += total;
  }
  if (promptTotal > MAX_ESTIMATED_TOKENS) throw new RangeError(overBudget);

  // Integer tenths, largest-remainder over ALL parts' own tokens in
  // pre-order, so every sum of shares is exact. The 1e12 bound keeps
  // tokens * 1000 below 2^53, so every step is integer arithmetic.
  const ownShares: number[] = new Array(count).fill(0);
  const totalShares: number[] = new Array(count).fill(0);
  if (promptTotal > 0) {
    const T = promptTotal;
    const floors: number[] = new Array(count);
    const remainders: number[] = new Array(count);
    let floorSum = 0;
    for (let i = 0; i < count; i++) {
      const scaled = ownTokens[i] * 1000;
      const remainder = scaled % T;
      floors[i] = (scaled - remainder) / T;
      remainders[i] = remainder;
      floorSum += floors[i];
    }
    const order = Array.from({ length: count }, (_, i) => i);
    // Equal remainders go to the part earlier in pre-order.
    order.sort((a, b) => remainders[b] - remainders[a] || a - b);
    const leftover = 1000 - floorSum;
    for (let k = 0; k < leftover; k++) ownShares[order[k]] += 1;
    for (let i = 0; i < count; i++) ownShares[i] += floors[i];
    // Reverse pass: a parent's total share is own + children's totals.
    for (let i = count - 1; i >= 0; i--) {
      totalShares[i] += ownShares[i];
      const parent = entries[i + 1].parentIndex;
      if (parent !== 0) totalShares[parent - 1] += totalShares[i];
    }
  }

  const parts: PartSize[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const parent = entries[i + 1].parentIndex;
    parts[i] = {
      id: entries[i + 1].node.id,
      parentId: parent === 0 ? null : entries[parent].node.id,
      depth: entries[i + 1].depth,
      ownChars: ownChars[i],
      totalChars: totalChars[i],
      estimatedOwnTokens: ownTokens[i],
      estimatedTotalTokens: totalTokens[i],
      ownShareTenths: ownShares[i],
      totalShareTenths: totalShares[i],
    };
  }
  return { estimatedTotalTokens: promptTotal, parts };
}