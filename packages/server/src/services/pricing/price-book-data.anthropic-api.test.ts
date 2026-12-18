// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { BundledPriceBookSource, defaultPriceBookDir } from "./bundled-price-book-source.js";
import { PriceBook } from "./price-book.js";

// Phase 15 step 15.5 data: the Anthropic API's own list prices
// (fixtures/price-book/anthropic-api.json), from D8's 2026-10-01 to the
// snapshot date, each version citing Anthropic's pricing page, release
// notes or announcements. cacheWriteUsdPerM is the 5-minute write and
// extendedCacheWriteUsdPerM the 1-hour write, as in github-copilot.json.
const source = new BundledPriceBookSource(defaultPriceBookDir());
const book = new PriceBook(source);
const { sources } = source.load();
const versions = source.load().versions.filter((version) => version.channel === "anthropic-api");

function tiersAt(modelId: string, at: string) {
  const lookup = book.priceFor("anthropic-api", modelId, at);
  if (!lookup.known) throw new Error(lookup.reason);
  return lookup.version.tiers;
}

describe("anthropic-api price book data", () => {
  it("loads through BundledPriceBookSource as its own channel", () => {
    expect(book.list({}).channels).toContain("anthropic-api");
    expect(versions.length).toBeGreaterThan(0);
  });

  it("cites only anthropic-api- sources, each a dated https page", () => {
    const byId = new Map(sources.map((cited) => [cited.id, cited]));
    for (const version of versions) {
      expect(version.sourceIds.length, version.id).toBeGreaterThan(0);
      for (const id of version.sourceIds) {
        expect(id, version.id).toMatch(/^anthropic-api-/);
        expect(byId.get(id)?.url, `${version.id} -> ${id}`).toMatch(/^https:\/\/(platform\.claude\.com|www\.anthropic\.com)\//);
        // One source records a past state: the 2026-11-05 fast-mode table row for Opus 4.8, which the page no longer shows.
        const expected = id === "anthropic-api-pricing-fast-mode-2026-11-05" ? "2026-11-05" : "2026-12-18";
        expect(byId.get(id)?.checkedAt, `${version.id} -> ${id}`).toBe(expected);
        expect(byId.get(id)?.quote, `${version.id} -> ${id}`).toBeTruthy();
      }
    }
  });

  it("names every version <channel>:<modelId>:<effectiveFrom> and starts no earlier than 2026-10-01", () => {
    for (const version of versions) {
      expect(version.id).toBe(`anthropic-api:${version.modelId}:${version.effectiveFrom}`);
      expect(version.effectiveFrom >= "2026-10-01", version.id).toBe(true);
      expect(version.kind, version.id).toBe("list");
    }
  });

  it("has no gaps on the channel", () => {
    expect(book.list({ channel: "anthropic-api" }).gaps).toEqual([]);
  });

  it("prices cache writes at Anthropic's multipliers: 5-minute 1.25x and 1-hour 2x the input price", () => {
    for (const version of versions) {
      for (const tier of version.tiers) {
        expect(tier.cacheWriteUsdPerM, version.id).toBeCloseTo(tier.inputUsdPerM * 1.25, 10);
        expect(tier.extendedCacheWriteUsdPerM, version.id).toBeCloseTo(tier.inputUsdPerM * 2, 10);
      }
    }
  });

  it("prices Claude Sonnet 5.5 cache reads at $0.20 until the 2026-10-07 cut, then $0.10", () => {
    expect(tiersAt("claude-sonnet-5.5", "2026-10-01T00:00:00Z")).toEqual([
      { inputUsdPerM: 2, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: 2.5, extendedCacheWriteUsdPerM: 4, outputUsdPerM: 10 },
    ]);
    expect(tiersAt("claude-sonnet-5.5", "2026-10-06T23:59:59Z")[0]?.cachedInputUsdPerM).toBe(0.2);
    expect(tiersAt("claude-sonnet-5.5", "2026-10-07T00:00:00Z")[0]?.cachedInputUsdPerM).toBe(0.1);
    expect(tiersAt("claude-sonnet-5.5", "2026-11-05T10:00:00Z")).toEqual([
      { inputUsdPerM: 2, cachedInputUsdPerM: 0.1, cacheWriteUsdPerM: 2.5, extendedCacheWriteUsdPerM: 4, outputUsdPerM: 10 },
    ]);
  });

  it("prices Claude Opus 5.5 from 2026-10-01 and leaves earlier turns unknown", () => {
    expect(tiersAt("claude-opus-5.5", "2026-10-01T09:00:00Z")).toEqual([
      { inputUsdPerM: 4, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: 5, extendedCacheWriteUsdPerM: 8, outputUsdPerM: 20 },
    ]);
    expect(book.priceFor("anthropic-api", "claude-opus-5.5", "2026-09-30T12:00:00Z").known).toBe(false);
  });

  it("prices Claude Haiku 5.5 by prompt length from its 2026-10-07 launch", () => {
    expect(tiersAt("claude-haiku-5.5", "2026-10-07T12:00:00Z")).toEqual([
      { maxInputTokens: 100000, inputUsdPerM: 0.1, cachedInputUsdPerM: 0.01, cacheWriteUsdPerM: 0.125, extendedCacheWriteUsdPerM: 0.2, outputUsdPerM: 0.5 },
      { inputUsdPerM: 0.5, cachedInputUsdPerM: 0.05, cacheWriteUsdPerM: 0.625, extendedCacheWriteUsdPerM: 1, outputUsdPerM: 2.5 },
    ]);
    expect(book.priceFor("anthropic-api", "claude-haiku-5.5", "2026-10-06T12:00:00Z")).toEqual({
      known: false,
      reason: "no price for claude-haiku-5.5 on anthropic-api before 2026-10-07",
    });
  });

  it("prices Claude Fable 5.1's discounted cache reads and fast mode on Claude Opus 5.5", () => {
    expect(tiersAt("claude-fable-5.1", "2026-10-15T00:00:00Z")[0]).toMatchObject({ inputUsdPerM: 10, cachedInputUsdPerM: 0.25, outputUsdPerM: 50 });
    expect(tiersAt("claude-opus-5.5-fast", "2026-10-15T00:00:00Z")[0]).toMatchObject({ inputUsdPerM: 8, outputUsdPerM: 40 });
  });

  it("ends Claude Sonnet 4.5 on 2026-11-30 and Claude Opus 4.5 on 2027-01-22, the retirement dates, each citing the deprecations page", () => {
    const cases = [
      { modelId: "claude-sonnet-4.5", effectiveTo: "2026-11-30", sourceId: "anthropic-api-deprecations-claude-sonnet-4-5", date: "November 30, 2026" },
      { modelId: "claude-opus-4.5", effectiveTo: "2027-01-22", sourceId: "anthropic-api-deprecations-claude-opus-4-5", date: "January 22, 2027" },
    ];
    for (const { modelId, effectiveTo, sourceId, date } of cases) {
      const ended = versions.find((version) => version.modelId === modelId);
      expect(ended?.effectiveTo, modelId).toBe(effectiveTo);
      expect(ended?.sourceIds, modelId).toContain(sourceId);
      const cited = sources.find((candidate) => candidate.id === sourceId);
      expect(cited, sourceId).toMatchObject({ checkedAt: "2026-12-18", url: "https://platform.claude.com/docs/en/about-claude/model-deprecations" });
      expect(cited?.quote, sourceId).toContain(date);
      expect(book.priceFor("anthropic-api", modelId, `${effectiveTo}T00:00:00Z`).known, modelId).toBe(false);
    }
  });

  it("leaves Claude Fable 5, which is Active on the Claude API, without an end date", () => {
    const fable = versions.filter((version) => version.modelId === "claude-fable-5");
    expect(fable.some((version) => version.effectiveTo === undefined)).toBe(true);
  });

  it("prices Claude Fable 5.2 and Claude Mythos 5.2 from their 2026-11-09 launch at $8/$40 with 0.025x cache reads", () => {
    for (const modelId of ["claude-fable-5.2", "claude-mythos-5.2"]) {
      expect(tiersAt(modelId, "2026-11-09T00:00:00Z"), modelId).toEqual([
        { inputUsdPerM: 8, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: 10, extendedCacheWriteUsdPerM: 16, outputUsdPerM: 40 },
      ]);
      expect(book.priceFor("anthropic-api", modelId, "2026-11-08T23:59:59Z").known, modelId).toBe(false);
      const version = versions.find((candidate) => candidate.modelId === modelId);
      expect(version?.effectiveTo, modelId).toBeUndefined();
      const cited = version?.sourceIds.map((id) => sources.find((candidate) => candidate.id === id));
      expect(cited?.some((candidate) => candidate?.quote?.includes("Both cost $8 USD per MTok of input and $40 USD per MTok of output.")), modelId).toBe(true);
    }
  });

  it("prices fast mode as the pricing page lists it: Fable 5.2 and Mythos 5.2 $16/$80, Opus 5.5 $8/$40, Opus 5 $10/$50", () => {
    expect(tiersAt("claude-fable-5.2-fast", "2026-12-18T00:00:00Z")).toEqual([
      { inputUsdPerM: 16, cachedInputUsdPerM: 0.4, cacheWriteUsdPerM: 20, extendedCacheWriteUsdPerM: 32, outputUsdPerM: 80 },
    ]);
    expect(tiersAt("claude-mythos-5.2-fast", "2026-12-18T00:00:00Z")[0]).toMatchObject({ inputUsdPerM: 16, outputUsdPerM: 80 });
    expect(tiersAt("claude-opus-5-fast", "2026-12-18T00:00:00Z")[0]).toMatchObject({ inputUsdPerM: 10, outputUsdPerM: 50 });
    expect(tiersAt("claude-opus-5.5-fast", "2026-12-18T00:00:00Z")[0]).toMatchObject({ inputUsdPerM: 8, outputUsdPerM: 40 });
  });

  it("dates Claude Fable 5.2 fast mode from the 2026-11-09 release note", () => {
    expect(tiersAt("claude-fable-5.2-fast", "2026-11-09T00:00:00Z")[0]).toMatchObject({ inputUsdPerM: 16, outputUsdPerM: 80 });
    expect(book.priceFor("anthropic-api", "claude-fable-5.2-fast", "2026-11-08T23:59:59Z").known).toBe(false);
  });

  it("ends Claude Opus 4.8 fast mode on 2026-11-30, the removal date in the release notes", () => {
    const ended = versions.find((version) => version.modelId === "claude-opus-4.8-fast");
    expect(ended?.effectiveTo).toBe("2026-11-30");
    expect(ended?.sourceIds).toContain("anthropic-api-notes-2026-11-30-opus-4-8-fast-removed");
    const cited = sources.find((candidate) => candidate.id === "anthropic-api-notes-2026-11-30-opus-4-8-fast-removed");
    expect(cited).toMatchObject({ checkedAt: "2026-12-18", url: "https://platform.claude.com/docs/en/release-notes/overview" });
    expect(cited?.quote).toContain("We’ve removed fast mode for Claude Opus 4.8. Requests to claude-opus-4-8 with speed: \"fast\" now return an error.");
    expect(book.priceFor("anthropic-api", "claude-opus-4.8-fast", "2026-11-29T23:59:59Z").known).toBe(true);
    expect(book.priceFor("anthropic-api", "claude-opus-4.8-fast", "2026-11-30T00:00:00Z").known).toBe(false);
  });

  it("prices every cache read at the model's multiplier from the pricing page's cache-hit table", () => {
    const multiplier = (version: { modelId: string; effectiveFrom: string }): number => {
      const base = version.modelId.replace(/-fast$/, "");
      if (["claude-fable-5.2", "claude-mythos-5.2", "claude-fable-5.1", "claude-mythos-5.1"].includes(base)) return 0.025;
      if (base === "claude-opus-5.5") return 0.05;
      if (base === "claude-sonnet-5.5") return version.effectiveFrom >= "2026-10-07" ? 0.05 : 0.1;
      return 0.1;
    };
    for (const version of versions) {
      for (const tier of version.tiers) {
        expect(tier.cachedInputUsdPerM, version.id).toBeCloseTo(tier.inputUsdPerM * multiplier(version), 10);
      }
    }
  });
});
