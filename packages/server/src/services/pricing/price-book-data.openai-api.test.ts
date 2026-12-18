// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { BundledPriceBookSource, defaultPriceBookDir } from "./bundled-price-book-source.js";
import { PriceBook } from "./price-book.js";

// Phase 15 step 15.5 data: the OpenAI API's own standard-tier list prices
// (fixtures/price-book/openai-api.json), from D8's 2026-10-01 to the
// snapshot date, each version citing OpenAI's pricing page, model pages,
// prompt-caching guide or dated changelog. cacheWriteUsdPerM is the
// default 30-minute write and extendedCacheWriteUsdPerM the 12-hour write
// (offered from 2026-10-20); the long-context tier covers prompts over
// 272K input tokens. Batch, Flex, Fast and Ultrafast are not modelled.
const source = new BundledPriceBookSource(defaultPriceBookDir());
const book = new PriceBook(source);
const { sources } = source.load();
const versions = source.load().versions.filter((version) => version.channel === "openai-api");

function lookupAt(modelId: string, at: string) {
  const lookup = book.priceFor("openai-api", modelId, at);
  if (!lookup.known) throw new Error(lookup.reason);
  return lookup.version;
}

// Quotes of pricing rows, promo sentences and notice sentences that the
// pages no longer show; they record the page as checked on 2026-11-06.
const pastStateSourceIds = new Set([
  "openai-api-pricing-gpt-5",
  "openai-api-pricing-gpt-5-mini",
  "openai-api-pricing-gpt-5-nano",
  "openai-api-pricing-o3",
  "openai-api-pricing-gpt-5-6-sol-promo-row",
  "openai-api-pricing-gpt-5-6-sol-promo",
  "openai-api-deprecations-2026-10-01",
  "openai-api-deprecations-2026-06-11",
  "openai-api-deprecations-2026-10-14",
]);

describe("openai-api price book data", () => {
  it("loads through BundledPriceBookSource as its own channel", () => {
    expect(book.list({}).channels).toContain("openai-api");
    expect(versions.length).toBeGreaterThan(0);
  });

  it("cites only openai-api- sources, each an OpenAI page with a quote checked on 2026-12-18 (2026-11-06 where the page no longer shows it)", () => {
    const byId = new Map(sources.map((cited) => [cited.id, cited]));
    for (const version of versions) {
      expect(version.sourceIds.length, version.id).toBeGreaterThan(0);
      for (const id of version.sourceIds) {
        expect(id, version.id).toMatch(/^openai-api-/);
        expect(byId.get(id)?.url, `${version.id} -> ${id}`).toMatch(/^https:\/\/((developers|platform)\.)?openai\.com\//);
        expect(byId.get(id)?.checkedAt, `${version.id} -> ${id}`).toBe(pastStateSourceIds.has(id) ? "2026-11-06" : "2026-12-18");
        expect(byId.get(id)?.quote, `${version.id} -> ${id}`).toBeTruthy();
      }
    }
  });

  it("names every version <channel>:<modelId>:<effectiveFrom> and starts no earlier than 2026-10-01", () => {
    for (const version of versions) {
      expect(version.id).toBe(`openai-api:${version.modelId}:${version.effectiveFrom}`);
      expect(version.effectiveFrom >= "2026-10-01", version.id).toBe(true);
      expect(["list", "promo"], version.id).toContain(version.kind);
      expect(version.note, version.id).toBeTruthy();
    }
  });

  it("has no gaps on the channel", () => {
    expect(book.list({ channel: "openai-api" }).gaps).toEqual([]);
  });

  it("prices cache writes at OpenAI's multipliers: 30-minute 1.25x and 12-hour 2.5x the input price, where charged", () => {
    for (const version of versions) {
      for (const tier of version.tiers) {
        if (tier.cacheWriteUsdPerM === null) {
          expect(tier.extendedCacheWriteUsdPerM, version.id).toBeUndefined();
          continue;
        }
        expect(tier.cacheWriteUsdPerM, version.id).toBeCloseTo(tier.inputUsdPerM * 1.25, 10);
        if (version.effectiveFrom < "2026-10-20") {
          expect(tier.extendedCacheWriteUsdPerM, version.id).toBeUndefined();
        } else {
          expect(tier.extendedCacheWriteUsdPerM, version.id).toBeCloseTo(tier.inputUsdPerM * 2.5, 10);
        }
      }
    }
  });

  it("prices GPT-6.1 Sol from 2026-10-01 with a long-context tier above 272K input tokens, adding the 12-hour write on 2026-10-20", () => {
    expect(lookupAt("gpt-6.1-sol", "2026-10-01T00:00:00Z").tiers).toEqual([
      { maxInputTokens: 272000, inputUsdPerM: 2, cachedInputUsdPerM: 0.1, cacheWriteUsdPerM: 2.5, outputUsdPerM: 10 },
      { inputUsdPerM: 4, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: 5, outputUsdPerM: 15 },
    ]);
    expect(lookupAt("gpt-6.1-sol", "2026-10-19T23:59:59Z").tiers[0]?.extendedCacheWriteUsdPerM).toBeUndefined();
    expect(lookupAt("gpt-6.1-sol", "2026-11-06T10:00:00Z").tiers).toEqual([
      { maxInputTokens: 272000, inputUsdPerM: 2, cachedInputUsdPerM: 0.1, cacheWriteUsdPerM: 2.5, extendedCacheWriteUsdPerM: 5, outputUsdPerM: 10 },
      { inputUsdPerM: 4, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: 5, extendedCacheWriteUsdPerM: 10, outputUsdPerM: 15 },
    ]);
  });

  it("prices GPT-6 Sol from 2026-10-01 and leaves earlier turns unknown", () => {
    expect(lookupAt("gpt-6-sol", "2026-10-01T09:00:00Z").tiers[0]).toEqual({
      maxInputTokens: 272000,
      inputUsdPerM: 2,
      cachedInputUsdPerM: 0.2,
      cacheWriteUsdPerM: 2.5,
      outputUsdPerM: 10,
    });
    expect(book.priceFor("openai-api", "gpt-6-sol", "2026-09-30T12:00:00Z")).toEqual({
      known: false,
      reason: "no price for gpt-6-sol on openai-api before 2026-10-01",
    });
  });

  it("prices GPT-5.6 Sol as a promotion ending 2026-11-30, then at the list price the pricing page shows", () => {
    const version = lookupAt("gpt-5.6-sol", "2026-11-06T00:00:00Z");
    expect(version.kind).toBe("promo");
    expect(version.promoEndsAt).toBe("2026-11-30");
    expect(version.tiers[0]).toMatchObject({ inputUsdPerM: 4, cachedInputUsdPerM: 0.4, cacheWriteUsdPerM: 5, outputUsdPerM: 20 });
    expect(lookupAt("gpt-5.6-sol", "2026-11-30T23:59:59Z").id).toBe(version.id);
    const list = lookupAt("gpt-5.6-sol", "2026-12-01T00:00:00Z");
    expect(list).toMatchObject({ id: "openai-api:gpt-5.6-sol:2026-12-01", kind: "list" });
    expect(list.effectiveTo).toBeUndefined();
    expect(list.tiers).toEqual([
      { maxInputTokens: 272000, inputUsdPerM: 5, cachedInputUsdPerM: 0.5, cacheWriteUsdPerM: 6.25, extendedCacheWriteUsdPerM: 12.5, outputUsdPerM: 30 },
      { inputUsdPerM: 10, cachedInputUsdPerM: 1, cacheWriteUsdPerM: 12.5, extendedCacheWriteUsdPerM: 25, outputUsdPerM: 45 },
    ]);
  });

  it("charges no cache write on models before GPT-5.6", () => {
    expect(lookupAt("gpt-5.4", "2026-11-06T12:00:00Z").tiers).toEqual([
      { maxInputTokens: 272000, inputUsdPerM: 2.5, cachedInputUsdPerM: 0.25, cacheWriteUsdPerM: null, outputUsdPerM: 15 },
      { inputUsdPerM: 5, cachedInputUsdPerM: 0.5, cacheWriteUsdPerM: null, outputUsdPerM: 22.5 },
    ]);
    expect(lookupAt("gpt-5.3-codex", "2026-11-06T12:00:00Z").tiers).toEqual([
      { inputUsdPerM: 1.75, cachedInputUsdPerM: 0.175, cacheWriteUsdPerM: null, outputUsdPerM: 14 },
    ]);
  });

  it("prices GPT-6 Astra and GPT-6.1 Terra only from 2026-11-06, the first date an OpenAI source gives their price", () => {
    expect(lookupAt("gpt-6-astra", "2026-11-06T00:00:00Z").tiers[0]).toMatchObject({ inputUsdPerM: 10, cachedInputUsdPerM: 1, outputUsdPerM: 50 });
    expect(lookupAt("gpt-6.1-terra", "2026-11-06T00:00:00Z").tiers[0]).toMatchObject({ inputUsdPerM: 1, cachedInputUsdPerM: 0.05, outputUsdPerM: 5 });
    expect(book.priceFor("openai-api", "gpt-6.1-terra", "2026-11-05T23:59:59Z").known).toBe(false);
  });

  // Owner, 2026-11-06: the 2026-07-30 changelog's percentage cuts plus
  // today's page, with no change recorded since, prove these from 2026-10-01.
  it("prices GPT-5.6 Terra and Luna from 2026-10-01 on the July 30 cut, adding the 12-hour write on 2026-10-20", () => {
    for (const [modelId, input, output] of [["gpt-5.6-terra", 2, 12], ["gpt-5.6-luna", 0.2, 1.2]] as const) {
      const october = lookupAt(modelId, "2026-10-01T00:00:00Z");
      expect(october.id).toBe(`openai-api:${modelId}:2026-10-01`);
      expect(october.effectiveTo).toBe("2026-10-20");
      expect(october.sourceIds).toContain("openai-api-changelog-2026-07-30-gpt-5-6-cut");
      expect(october.tiers[0]).toMatchObject({ inputUsdPerM: input, outputUsdPerM: output });
      expect(october.tiers.every((tier) => tier.extendedCacheWriteUsdPerM === undefined)).toBe(true);
      expect(lookupAt(modelId, "2026-10-20T00:00:00Z").id).toBe(`openai-api:${modelId}:2026-10-20`);
      expect(lookupAt(modelId, "2026-11-06T00:00:00Z").tiers[0]).toMatchObject({ extendedCacheWriteUsdPerM: input * 2.5 });
      expect(book.priceFor("openai-api", modelId, "2026-09-30T23:59:59Z").known).toBe(false);
    }
  });

  it("prices GPT-6.3 Astra, GPT-6.2 Astra and GPT-6.2 Sol from their release dates, which the launch posts' prices cover", () => {
    const expected = {
      "gpt-6.3-astra": ["2026-12-11", [8, 0.4, 10, 20, 40, 16, 0.8, 20, 40, 60]],
      "gpt-6.2-astra": ["2026-11-17", [8, 0.4, 10, 20, 40, 16, 0.8, 20, 40, 60]],
      "gpt-6.2-sol": ["2026-11-17", [2, 0.1, 2.5, 5, 10, 4, 0.2, 5, 10, 15]],
    } as const;
    for (const [modelId, [released, [input, cached, write, extended, output, longInput, longCached, longWrite, longExtended, longOutput]]] of Object.entries(expected)) {
      const tiers = [
        { maxInputTokens: 272000, inputUsdPerM: input, cachedInputUsdPerM: cached, cacheWriteUsdPerM: write, extendedCacheWriteUsdPerM: extended, outputUsdPerM: output },
        { inputUsdPerM: longInput, cachedInputUsdPerM: longCached, cacheWriteUsdPerM: longWrite, extendedCacheWriteUsdPerM: longExtended, outputUsdPerM: longOutput },
      ];
      expect(lookupAt(modelId, `${released}T00:00:00Z`).id, modelId).toBe(`openai-api:${modelId}:${released}`);
      expect(lookupAt(modelId, `${released}T00:00:00Z`).tiers, modelId).toEqual(tiers);
      expect(lookupAt(modelId, "2026-12-17T12:00:00Z").tiers, modelId).toEqual(tiers);
      expect(lookupAt(modelId, "2026-12-18T00:00:00Z").tiers, modelId).toEqual(tiers);
      const before = new Date(Date.parse(`${released}T00:00:00Z`) - 1).toISOString();
      expect(book.priceFor("openai-api", modelId, before).known, modelId).toBe(false);
      const sourceUrls = lookupAt(modelId, `${released}T00:00:00Z`).sourceIds.map((id) => sources.find((cited) => cited.id === id)?.url);
      expect(sourceUrls, modelId).toContain(`https://openai.com/index/${modelId === "gpt-6.3-astra" ? "introducing-gpt-6-3-astra" : "introducing-gpt-6-2-astra-sol"}/`);
    }
  });

  it("lists the -pro models with cached input priced at the full input price, as the pricing page shows no cached price", () => {
    const expected = {
      "gpt-5.5-pro": [30, 180, 60, 270],
      "gpt-5.4-pro": [30, 180, 60, 270],
      "gpt-5.2-pro": [21, 168],
    } as const;
    for (const [modelId, [input, output, longInput, longOutput]] of Object.entries(expected as Record<string, readonly number[]>)) {
      const version = lookupAt(modelId, "2026-12-18T00:00:00Z");
      expect(version.tiers[0], modelId).toMatchObject({ inputUsdPerM: input, cachedInputUsdPerM: input, cacheWriteUsdPerM: null, outputUsdPerM: output });
      if (longInput !== undefined) {
        expect(version.tiers[1], modelId).toMatchObject({ inputUsdPerM: longInput, cachedInputUsdPerM: longInput, cacheWriteUsdPerM: null, outputUsdPerM: longOutput });
      } else {
        expect(version.tiers, modelId).toHaveLength(1);
      }
      expect(version.note, modelId).toMatch(/no cached-input price is published/);
      expect(version.note, modelId).toMatch(/full input price is assumed/);
      expect(book.priceFor("openai-api", modelId, "2026-12-17T23:59:59Z").known, modelId).toBe(false);
    }
  });

  it("ends each deprecated model on the shutdown date in the deprecations page's table row, which the version cites", () => {
    const shutdowns: Record<string, string[]> = {
      "2026-12-11": ["gpt-5", "gpt-5-mini", "gpt-5-nano", "o3"],
      "2027-01-14": ["gpt-4o", "gpt-4o-mini", "gpt-4.1", "gpt-4.1-mini"],
      "2027-04-01": ["gpt-5.1", "gpt-5.3-codex", "gpt-5.4-nano"],
    };
    const text = { "2026-12-11": "Dec 11, 2026", "2027-01-14": "Jan 14, 2027", "2027-04-01": "Apr 1, 2027" } as const;
    for (const [effectiveTo, modelIds] of Object.entries(shutdowns)) {
      for (const modelId of modelIds) {
        const ended = versions.find((version) => version.modelId === modelId);
        expect(ended?.effectiveTo, modelId).toBe(effectiveTo);
        const rows = ended?.sourceIds
          .map((id) => sources.find((candidate) => candidate.id === id))
          .filter((cited) => cited?.url === "https://developers.openai.com/api/docs/deprecations" && cited.checkedAt === "2026-12-18");
        expect(rows?.length, modelId).toBe(1);
        expect(rows?.[0]?.quote, modelId).toContain(`**${text[effectiveTo as keyof typeof text]}**`);
        expect(rows?.[0]?.quote, modelId).toContain(`\`${modelId}\``);
        expect(book.priceFor("openai-api", modelId, `${effectiveTo}T00:00:00Z`).known, modelId).toBe(false);
        const before = new Date(Date.parse(`${effectiveTo}T00:00:00Z`) - 1000).toISOString();
        expect(book.priceFor("openai-api", modelId, before).known, modelId).toBe(true);
      }
    }
  });

  it("cites the short/long context sentence as the pricing page words it today", () => {
    const cited = sources.find((candidate) => candidate.id === "openai-api-pricing-context-length");
    expect(cited?.quote).toBe(
      "For models and service tiers with Long rates, use Short for requests with up to 272,000 input tokens, including cached input. Above 272,000 input tokens, Long rates apply to all input and output tokens in that request.",
    );
  });
});
