// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import {
  CHARS_PER_TOKEN,
  MAX_DEPTH,
  MAX_ESTIMATED_TOKENS,
  MAX_NODES,
  MAX_TEXT_LENGTH,
  computePartSizes,
  estimateTokensFromChars,
  formatShare,
  type PartSize,
  type PartSizeInput,
} from "./system-prompt-part-sizes.js";
import { parseSystemPrompt } from "./system-prompt-parser.js";

const n = (id: string, start: number, end: number, children: PartSizeInput[] = []): PartSizeInput => ({
  id,
  start,
  end,
  children,
});

function byId(parts: PartSize[], id: string): PartSize {
  const found = parts.find((p) => p.id === id);
  if (!found) throw new Error(`no part ${id}`);
  return found;
}

function sumTenths(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

// Flat siblings of `count` parts, each `chars` long.
function flat(count: number, chars: number): PartSizeInput {
  const kids: PartSizeInput[] = [];
  for (let i = 0; i < count; i++) kids.push(n(`p${i}`, i * chars, (i + 1) * chars));
  return n("root", 0, count * chars, kids);
}

// Chars are tokens: lets a test set each part's token count by its span length.
const identity = (chars: number): number => chars;

describe("constants", () => {
  it("has the documented values", () => {
    expect(CHARS_PER_TOKEN).toBe(4);
    expect(MAX_DEPTH).toBe(64);
    expect(MAX_NODES).toBe(100_000);
    expect(MAX_TEXT_LENGTH).toBe(50_000_000);
    expect(MAX_ESTIMATED_TOKENS).toBe(1_000_000_000_000);
  });
});

describe("estimateTokensFromChars", () => {
  it.each([
    [0, 0],
    [1, 1],
    [3, 1],
    [4, 1],
    [5, 2],
    [8, 2],
    [9, 3],
    [50_000_000, 12_500_000],
  ])("rounds %i chars up to %i tokens", (chars, tokens) => {
    expect(estimateTokensFromChars(chars)).toBe(tokens);
  });

  it.each([-1, 1.5, Number.NaN, Infinity, 50_000_001, 1e20])("throws RangeError for %s", (value) => {
    expect(() => estimateTokensFromChars(value)).toThrow(RangeError);
  });

  it("throws TypeError for a non-number", () => {
    expect(() => estimateTokensFromChars("5" as unknown as number)).toThrow(TypeError);
    expect(() => estimateTokensFromChars(undefined as unknown as number)).toThrow(TypeError);
  });
});

describe("formatShare", () => {
  it.each([
    [0, "0.0"],
    [5, "0.5"],
    [10, "1.0"],
    [999, "99.9"],
    [1000, "100.0"],
    [333, "33.3"],
  ])("formats %i tenths as %s", (tenths, text) => {
    expect(formatShare(tenths)).toBe(text);
  });

  it.each([-1, 1001, 1.5, Number.NaN, Infinity, 1e20])("throws RangeError for %s", (value) => {
    expect(() => formatShare(value)).toThrow(RangeError);
  });
});

describe("own text rule", () => {
  // root 0..100; A 10..60 holds B 20..40 and C 45..55. A's own = 50 - 20 - 10 = 20 chars.
  const tree = n("root", 0, 100, [n("A", 10, 60, [n("B", 20, 40), n("C", 45, 55)])]);

  it("subtracts the children's whole spans from the parent's span", () => {
    const { parts } = computePartSizes(tree);
    expect(byId(parts, "A")).toMatchObject({ ownChars: 20, totalChars: 50, depth: 1, parentId: null });
    expect(byId(parts, "B")).toMatchObject({ ownChars: 20, totalChars: 20, depth: 2, parentId: "A" });
    expect(byId(parts, "C")).toMatchObject({ ownChars: 10, totalChars: 10, depth: 2, parentId: "A" });
  });

  it("excludes the root's own gaps (here 50 chars) from every figure", () => {
    const sizes = computePartSizes(tree);
    expect(sizes.parts.map((p) => p.id)).toEqual(["A", "B", "C"]);
    // ceil(20/4)=5, ceil(20/4)=5, ceil(10/4)=3
    expect(sizes.estimatedTotalTokens).toBe(13);
  });

  it("gives a child that fills its parent a parent own of 0", () => {
    const { parts } = computePartSizes(n("root", 0, 10, [n("A", 0, 10, [n("B", 0, 10)])]));
    expect(byId(parts, "A")).toMatchObject({ ownChars: 0, totalChars: 10, estimatedOwnTokens: 0, estimatedTotalTokens: 3 });
    expect(byId(parts, "B")).toMatchObject({ ownChars: 10, estimatedOwnTokens: 3 });
  });

  it("allows adjacent siblings with no gap", () => {
    const { parts } = computePartSizes(n("root", 0, 8, [n("A", 0, 4), n("B", 4, 8)]));
    expect(parts.map((p) => p.ownChars)).toEqual([4, 4]);
  });

  it("does not read the node's depth field or text", () => {
    const loose = { id: "A", start: 0, end: 4, children: [], depth: 99, tagName: "x" } as PartSizeInput;
    const { parts } = computePartSizes(n("root", 0, 4, [loose]));
    expect(parts[0].depth).toBe(1);
  });
});

describe("estimates and totals", () => {
  it("estimates each node's own text, never the parent as a whole", () => {
    // A own 1 char, B 1 char: each ceil(1/4)=1, total 2. Estimating A's 2 chars at once would give 1.
    const { parts, estimatedTotalTokens } = computePartSizes(n("root", 0, 2, [n("A", 0, 2, [n("B", 1, 2)])]));
    expect(byId(parts, "A")).toMatchObject({ estimatedOwnTokens: 1, estimatedTotalTokens: 2 });
    expect(byId(parts, "B").estimatedTotalTokens).toBe(1);
    expect(estimatedTotalTokens).toBe(2);
  });

  it("uses an injected estimator and keeps own + children's = total exactly", () => {
    const estimator = (chars: number): number => chars * 3 + 7;
    const tree = n("root", 0, 200, [
      n("A", 0, 100, [n("B", 10, 30), n("C", 40, 90, [n("D", 50, 60)])]),
      n("E", 100, 150),
    ]);
    const { parts, estimatedTotalTokens } = computePartSizes(tree, estimator);
    expect(byId(parts, "D").estimatedTotalTokens).toBe(10 * 3 + 7);
    expect(byId(parts, "C").estimatedOwnTokens).toBe(40 * 3 + 7);
    expect(byId(parts, "C").estimatedTotalTokens).toBe(127 + 37);
    expect(byId(parts, "A").estimatedOwnTokens).toBe(30 * 3 + 7);
    expect(byId(parts, "A").estimatedTotalTokens).toBe(97 + 67 + 164);
    expect(estimatedTotalTokens).toBe(byId(parts, "A").estimatedTotalTokens + byId(parts, "E").estimatedTotalTokens);
  });

  it("calls the estimator once per part in pre-order with the own char count, including 0", () => {
    const calls: number[] = [];
    const tree = n("root", 0, 100, [n("A", 0, 30, [n("B", 0, 10), n("C", 10, 30)]), n("D", 30, 30), n("E", 40, 50)]);
    computePartSizes(tree, (chars) => {
      calls.push(chars);
      return chars;
    });
    // A own 0, B 10, C 20, D 0, E 10 (pre-order: A, B, C, D, E)
    expect(calls).toEqual([0, 10, 20, 0, 10]);
  });

  it("lists parts in pre-order, parents before their children", () => {
    const tree = n("root", 0, 100, [n("A", 0, 40, [n("B", 0, 10, [n("C", 0, 5)]), n("D", 10, 20)]), n("E", 50, 60)]);
    expect(computePartSizes(tree).parts.map((p) => p.id)).toEqual(["A", "B", "C", "D", "E"]);
  });

  it("does not call the estimator when the tree is invalid", () => {
    let calls = 0;
    const bad = n("root", 0, 10, [n("A", 0, 5), n("B", 4, 8)]);
    expect(() =>
      computePartSizes(bad, (c) => {
        calls += 1;
        return c;
      }),
    ).toThrow(RangeError);
    expect(calls).toBe(0);
  });

  it("does not mutate the input", () => {
    const tree = n("root", 0, 20, [n("A", 0, 10, [n("B", 2, 4)])]);
    const copy = JSON.stringify(tree);
    const frozen = JSON.parse(copy) as PartSizeInput;
    const deepFreeze = (node: PartSizeInput): void => {
      Object.freeze(node);
      Object.freeze(node.children);
      node.children.forEach(deepFreeze);
    };
    deepFreeze(frozen);
    expect(() => computePartSizes(frozen)).not.toThrow();
    expect(JSON.stringify(frozen)).toBe(copy);
  });
});

describe("shares", () => {
  it("gives the extra tenth to the largest remainder, not to rounding", () => {
    // tokens 3,2,2 of 7: exact 428.57, 285.71, 285.71; floors 428,285,285; two extra tenths go to the two 0.71s.
    const tree = n("root", 0, 7, [n("A", 0, 3), n("B", 3, 5), n("C", 5, 7)]);
    const { parts } = computePartSizes(tree, identity);
    expect(parts.map((p) => p.ownShareTenths)).toEqual([428, 286, 286]);
    expect(sumTenths(parts.map((p) => p.totalShareTenths))).toBe(1000);
  });

  it("breaks equal remainders by pre-order position (earlier first)", () => {
    const { parts } = computePartSizes(flat(3, 1), identity);
    expect(parts.map((p) => p.ownShareTenths)).toEqual([334, 333, 333]);
  });

  it("gives six of seven equal parts an extra tenth, the last none", () => {
    const { parts } = computePartSizes(flat(7, 1), identity);
    expect(parts.map((p) => p.ownShareTenths)).toEqual([143, 143, 143, 143, 143, 143, 142]);
  });

  it("lets a later, larger remainder beat an earlier, smaller one", () => {
    // tokens 1,1,1,2 ... use 6 parts: 1,1,1,1,1,2 of 7 -> 142.86 each of the 1s (rem 6), 285.71 (rem 5).
    // floors 142*5+285 = 995; leftover 5; remainders 6,6,6,6,6,5 -> the five 1-token parts win.
    const sizes = [1, 1, 1, 1, 1, 2];
    const kids: PartSizeInput[] = [];
    let at = 0;
    sizes.forEach((s, i) => {
      kids.push(n(`p${i}`, at, at + s));
      at += s;
    });
    const { parts } = computePartSizes(n("root", 0, at, kids), identity);
    expect(parts.map((p) => p.ownShareTenths)).toEqual([143, 143, 143, 143, 143, 285]);
  });

  it("applies the leftover over every part in pre-order, not per sibling group", () => {
    // tokens: A own 1, B (child of A) 1, C 1 -> pre-order A, B, C, 1000/3 each, extra tenth to A.
    const tree = n("root", 0, 3, [n("A", 0, 2, [n("B", 1, 2)]), n("C", 2, 3)]);
    const { parts } = computePartSizes(tree, identity);
    expect(parts.map((p) => p.ownShareTenths)).toEqual([334, 333, 333]);
    expect(byId(parts, "A").totalShareTenths).toBe(667);
    expect(byId(parts, "C").totalShareTenths).toBe(333);
  });

  it("makes a parent's total share its own plus its children's, and top-level shares add to 1000", () => {
    const tree = n("root", 0, 100, [n("A", 0, 37, [n("B", 3, 11), n("C", 12, 20, [n("D", 13, 15)])]), n("E", 40, 77), n("F", 80, 100)]);
    const { parts } = computePartSizes(tree, identity);
    for (const parent of parts) {
      const kids = parts.filter((p) => p.parentId === parent.id);
      expect(parent.totalShareTenths).toBe(parent.ownShareTenths + sumTenths(kids.map((k) => k.totalShareTenths)));
    }
    expect(sumTenths(parts.filter((p) => p.parentId === null).map((p) => p.totalShareTenths))).toBe(1000);
    expect(sumTenths(parts.map((p) => p.ownShareTenths))).toBe(1000);
  });

  it("gives a single part 100.0", () => {
    const { parts } = computePartSizes(n("root", 0, 9, [n("A", 2, 9)]));
    expect(parts[0].totalShareTenths).toBe(1000);
    expect(formatShare(parts[0].totalShareTenths)).toBe("100.0");
  });

  it("gives every share 0 when the total is 0", () => {
    const empty = computePartSizes(n("root", 0, 10, [n("A", 0, 0), n("B", 3, 3, [n("C", 3, 3)])]));
    expect(empty.estimatedTotalTokens).toBe(0);
    for (const part of empty.parts) {
      expect(part.ownShareTenths).toBe(0);
      expect(part.totalShareTenths).toBe(0);
    }
    const zeroEstimator = computePartSizes(flat(3, 5), () => 0);
    expect(zeroEstimator.parts.map((p) => p.totalShareTenths)).toEqual([0, 0, 0]);
  });

  it("gives a zero-token part 0 even when others take 100", () => {
    const { parts } = computePartSizes(n("root", 0, 9, [n("A", 0, 0), n("B", 0, 9)]), identity);
    expect(parts.map((p) => p.totalShareTenths)).toEqual([0, 1000]);
  });

  it("stays exact with figures near the token bound", () => {
    const half = MAX_ESTIMATED_TOKENS / 2;
    const { parts, estimatedTotalTokens } = computePartSizes(flat(2, 1), () => half);
    expect(estimatedTotalTokens).toBe(MAX_ESTIMATED_TOKENS);
    expect(parts.map((p) => p.ownShareTenths)).toEqual([500, 500]);
    // 3 parts of (MAX/3 rounded down) leave remainders that only exact integer math gets right.
    const third = Math.floor(MAX_ESTIMATED_TOKENS / 3);
    const three = computePartSizes(flat(3, 1), () => third);
    expect(three.parts.map((p) => p.ownShareTenths)).toEqual([334, 333, 333]);
  });

  it("keeps a near-total part at 100.0 and a tiny one at 0.0 with a huge total", () => {
    // total 999_999_999_999: exact 999.999999999 and 0.000000001 tenths-of-percent; extra tenth goes to the first.
    const estimates = [999_999_999_998, 1];
    let i = 0;
    const { parts } = computePartSizes(flat(2, 1), () => estimates[i++]);
    expect(parts.map((p) => p.ownShareTenths)).toEqual([1000, 0]);
  });
});

describe("empty and minimal trees", () => {
  it("returns total 0 and no parts for a root without children", () => {
    expect(computePartSizes(n("root", 0, 0))).toEqual({ estimatedTotalTokens: 0, parts: [] });
    expect(computePartSizes(n("root", 0, 500))).toEqual({ estimatedTotalTokens: 0, parts: [] });
    expect(computePartSizes(n("root", 7, 7))).toEqual({ estimatedTotalTokens: 0, parts: [] });
  });

  it("does not call the estimator for a root without children", () => {
    let calls = 0;
    computePartSizes(n("root", 0, 10), (c) => {
      calls += 1;
      return c;
    });
    expect(calls).toBe(0);
  });

  it("handles a part with no children", () => {
    const { parts } = computePartSizes(n("root", 0, 5, [n("A", 0, 5)]));
    expect(parts).toEqual([
      {
        id: "A",
        parentId: null,
        depth: 1,
        ownChars: 5,
        totalChars: 5,
        estimatedOwnTokens: 2,
        estimatedTotalTokens: 2,
        ownShareTenths: 1000,
        totalShareTenths: 1000,
      },
    ]);
  });

  it("handles an empty-text part", () => {
    const { parts } = computePartSizes(n("root", 0, 5, [n("A", 2, 2)]));
    expect(parts[0]).toMatchObject({ ownChars: 0, totalChars: 0, estimatedTotalTokens: 0 });
  });
});

describe("estimator errors", () => {
  const tree = n("root", 0, 4, [n("A", 0, 4)]);

  it.each([
    ["NaN", Number.NaN],
    ["negative", -1],
    ["fraction", 1.5],
    ["Infinity", Infinity],
    ["1e20", 1e20],
    ["above the bound", MAX_ESTIMATED_TOKENS + 1],
    ["unsafe integer", Number.MAX_SAFE_INTEGER + 2],
    ["string", "3"],
    ["undefined", undefined],
    ["null", null],
  ])("throws RangeError when the estimator returns %s", (_name, value) => {
    expect(() => computePartSizes(tree, () => value as number)).toThrow(RangeError);
  });

  it("accepts exactly the bound", () => {
    const { parts } = computePartSizes(tree, () => MAX_ESTIMATED_TOKENS);
    expect(parts[0].estimatedOwnTokens).toBe(MAX_ESTIMATED_TOKENS);
    expect(parts[0].totalShareTenths).toBe(1000);
  });

  it("throws RangeError when the summed total passes the bound", () => {
    expect(() => computePartSizes(flat(2, 1), () => 600_000_000_000)).toThrow(RangeError);
    expect(() => computePartSizes(n("root", 0, 2, [n("A", 0, 2, [n("B", 0, 1)])]), () => MAX_ESTIMATED_TOKENS)).toThrow(RangeError);
  });

  it("lets the estimator's own exception through unchanged", () => {
    const boom = new Error("boom");
    expect(() =>
      computePartSizes(tree, () => {
        throw boom;
      }),
    ).toThrow(boom);
  });

  it("throws TypeError for a non-function estimator", () => {
    expect(() => computePartSizes(tree, "x" as unknown as (c: number) => number)).toThrow(TypeError);
    expect(() => computePartSizes(tree, null as unknown as (c: number) => number)).toThrow(TypeError);
  });
});

describe("input errors", () => {
  it.each([null, undefined, 5, "root"])("throws TypeError for root %s", (root) => {
    expect(() => computePartSizes(root as unknown as PartSizeInput)).toThrow(TypeError);
  });

  it("throws TypeError for a non-object child", () => {
    expect(() => computePartSizes(n("root", 0, 5, [null as unknown as PartSizeInput]))).toThrow(TypeError);
    expect(() => computePartSizes(n("root", 0, 5, ["x" as unknown as PartSizeInput]))).toThrow(TypeError);
  });

  it("throws TypeError for a non-string id", () => {
    expect(() => computePartSizes(n("root", 0, 5, [{ id: 7, start: 0, end: 1, children: [] } as unknown as PartSizeInput]))).toThrow(TypeError);
  });

  it("throws TypeError for non-array children", () => {
    expect(() => computePartSizes({ id: "root", start: 0, end: 5, children: "x" } as unknown as PartSizeInput)).toThrow(TypeError);
    expect(() => computePartSizes(n("root", 0, 5, [{ id: "A", start: 0, end: 1 } as unknown as PartSizeInput]))).toThrow(TypeError);
  });

  it("throws TypeError for non-number offsets", () => {
    expect(() => computePartSizes(n("root", "0" as unknown as number, 5))).toThrow(TypeError);
    expect(() => computePartSizes(n("root", 0, 5, [n("A", 0, "3" as unknown as number)]))).toThrow(TypeError);
    expect(() => computePartSizes(n("root", 0, 5, [n("A", undefined as unknown as number, 3)]))).toThrow(TypeError);
  });

  it.each([
    ["NaN", Number.NaN],
    ["negative", -1],
    ["fraction", 0.5],
    ["Infinity", Infinity],
    ["1e20", 1e20],
    ["above the text bound", 50_000_001],
  ])("throws RangeError for an end offset that is %s", (_name, end) => {
    expect(() => computePartSizes(n("root", 0, 10, [n("A", 0, end)]))).toThrow(RangeError);
    expect(() => computePartSizes(n("root", 0, end))).toThrow(RangeError);
  });

  it.each([-1, 0.5, Number.NaN, 1e20])("throws RangeError for a start offset of %s", (start) => {
    expect(() => computePartSizes(n("root", 0, 10, [n("A", start, 5)]))).toThrow(RangeError);
  });

  it("accepts the text length bound exactly and rejects one past it", () => {
    const ok = computePartSizes(n("root", 0, MAX_TEXT_LENGTH, [n("A", 0, MAX_TEXT_LENGTH)]));
    expect(ok.estimatedTotalTokens).toBe(12_500_000);
    expect(() => computePartSizes(n("root", 0, MAX_TEXT_LENGTH + 1, [n("A", 0, 1)]))).toThrow(RangeError);
  });

  it("throws RangeError when start is after end", () => {
    expect(() => computePartSizes(n("root", 0, 10, [n("A", 6, 5)]))).toThrow(RangeError);
  });

  it("throws RangeError for a child outside its parent", () => {
    expect(() => computePartSizes(n("root", 0, 10, [n("A", 5, 12)]))).toThrow(RangeError);
    expect(() => computePartSizes(n("root", 5, 10, [n("A", 4, 8)]))).toThrow(RangeError);
    expect(() => computePartSizes(n("root", 0, 20, [n("A", 5, 10, [n("B", 4, 8)])]))).toThrow(RangeError);
    expect(() => computePartSizes(n("root", 0, 20, [n("A", 5, 10, [n("B", 6, 11)])]))).toThrow(RangeError);
  });

  it("throws RangeError for overlapping or out-of-order siblings", () => {
    expect(() => computePartSizes(n("root", 0, 10, [n("A", 0, 5), n("B", 4, 8)]))).toThrow(RangeError);
    expect(() => computePartSizes(n("root", 0, 10, [n("A", 5, 8), n("B", 0, 3)]))).toThrow(RangeError);
  });

  it("throws RangeError for duplicate ids, including the root's", () => {
    expect(() => computePartSizes(n("root", 0, 10, [n("A", 0, 2), n("A", 3, 5)]))).toThrow(RangeError);
    expect(() => computePartSizes(n("root", 0, 10, [n("A", 0, 5, [n("A", 1, 2)])]))).toThrow(RangeError);
    expect(() => computePartSizes(n("root", 0, 10, [n("root", 0, 5)]))).toThrow(RangeError);
  });

  it("throws RangeError for a cycle", () => {
    const loop: PartSizeInput = { id: "A", start: 0, end: 5, children: [] };
    (loop.children as PartSizeInput[]).push(loop);
    expect(() => computePartSizes(n("root", 0, 5, [loop]))).toThrow(RangeError);
  });

  it("throws RangeError for a cycle with distinct ids per level too", () => {
    // A tree 70 levels deep stands in for a cycle that renames ids: the depth limit stops it.
    let node = n("d70", 0, 5);
    for (let i = 69; i >= 1; i--) node = n(`d${i}`, 0, 5, [node]);
    expect(() => computePartSizes(n("root", 0, 5, [node]))).toThrow(RangeError);
  });
});

describe("depth and node limits", () => {
  function chain(levels: number): PartSizeInput {
    let node = n(`d${levels}`, 0, 8);
    for (let i = levels - 1; i >= 1; i--) node = n(`d${i}`, 0, 8, [node]);
    return n("root", 0, 8, [node]);
  }

  it("accepts a part at depth 64 and rejects depth 65", () => {
    const { parts } = computePartSizes(chain(64));
    expect(parts).toHaveLength(64);
    expect(parts[63].depth).toBe(64);
    expect(() => computePartSizes(chain(65))).toThrow(RangeError);
    expect(() => computePartSizes(chain(1000))).toThrow(RangeError);
  });

  it("accepts 100000 parts and rejects 100001", () => {
    expect(computePartSizes(flat(100_000, 1)).parts).toHaveLength(100_000);
    expect(() => computePartSizes(flat(100_001, 1))).toThrow(RangeError);
  });

  it("keeps the 100000-part shares exact", () => {
    const { parts } = computePartSizes(flat(100_000, 1), identity);
    expect(sumTenths(parts.map((p) => p.ownShareTenths))).toBe(1000);
    expect(parts[0].ownShareTenths).toBe(1);
    expect(parts[99_999].ownShareTenths).toBe(0);
  });
});

// Small seeded generator: results must not depend on Math.random.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomTree(rand: () => number): PartSizeInput {
  let counter = 0;
  const int = (max: number): number => Math.floor(rand() * (max + 1));
  function build(start: number, end: number, depth: number): PartSizeInput[] {
    const kids: PartSizeInput[] = [];
    let cursor = start;
    const count = depth > 3 ? 0 : int(4);
    for (let i = 0; i < count && cursor <= end; i++) {
      const s = cursor + int(5);
      const e = Math.min(end, s + int(60));
      if (s > end) break;
      const id = `n${counter++}`;
      kids.push({ id, start: s, end: e, children: build(s, e, depth + 1) });
      cursor = e;
    }
    return kids;
  }
  const end = 300;
  return { id: "root", start: 0, end, children: build(0, end, 0) };
}

describe("properties (seeded)", () => {
  const estimators: [string, (c: number) => number][] = [
    ["default", estimateTokensFromChars],
    ["identity", (c) => c],
    ["affine", (c) => c * 3 + 7],
    ["lumpy", (c) => (c % 7) * 11],
    ["zero", () => 0],
  ];

  it("keeps the three plan invariants and exact shares over 300 random trees", () => {
    const rand = mulberry32(14);
    for (let t = 0; t < 300; t++) {
      const tree = randomTree(rand);
      const [, estimator] = estimators[t % estimators.length];
      const { parts, estimatedTotalTokens } = computePartSizes(tree, estimator);
      const top = parts.filter((p) => p.parentId === null);
      expect(top.map((p) => p.id)).toEqual(tree.children.map((c) => c.id));
      // 1. own + children's totals = parent's total
      for (const part of parts) {
        const kids = parts.filter((p) => p.parentId === part.id);
        expect(part.estimatedTotalTokens).toBe(part.estimatedOwnTokens + kids.reduce((a, k) => a + k.estimatedTotalTokens, 0));
        expect(part.totalChars).toBe(part.ownChars + kids.reduce((a, k) => a + k.totalChars, 0));
        expect(part.totalShareTenths).toBe(part.ownShareTenths + sumTenths(kids.map((k) => k.totalShareTenths)));
        expect(part.ownChars).toBeGreaterThanOrEqual(0);
      }
      // 2. top-level totals = the prompt's total
      expect(top.reduce((a, p) => a + p.estimatedTotalTokens, 0)).toBe(estimatedTotalTokens);
      // 3. shares sum to exactly 100.0 (or 0 for an empty prompt)
      const expected = estimatedTotalTokens > 0 ? 1000 : 0;
      expect(sumTenths(top.map((p) => p.totalShareTenths))).toBe(expected);
      expect(sumTenths(parts.map((p) => p.ownShareTenths))).toBe(expected);
      // largest remainder: each share is within one tenth of exact
      if (estimatedTotalTokens > 0) {
        for (const p of parts) {
          const exact = (p.estimatedOwnTokens * 1000) / estimatedTotalTokens;
          expect(Math.abs(p.ownShareTenths - exact)).toBeLessThan(1);
        }
      }
    }
  });

  it("is deterministic", () => {
    const tree = randomTree(mulberry32(99));
    expect(computePartSizes(tree)).toEqual(computePartSizes(tree));
  });
});

describe("fixture prompt (synthetic)", () => {
  const text = [
    "You are a careful coding assistant working in a shared repository.",
    "<instructions>",
    "Keep answers short. Ask before deleting anything.",
    "<style>Use plain words and short sentences.</style>",
    "<safety>Never print secrets. Never run unknown scripts.</safety>",
    "</instructions>",
    "<tools>",
    "<tool><name>search</name><description>Find text in files.</description></tool>",
    "<tool><name>edit</name><description>Change a file in place.</description></tool>",
    "</tools>",
    "<workspace>The project uses TypeScript and a small test suite.</workspace>",
    "Reply in English.",
  ].join("\n");
  const parsed = parseSystemPrompt(text);

  it("is not malformed", () => {
    expect(parsed.malformed).toBe(false);
    expect(parsed.root.children.length).toBeGreaterThanOrEqual(5);
  });

  it("satisfies the three invariants with the default estimator", () => {
    const { parts, estimatedTotalTokens } = computePartSizes(parsed.root);
    expect(parts.length).toBeGreaterThan(10);
    for (const part of parts) {
      const kids = parts.filter((p) => p.parentId === part.id);
      expect(part.estimatedTotalTokens).toBe(part.estimatedOwnTokens + kids.reduce((a, k) => a + k.estimatedTotalTokens, 0));
    }
    const top = parts.filter((p) => p.parentId === null);
    expect(top.reduce((a, p) => a + p.estimatedTotalTokens, 0)).toBe(estimatedTotalTokens);
    expect(sumTenths(top.map((p) => p.totalShareTenths))).toBe(1000);
    expect(formatShare(sumTenths(top.map((p) => p.totalShareTenths)))).toBe("100.0");
  });

  it("matches an independent count of own characters", () => {
    const { parts, estimatedTotalTokens } = computePartSizes(parsed.root);
    function ownChars(node: PartSizeInput): number {
      return node.end - node.start - node.children.reduce((a, c) => a + (c.end - c.start), 0);
    }
    const all: PartSizeInput[] = [];
    (function collect(node: PartSizeInput): void {
      for (const child of node.children) {
        all.push(child);
        collect(child);
      }
    })(parsed.root);
    expect(parts.map((p) => p.id)).toEqual(all.map((c) => c.id));
    expect(parts.map((p) => p.ownChars)).toEqual(all.map(ownChars));
    expect(estimatedTotalTokens).toBe(all.reduce((a, c) => a + Math.ceil(ownChars(c) / 4), 0));
    const instructions = byId(parts, parsed.root.children.find((c) => c.tagName === "instructions")!.id);
    expect(instructions.totalChars).toBeGreaterThan(instructions.ownChars);
  });
});
