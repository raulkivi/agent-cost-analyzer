// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import {
  MAX_DEPTH,
  MAX_ESTIMATED_TOKENS,
  MAX_NODES,
  MAX_TEXT_LENGTH,
  computePartSizes,
  estimateTokensFromChars,
  formatShare,
} from "./system-prompt-part-sizes.js";
import type { PartSizeInput } from "./system-prompt-part-sizes.js";
import { parseSystemPrompt } from "./system-prompt-parser.js";

function node(
  id: string,
  start: number,
  end: number,
  children: readonly PartSizeInput[] = []
): PartSizeInput {
  return { id, start, end, children };
}

function identity(chars: number): number {
  return chars;
}

describe("estimateTokensFromChars", () => {
  it("rounds each character count up to whole tokens (test 6)", () => {
    expect(estimateTokensFromChars(0)).toBe(0);
    expect(estimateTokensFromChars(1)).toBe(1);
    expect(estimateTokensFromChars(3)).toBe(1);
    expect(estimateTokensFromChars(4)).toBe(1);
    expect(estimateTokensFromChars(5)).toBe(2);
    expect(estimateTokensFromChars(8)).toBe(2);
    expect(estimateTokensFromChars(9)).toBe(3);
    expect(estimateTokensFromChars(MAX_TEXT_LENGTH)).toBe(12_500_000);
  });

  it("throws RangeError outside 0..MAX_TEXT_LENGTH and TypeError for non-numbers", () => {
    for (const bad of [-1, 1.5, NaN, Infinity, MAX_TEXT_LENGTH + 1, 1e20]) {
      expect(() => estimateTokensFromChars(bad)).toThrow(RangeError);
    }
    for (const bad of ["5", undefined]) {
      expect(() => estimateTokensFromChars(bad as unknown as number)).toThrow(TypeError);
    }
  });
});

describe("formatShare", () => {
  it("renders integer tenths as a percent string (test 21)", () => {
    expect(formatShare(0)).toBe("0.0");
    expect(formatShare(5)).toBe("0.5");
    expect(formatShare(10)).toBe("1.0");
    expect(formatShare(999)).toBe("99.9");
    expect(formatShare(1000)).toBe("100.0");
    expect(formatShare(333)).toBe("33.3");
    for (const bad of [-1, 1001, 1.5, NaN, Infinity, 1e20]) {
      expect(() => formatShare(bad)).toThrow(RangeError);
    }
    expect(() => formatShare("5" as unknown as number)).toThrow(RangeError);
  });
});

describe("own characters and structure", () => {
  it("reports the worked example from the spec (test 1)", () => {
    // root 0..100 holds A 10..60 which holds B 20..40 and C 45..55.
    const tree = node("root", 0, 100, [
      node("A", 10, 60, [node("B", 20, 40), node("C", 45, 55)]),
    ]);

    const result = computePartSizes(tree);

    expect(result.parts.map((p) => p.id)).toEqual(["A", "B", "C"]);
    const [a, b, c] = result.parts;
    expect(a).toMatchObject({
      parentId: null,
      depth: 1,
      ownChars: 20,
      totalChars: 50,
    });
    expect(b).toMatchObject({ parentId: "A", depth: 2, ownChars: 20, totalChars: 20 });
    expect(c).toMatchObject({ ownChars: 10, totalChars: 10 });
    expect(result.estimatedTotalTokens).toBe(5 + 5 + 3);
  });

  it("handles a child filling its parent exactly (test 2)", () => {
    // A's own characters are 0 when B fills A exactly.
    const tree = node("root", 0, 10, [node("A", 0, 10, [node("B", 0, 10)])]);

    const result = computePartSizes(tree);

    const [a, b] = result.parts;
    expect(a.ownChars).toBe(0);
    expect(a.estimatedOwnTokens).toBe(0);
    expect(a.estimatedTotalTokens).toBe(3); // ceil(10 / 4) = 3, from B only.
    expect(b.ownChars).toBe(10);
  });

  it("accepts adjacent siblings and ignores extra properties (test 3)", () => {
    const a = { id: "A", start: 0, end: 4, children: [], depth: 99 } as PartSizeInput;
    const b = { id: "B", start: 4, end: 8, children: [] } as PartSizeInput;
    const tree = node("root", 0, 8, [a, b]);

    const result = computePartSizes(tree);

    expect(result.parts.map((p) => p.id)).toEqual(["A", "B"]);
    expect(result.parts[0].depth).toBe(1);
  });

  it("walks pre-order with nesting (test 4)", () => {
    const tree = node("root", 0, 100, [
      node("A", 0, 40, [
        node("B", 0, 10, [node("C", 0, 5)]),
        node("D", 10, 20),
      ]),
      node("E", 50, 60),
    ]);

    const result = computePartSizes(tree);

    expect(result.parts.map((p) => p.id)).toEqual(["A", "B", "C", "D", "E"]);
  });

  it("handles childless parts and zero-length parts (test 5)", () => {
    const tree = node("root", 0, 10, [node("A", 0, 10), node("B", 10, 10)]);

    const result = computePartSizes(tree);

    const [a, b] = result.parts;
    expect(a.ownChars).toBe(a.totalChars);
    expect(a.totalShareTenths).toBe(1000);
    expect(b.ownChars).toBe(0);
    expect(b.estimatedOwnTokens).toBe(0);
  });

  it("estimates each part independently instead of from the parent span (test 7)", () => {
    // A own 1 char, B 1 char: each rounds up to 1 token, so A's total is 2.
    const tree = node("root", 0, 2, [node("A", 0, 2, [node("B", 1, 2)])]);

    const result = computePartSizes(tree);

    const [a, b] = result.parts;
    expect(a.ownChars).toBe(1);
    expect(a.estimatedTotalTokens).toBe(2);
    expect(b.estimatedOwnTokens).toBe(1);
    expect(result.estimatedTotalTokens).toBe(2);
  });

  it("applies the injected estimator per part with independent rounding (test 8)", () => {
    const tree = node("root", 0, 200, [
      node("A", 0, 100, [
        node("B", 10, 30),
        node("C", 40, 90, [node("D", 50, 60)]),
      ]),
      node("E", 100, 150),
    ]);
    const triple = (chars: number): number => chars * 3 + 7;

    const result = computePartSizes(tree, triple);

    const byId = new Map(result.parts.map((p) => [p.id, p]));
    const d = byId.get("D")!;
    const b = byId.get("B")!;
    const c = byId.get("C")!;
    const a = byId.get("A")!;
    const e = byId.get("E")!;
    expect(d.estimatedOwnTokens).toBe(37); // 10 * 3 + 7
    expect(b.estimatedOwnTokens).toBe(67); // 20 * 3 + 7
    expect(c.ownChars).toBe(40);
    expect(c.estimatedOwnTokens).toBe(127); // 40 * 3 + 7
    expect(c.estimatedTotalTokens).toBe(164); // 127 + 37
    expect(a.ownChars).toBe(30);
    expect(a.estimatedOwnTokens).toBe(97); // 30 * 3 + 7
    expect(a.estimatedTotalTokens).toBe(328); // 97 + 67 + 164
    expect(result.estimatedTotalTokens).toBe(a.estimatedTotalTokens + e.estimatedTotalTokens);
    for (const part of result.parts) {
      expect(part.estimatedTotalTokens).toBe(
        part.estimatedOwnTokens + partTotal(result.parts, part.id)
      );
    }
  });

  it("calls the estimator once per part in pre-order (test 9)", () => {
    const calls: number[] = [];
    const logger = (chars: number): number => {
      calls.push(chars);
      return chars;
    };
    const tree = node("root", 0, 100, [
      node("A", 0, 30, [node("B", 0, 10), node("C", 10, 30)]),
      node("D", 30, 30),
      node("E", 40, 50),
    ]);

    computePartSizes(tree, logger);

    expect(calls).toEqual([0, 10, 20, 0, 10]);

    calls.length = 0;
    computePartSizes(node("root", 0, 10, [node("A", 0, 10)]), logger);
    expect(calls).toEqual([10]);

    calls.length = 0;
    expect(() =>
      computePartSizes(
        node("root", 0, 10, [node("A", 0, 5), node("B", 4, 8)])
      )
    ).toThrow(RangeError);
    expect(calls).toHaveLength(0);
  });

  it("validates estimator results and passes estimator exceptions through (test 10)", () => {
    const tree = node("root", 0, 10, [node("A", 0, 10)]);
    const badResults = [
      NaN,
      -1,
      1.5,
      Infinity,
      1e20,
      MAX_ESTIMATED_TOKENS + 1,
      Number.MAX_SAFE_INTEGER + 2,
      "3",
      undefined,
      null,
    ];
    for (const bad of badResults) {
      expect(() => computePartSizes(tree, () => bad as unknown as number)).toThrow(RangeError);
    }
    const exact = computePartSizes(tree, () => MAX_ESTIMATED_TOKENS);
    expect(exact.parts[0].ownShareTenths).toBe(1000);

    expect(() =>
      computePartSizes(tree, () => MAX_ESTIMATED_TOKENS / 2)
    ).not.toThrow();

    expect(() =>
      computePartSizes(
        node("root", 0, 20, [node("A", 0, 10), node("B", 10, 20)]),
        () => 600_000_000_000
      )
    ).toThrow(RangeError);

    expect(() =>
      computePartSizes(
        node("root", 0, 20, [node("A", 0, 10, [node("B", 0, 10)])]),
        () => MAX_ESTIMATED_TOKENS
      )
    ).toThrow(RangeError);

    const boom = new Error("boom");
    expect(() => computePartSizes(tree, () => {
      throw boom;
    })).toThrow(boom);

    expect(() => computePartSizes(tree, "x" as unknown as typeof identity)).toThrow(TypeError);
    expect(() => computePartSizes(tree, null as unknown as typeof identity)).toThrow(TypeError);
  });

  it("never mutates its input (test 11)", () => {
    const tree = node("root", 0, 100, [
      node("A", 10, 60, [node("B", 20, 40), node("C", 45, 55)]),
    ]);
    deepFreeze(tree);

    const frozen = computePartSizes(tree);
    const fresh = computePartSizes(node("root", 0, 100, [
      node("A", 10, 60, [node("B", 20, 40), node("C", 45, 55)]),
    ]));

    expect(frozen).toEqual(fresh);
  });
});

describe("shares", () => {
  const identityTree = (widths: number[]): PartSizeInput => {
    let cursor = 0;
    const children = widths.map((w, i) => {
      const start = cursor;
      cursor += w;
      return node(`p${i}`, start, start + w);
    });
    return node("root", 0, cursor, children);
  };

  it("apportions with the largest-remainder method (tests 12-14)", () => {
    expect(sharesOf(identityTree([3, 2, 2]), identity)).toEqual([428, 286, 286]);
    expect(sharesOf(identityTree([1, 1, 1]), identity)).toEqual([334, 333, 333]);
    expect(sharesOf(identityTree([1, 1, 1, 1, 1, 1, 1]), identity)).toEqual([
      143, 143, 143, 143, 143, 143, 142,
    ]);
    expect(sharesOf(identityTree([1, 1, 1, 1, 1, 2]), identity)).toEqual([
      143, 143, 143, 143, 143, 285,
    ]);
  });

  it("apportions over all levels in pre-order, not per sibling group (test 15)", () => {
    // A own 1 (children take 1 of A's 2), B 1, C 1: three equal remainders,
    // the tie goes to the earliest part in pre-order.
    const tree = node("root", 0, 3, [
      node("A", 0, 2, [node("B", 1, 2)]),
      node("C", 2, 3),
    ]);

    const result = computePartSizes(tree, identity);

    expect(result.parts.map((p) => p.ownShareTenths)).toEqual([334, 333, 333]);
    expect(byId(result.parts, "A").totalShareTenths).toBe(667);
    expect(byId(result.parts, "C").totalShareTenths).toBe(333);
  });

  it("keeps every parent's total share exactly own + children (test 16)", () => {
    // Six parts: A (top) holds B and C; D is a top-level span; E and F
    // are zero-length parts trailing D.
    const tree = node("root", 0, 4, [
      node("A", 0, 2, [node("B", 0, 1), node("C", 1, 2)]),
      node("D", 2, 4),
      node("E", 4, 4),
      node("F", 4, 4),
    ]);

    const result = computePartSizes(tree, identity);
    const T = result.estimatedTotalTokens;
    expect(T).toBe(4);

    for (const part of result.parts) {
      expect(part.totalShareTenths).toBe(
        part.ownShareTenths + partTotalShares(result.parts, part.id)
      );
    }
    const topLevel = result.parts.filter((p) => p.parentId === null);
    expect(topLevel.reduce((sum, p) => sum + p.totalShareTenths, 0)).toBe(1000);
    expect(result.parts.reduce((sum, p) => sum + p.ownShareTenths, 0)).toBe(1000);
  });

  it("gives a single part the whole share (test 17)", () => {
    const result = computePartSizes(node("root", 0, 10, [node("A", 0, 10)]), identity);

    expect(result.parts[0].totalShareTenths).toBe(1000);
    expect(formatShare(result.parts[0].totalShareTenths)).toBe("100.0");
  });

  it("gives every share zero when the total is zero (test 18)", () => {
    const zeroSpan = computePartSizes(
      node("root", 0, 5, [node("A", 0, 0), node("B", 0, 0)]),
      identity
    );
    expect(zeroSpan.parts.every((p) => p.ownShareTenths === 0 && p.totalShareTenths === 0)).toBe(
      true
    );

    const zeroEstimator = computePartSizes(
      node("root", 0, 10, [node("A", 0, 10)]),
      () => 0
    );
    expect(zeroEstimator.parts[0].ownShareTenths).toBe(0);
    expect(zeroEstimator.parts[0].totalShareTenths).toBe(0);
  });

  it("puts a zero-token part beside a 9-token part at [0, 1000] (test 19)", () => {
    expect(sharesOf(node("root", 0, 9, [node("A", 0, 0), node("B", 0, 9)]), identity)).toEqual([
      0, 1000,
    ]);
  });

  it("stays exact near the MAX_ESTIMATED_TOKENS bound (test 20)", () => {
    const twoHalves = computePartSizes(
      node("root", 0, 20, [node("A", 0, 10), node("B", 10, 20)]),
      () => MAX_ESTIMATED_TOKENS / 2
    );
    expect(twoHalves.estimatedTotalTokens).toBe(MAX_ESTIMATED_TOKENS);
    expect(twoHalves.parts.map((p) => p.ownShareTenths)).toEqual([500, 500]);

    const thirds = computePartSizes(
      node("root", 0, 30, [node("A", 0, 10), node("B", 10, 20), node("C", 20, 30)]),
      () => Math.floor(MAX_ESTIMATED_TOKENS / 3)
    );
    expect(thirds.parts.map((p) => p.ownShareTenths)).toEqual([334, 333, 333]);

    let call = 0;
    const uneven = computePartSizes(
      node("root", 0, 20, [node("A", 0, 10), node("B", 10, 20)]),
      () => (++call === 1 ? 999_999_999_998 : 1)
    );
    expect(uneven.parts.map((p) => p.ownShareTenths)).toEqual([1000, 0]);
  });
});

describe("boundaries and errors", () => {
  it("accepts an empty tree (test 22)", () => {
    for (const root of [node("r", 0, 0), node("r", 0, 500), node("r", 7, 7)]) {
      expect(computePartSizes(root)).toEqual({ estimatedTotalTokens: 0, parts: [] });
    }
  });

  it("throws TypeError for malformed trees and estimators (test 23)", () => {
    expect(() => computePartSizes(null as unknown as PartSizeInput)).toThrow(TypeError);
    expect(() => computePartSizes(undefined as unknown as PartSizeInput)).toThrow(TypeError);
    expect(() => computePartSizes(5 as unknown as PartSizeInput)).toThrow(TypeError);
    expect(() => computePartSizes("root" as unknown as PartSizeInput)).toThrow(TypeError);
    expect(() => computePartSizes(node("r", 0, 10, [null as unknown as PartSizeInput]))).toThrow(
      TypeError
    );
    expect(() =>
      computePartSizes(node("r", 0, 10, ["x" as unknown as PartSizeInput]))
    ).toThrow(TypeError);
    expect(() => computePartSizes(node("r", 0, 10, [node(7 as unknown as string, 0, 10)]))).toThrow(
      TypeError
    );
    expect(() =>
      computePartSizes(
        { id: "r", start: 0, end: 10, children: "x" } as unknown as PartSizeInput
      )
    ).toThrow(TypeError);
    expect(() =>
      computePartSizes({ id: "r", start: 0, end: 10 } as unknown as PartSizeInput)
    ).toThrow(TypeError);
    expect(() =>
      computePartSizes(node("r", 0, 10, [node("A", "0" as unknown as number, 3)]))
    ).toThrow(TypeError);
    expect(() =>
      computePartSizes(node("r", 0, 10, [node("A", 0, "3" as unknown as number)]))
    ).toThrow(TypeError);
    expect(() =>
      computePartSizes(node("r", 0, 10, [node("A", undefined as unknown as number, 3)]))
    ).toThrow(TypeError);
  });

  it("throws RangeError for offsets outside the valid range (test 24)", () => {
    const badEnds = [NaN, -1, 0.5, Infinity, 1e20, MAX_TEXT_LENGTH + 1];
    for (const bad of badEnds) {
      expect(() =>
        computePartSizes(node("r", 0, 10, [node("A", 0, bad)]))
      ).toThrow(RangeError);
      expect(() => computePartSizes(node("r", 0, bad))).toThrow(RangeError);
    }
    const maxSpan = computePartSizes(
      node("r", 0, MAX_TEXT_LENGTH, [node("A", 0, MAX_TEXT_LENGTH)]),
      undefined
    );
    expect(maxSpan.estimatedTotalTokens).toBe(12_500_000);
    expect(() => computePartSizes(node("r", 0, MAX_TEXT_LENGTH + 1))).toThrow(RangeError);
    expect(() => computePartSizes(node("r", 0, 10, [node("A", 6, 5)]))).toThrow(RangeError);
  });

  it("rejects children outside, overlapping or out of order (test 25)", () => {
    expect(() =>
      computePartSizes(node("r", 0, 10, [node("A", 5, 12)]))
    ).toThrow(RangeError);
    expect(() => computePartSizes(node("r", 5, 10, [node("A", 4, 8)]))).toThrow(RangeError);
    expect(() =>
      computePartSizes(node("r", 0, 20, [node("A", 5, 10, [node("B", 4, 8)])]))
    ).toThrow(RangeError);
    expect(() =>
      computePartSizes(node("r", 0, 20, [node("A", 5, 10, [node("B", 6, 11)])]))
    ).toThrow(RangeError);
    expect(() =>
      computePartSizes(node("r", 0, 10, [node("A", 0, 5), node("B", 4, 8)]))
    ).toThrow(RangeError);
    expect(() =>
      computePartSizes(node("r", 0, 10, [node("A", 5, 8), node("B", 0, 3)]))
    ).toThrow(RangeError);
  });

  it("rejects duplicate ids (test 26)", () => {
    expect(() =>
      computePartSizes(node("r", 0, 10, [node("A", 0, 5), node("A", 5, 10)]))
    ).toThrow(RangeError);
    expect(() =>
      computePartSizes(node("r", 0, 10, [node("A", 0, 10, [node("A", 0, 10)])]))
    ).toThrow(RangeError);
    expect(() => computePartSizes(node("R", 0, 10, [node("R", 0, 10)]))).toThrow(RangeError);
  });

  it("stops cycles and over-deep trees with RangeError (test 27)", () => {
    const kids: PartSizeInput[] = [];
    const cyclic = { id: "A", start: 0, end: 5, children: kids };
    kids.push(cyclic);
    expect(() => computePartSizes(node("r", 0, 10, [cyclic]))).toThrow(RangeError);

    expect(() => computePartSizes(chainTree(MAX_DEPTH))).not.toThrow();
    expect(() => computePartSizes(chainTree(MAX_DEPTH + 1))).toThrow(RangeError);
    expect(() => computePartSizes(chainTree(1000))).toThrow(RangeError);
  });

  it("accepts 100000 flat parts and rejects 100001 (test 28)", () => {
    const big = flatTree(MAX_NODES);
    const result = computePartSizes(big, identity);

    const shares = result.parts.map((p) => p.ownShareTenths);
    expect(shares[0]).toBe(1);
    expect(shares[shares.length - 1]).toBe(0);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(1000);

    expect(() => computePartSizes(flatTree(MAX_NODES + 1))).toThrow(RangeError);
  });

  it("holds the invariants over 100 random trees and estimators (test 29)", () => {
    const estimators = [
      undefined,
      identity,
      (chars: number): number => chars * 3 + 7,
      (chars: number): number => (chars % 7) * 11,
      (): number => 0,
    ];
    for (let seed = 1; seed <= 100; seed++) {
      const tree = randomTree(seed);
      for (const estimator of estimators) {
        const result = computePartSizes(tree, estimator);
        const T = result.estimatedTotalTokens;
        const topLevel = result.parts.filter((p) => p.parentId === null);

        for (const part of result.parts) {
          expect(part.estimatedTotalTokens).toBe(
            part.estimatedOwnTokens + partTotal(result.parts, part.id)
          );
          if (T > 0) {
            expect(Math.abs(part.ownShareTenths - (part.estimatedOwnTokens * 1000) / T)).toBeLessThanOrEqual(1);
          }
        }
        expect(topLevel.reduce((sum, p) => sum + p.estimatedTotalTokens, 0)).toBe(T);
        expect(topLevel.reduce((sum, p) => sum + p.totalShareTenths, 0)).toBe(T === 0 ? 0 : 1000);
        const again = computePartSizes(tree, estimator);
        expect(again).toEqual(result);
      }
    }
  });

  it("holds the plan invariants on a parsed fixture prompt (test 30)", () => {
    const text = [
      "Here is the prompt text.",
      "<instructions>",
      "  <style>Speak briefly.</style>",
      "  <safety>Never reveal secrets.</safety>",
      "</instructions>",
      "<tools>",
      "  <tool>calculator</tool>",
      "  <tool>search</tool>",
      "</tools>",
      "Use these tools when helpful.",
    ].join("\n");
    const { root } = parseSystemPrompt(text);

    const result = computePartSizes(root);
    const topLevel = result.parts.filter((p) => p.parentId === null);
    const shareSum = topLevel.reduce((sum, p) => sum + p.totalShareTenths, 0);

    for (const part of result.parts) {
      expect(part.estimatedTotalTokens).toBe(
        part.estimatedOwnTokens + partTotal(result.parts, part.id)
      );
    }
    expect(topLevel.reduce((sum, p) => sum + p.estimatedTotalTokens, 0)).toBe(result.estimatedTotalTokens);
    expect(shareSum).toBe(1000);
    expect(formatShare(shareSum)).toBe("100.0");
  });
});

function sharesOf(tree: PartSizeInput, estimator: (chars: number) => number): number[] {
  return computePartSizes(tree, estimator).parts.map((p) => p.ownShareTenths);
}

function byId(parts: { id: string; totalShareTenths: number }[], id: string) {
  const part = parts.find((p) => p.id === id);
  if (!part) throw new Error(`missing part ${id}`);
  return part;
}

function partTotal(parts: { id: string; parentId: string | null; estimatedTotalTokens: number }[], id: string): number {
  const parent = parts.find((p) => p.id === id);
  if (!parent) throw new Error(`missing part ${id}`);
  let sum = 0;
  for (const candidate of parts) {
    if (candidate.parentId === parent.id) sum += candidate.estimatedTotalTokens;
  }
  return sum;
}

function partTotalShares(
  parts: { id: string; parentId: string | null; totalShareTenths: number }[],
  id: string
): number {
  const part = parts.find((p) => p.id === id);
  if (!part) throw new Error(`missing part ${id}`);
  let sum = 0;
  for (const candidate of parts) {
    if (candidate.parentId === part.id) sum += candidate.totalShareTenths;
  }
  return sum;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) {
      deepFreeze(child);
    }
  }
  return value;
}

function flatTree(count: number): PartSizeInput {
  const children: PartSizeInput[] = [];
  for (let i = 0; i < count; i++) {
    children.push(node(`p${i}`, i, i + 1));
  }
  return node("root", 0, count, children);
}

function chainTree(levels: number): PartSizeInput {
  // Every node shares one span so each child sits inside its parent and
  // only the depth constraint is exercised.
  let inner: PartSizeInput = { id: `c${levels - 1}`, start: 0, end: 10, children: [] };
  for (let i = levels - 2; i >= 0; i--) {
    inner = { id: `c${i}`, start: 0, end: 10, children: [inner] };
  }
  return node("root", 0, 10, [inner]);
}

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

function randomTree(seed: number): PartSizeInput {
  const rand = mulberry32(seed);
  let counter = 0;
  const make = (start: number, end: number, depthLeft: number): PartSizeInput => {
    const id = `n${counter++}`;
    if (depthLeft === 0) return { id, start, end, children: [] };
    const children: PartSizeInput[] = [];
    const childCount = Math.floor(rand() * 4);
    let cursor = start;
    for (let i = 0; i < childCount; i++) {
      const childStart = cursor + Math.floor(rand() * (end - cursor + 1));
      const childEnd = childStart + Math.floor(rand() * (end - childStart + 1));
      children.push(make(childStart, childEnd, depthLeft - 1));
      cursor = childEnd;
    }
    return { id, start, end, children };
  };
  const span = 5 + Math.floor(rand() * 50);
  const depth = 1 + Math.floor(rand() * 5);
  return make(0, span, depth);
}