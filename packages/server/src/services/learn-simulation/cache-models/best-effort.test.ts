// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { BestEffortCacheModel } from "./best-effort.js";
import { buildPrompt } from "../prompt-builder.js";

const kind = { kind: "best-effort" as const, note: "n" };
const prompt = (tools: number, system: number, messages: number) =>
  buildPrompt({ tools, system, messages });

describe("BestEffortCacheModel", () => {
  it("S17: matches the prefix exactly, with no minimum and no write charge", () => {
    const m = new BestEffortCacheModel(kind, { assumedTtlMinutes: 10 });
    const first = m.request({ prompt: prompt(100, 50, 20), atMinute: 0 });
    expect(first).toMatchObject({
      cacheRead: 0,
      cacheWrite: 0,
      uncachedInput: 170,
      outcome: "miss",
    });
    const second = m.request({ prompt: prompt(100, 50, 70), atMinute: 1 });
    expect(second).toMatchObject({
      cacheRead: 170,
      cacheWrite: 0,
      uncachedInput: 50,
      outcome: "hit",
    });
  });

  it("S17: lifetime is the injected assumed TTL", () => {
    const m = new BestEffortCacheModel(kind, { assumedTtlMinutes: 10 });
    m.request({ prompt: prompt(100, 50, 20), atMinute: 0 });
    expect(
      m.request({ prompt: prompt(100, 50, 30), atMinute: 9 }).outcome,
    ).toBe("hit");
    expect(
      m.request({ prompt: prompt(100, 50, 40), atMinute: 20 }).outcome,
    ).toBe("miss");
  });

  it("S17: invalidatedFrom keeps only the prefix before that layer", () => {
    const m = new BestEffortCacheModel(kind, { assumedTtlMinutes: 10 });
    m.request({ prompt: prompt(100, 50, 20), atMinute: 0 });
    const r = m.request({
      prompt: prompt(100, 50, 30),
      atMinute: 1,
      invalidatedFrom: "system",
    });
    expect(r).toMatchObject({ cacheRead: 100, outcome: "partial" });
  });

  // Google, "How Gemini 4 caches follow-up turns" and "Limitations"
  // (https://aistudio.google.com/docs/caching, checked 2026-12-18).
  describe("documented minimum and trailing window (Gemini 4)", () => {
    const gemini = {
      ...kind,
      minCacheableTokens: 4096,
      trailingRecomputeTokens: 2050,
    };
    const model = () =>
      new BestEffortCacheModel(gemini, { assumedTtlMinutes: 5 });
    // 1,000 tools + 1,000 system + the conversation.
    const conversation = (messages: number) => prompt(1000, 1000, messages);

    it("S17: a prompt below the 4,096-token minimum is not cached and reads nothing", () => {
      const m = model();
      const first = m.request({ prompt: conversation(2000), atMinute: 0 });
      expect(first).toMatchObject({
        cacheRead: 0,
        uncachedInput: 4000,
        outcome: "miss",
        belowMinimum: 4096,
      });
      const second = m.request({ prompt: conversation(2090), atMinute: 1 });
      expect(second).toMatchObject({
        cacheRead: 0,
        uncachedInput: 4090,
        outcome: "miss",
        belowMinimum: 4096,
      });
    });

    it("S17: a prompt of exactly 4,096 tokens is cached for the next request", () => {
      const m = model();
      const first = m.request({ prompt: conversation(2096), atMinute: 0 });
      expect(first.belowMinimum).toBeUndefined();
      const r = m.request({ prompt: conversation(4146), atMinute: 1 });
      expect(r).toMatchObject({ cacheRead: 4096, outcome: "hit" });
    });

    it("S17: a request after an uncacheable one reads nothing and is not an expiry", () => {
      const m = model();
      m.request({ prompt: conversation(2000), atMinute: 0 });
      const r = m.request({ prompt: conversation(5000), atMinute: 1 });
      expect(r).toMatchObject({ cacheRead: 0, outcome: "miss" });
      expect(r.expired).toBeUndefined();
      expect(r.belowMinimum).toBeUndefined();
    });

    // Table row "Short chat follow-up": turn 1 total prefix 10,000; 400
    // added; turn 2 cached 7,950; billed at standard rate 2,450 ("last 2,050
    // of turn 1 plus 400 new").
    it("S17: Google's short chat follow-up row: 10,000 + 400 reads 7,950, 2,450 uncached", () => {
      const m = model();
      m.request({ prompt: conversation(8000), atMinute: 0 });
      const r = m.request({ prompt: conversation(8400), atMinute: 1 });
      expect(r).toMatchObject({
        cacheRead: 7950,
        cacheWrite: 0,
        uncachedInput: 2450,
        outcome: "hit",
      });
    });

    // Table row "Agent tool-use turn": turn 1 total prefix 10,000; 3,200
    // added; turn 2 cached 10,000; billed at standard rate 3,200 ("all
    // 10,000 of turn 1 cached").
    it("S17: Google's agent tool-use row: 10,000 + 3,200 reads 10,000, 3,200 uncached", () => {
      const m = model();
      m.request({ prompt: conversation(8000), atMinute: 0 });
      const r = m.request({ prompt: conversation(11200), atMinute: 1 });
      expect(r).toMatchObject({
        cacheRead: 10000,
        cacheWrite: 0,
        uncachedInput: 3200,
        outcome: "hit",
      });
    });

    // "Gemini caches the full previous request only when the new turn adds
    // at least 2,050 tokens."
    it("S17: adding exactly 2,050 tokens reads the full previous request; 2,049 snaps back", () => {
      const full = model();
      full.request({ prompt: conversation(8000), atMinute: 0 });
      expect(
        full.request({ prompt: conversation(10050), atMinute: 1 }),
      ).toMatchObject({ cacheRead: 10000, uncachedInput: 2050 });

      const short = model();
      short.request({ prompt: conversation(8000), atMinute: 0 });
      expect(
        short.request({ prompt: conversation(10049), atMinute: 1 }),
      ).toMatchObject({ cacheRead: 7950, uncachedInput: 4099 });
    });

    it("S17: every short follow-up snaps back from the request before it", () => {
      const m = model();
      m.request({ prompt: conversation(8000), atMinute: 0 });
      m.request({ prompt: conversation(8400), atMinute: 1 });
      const r = m.request({ prompt: conversation(8800), atMinute: 2 });
      // Turn 2 was 10,400 tokens: 10,400 - 2,050 = 8,350 read.
      expect(r).toMatchObject({ cacheRead: 8350, uncachedInput: 2450 });
    });

    // "Every request recomputes at least a trailing 2,050-token window at
    // standard input rates."
    it("S17: a shorter prompt (rewind) still recomputes its last 2,050 tokens", () => {
      const m = model();
      m.request({ prompt: conversation(18000), atMinute: 0 });
      const r = m.request({
        prompt: conversation(10000),
        atMinute: 1,
        sharedPrefixTokens: 11000,
      });
      expect(r).toMatchObject({
        cacheRead: 9950,
        uncachedInput: 2050,
        outcome: "partial",
      });
    });

    it("S17: an invalidated layer limits the read after the window", () => {
      const m = model();
      m.request({ prompt: conversation(8000), atMinute: 0 });
      const system = m.request({
        prompt: conversation(8400),
        atMinute: 1,
        invalidatedFrom: "system",
      });
      expect(system).toMatchObject({
        cacheRead: 1000,
        uncachedInput: 9400,
        outcome: "partial",
      });
    });

    it("S17: an invalidation keeps less than the window would", () => {
      const m = model();
      m.request({ prompt: conversation(8000), atMinute: 0 });
      // Messages invalidated (compaction): tools and system, 2,000 tokens.
      const r = m.request({
        prompt: conversation(8400),
        atMinute: 1,
        invalidatedFrom: "messages",
      });
      expect(r).toMatchObject({ cacheRead: 2000, outcome: "partial" });
    });

    it("S17: an expired cache reads nothing, whatever the window", () => {
      const m = model();
      m.request({ prompt: conversation(8000), atMinute: 0 });
      const r = m.request({ prompt: conversation(11200), atMinute: 6 });
      expect(r).toMatchObject({
        cacheRead: 0,
        uncachedInput: 13200,
        outcome: "miss",
        expired: true,
      });
    });

    it("S2: read + write + uncached equals the prompt, for random histories", () => {
      const step = fc.record({
        tools: fc.integer({ min: 0, max: 5000 }),
        system: fc.integer({ min: 0, max: 5000 }),
        messages: fc.integer({ min: 0, max: 50_000 }),
        gap: fc.double({ min: 0, max: 10, noNaN: true }),
        invalidatedFrom: fc.option(
          fc.constantFrom("tools", "system", "messages"),
          { nil: undefined },
        ),
        shared: fc.option(fc.integer({ min: 0, max: 60_000 }), {
          nil: undefined,
        }),
        minCacheableTokens: fc.option(fc.integer({ min: 0, max: 8192 }), {
          nil: undefined,
        }),
        trailingRecomputeTokens: fc.option(
          fc.integer({ min: 0, max: 8192 }),
          { nil: undefined },
        ),
      });
      fc.assert(
        fc.property(
          fc.array(step, { minLength: 1, maxLength: 12 }),
          (steps) => {
            const first = steps[0]!;
            const m = new BestEffortCacheModel(
              {
                ...kind,
                minCacheableTokens: first.minCacheableTokens,
                trailingRecomputeTokens: first.trailingRecomputeTokens,
              },
              { assumedTtlMinutes: 5 },
            );
            let now = 0;
            for (const s of steps) {
              now += s.gap;
              const p = prompt(s.tools, s.system, s.messages);
              const r = m.request({
                prompt: p,
                atMinute: now,
                invalidatedFrom: s.invalidatedFrom,
                sharedPrefixTokens: s.shared,
              });
              expect(r.cacheRead).toBeGreaterThanOrEqual(0);
              expect(r.uncachedInput).toBeGreaterThanOrEqual(0);
              expect(
                r.cacheRead +
                  r.cacheWrite +
                  r.extendedCacheWrite +
                  r.uncachedInput,
              ).toBe(p.totalTokens);
              const window = first.trailingRecomputeTokens ?? 0;
              if (r.cacheRead > 0) {
                expect(r.uncachedInput).toBeGreaterThanOrEqual(
                  Math.min(window, p.totalTokens),
                );
              }
              if (p.totalTokens < (first.minCacheableTokens ?? 0)) {
                expect(r.cacheRead).toBe(0);
              }
            }
          },
        ),
      );
    });
  });

  // xAI documents neither: absent fields keep today's behavior.
  it("S17: without the fields there is no minimum and no window", () => {
    const m = new BestEffortCacheModel(kind, { assumedTtlMinutes: 5 });
    m.request({ prompt: prompt(1000, 1000, 8000), atMinute: 0 });
    expect(
      m.request({ prompt: prompt(1000, 1000, 8400), atMinute: 1 }),
    ).toMatchObject({ cacheRead: 10000, uncachedInput: 400, outcome: "hit" });
    const small = new BestEffortCacheModel(kind, { assumedTtlMinutes: 5 });
    small.request({ prompt: prompt(10, 10, 10), atMinute: 0 });
    const r = small.request({ prompt: prompt(10, 10, 20), atMinute: 1 });
    expect(r).toMatchObject({ cacheRead: 30, outcome: "hit" });
    expect(r.belowMinimum).toBeUndefined();
  });
});
