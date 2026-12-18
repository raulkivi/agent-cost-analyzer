// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { BundledPriceBookSource, defaultPriceBookDir } from "./bundled-price-book-source.js";
import { PriceBook } from "./price-book.js";

// Phase 15 step 15.5 data: the Gemini Developer API's own paid-tier
// (Standard) prices (fixtures/price-book/google-api.json), from D8's
// 2026-10-01 to the snapshot date, each version citing ai.google.dev's
// pricing page, model guides or release notes. Gemini has no per-token
// cache write price (explicit caches bill storage per hour, which the
// tiers can't hold), so cacheWriteUsdPerM is null throughout.
const source = new BundledPriceBookSource(defaultPriceBookDir());
const book = new PriceBook(source);
const { sources } = source.load();
const versions = source.load().versions.filter((version) => version.channel === "google-api");

const pastStateSourceIds = new Set([
  "google-api-pricing-gemini-4-argon",
  "google-api-latest-model-gemini-4-argon-pricing",
  "google-api-caching-no-explicit-argon",
  "google-api-pricing-gemini-2.5-pro",
  "google-api-pricing-gemini-2.5-flash",
  "google-api-pricing-gemini-2.5-pro-routing",
  "google-api-pricing-gemini-2.5-flash-routing",
  "google-api-whats-new-3.8-pricing-3.6-flash",
  "google-api-whats-new-3.6-launch-prices",
]);

function lookup(modelId: string, at: string) {
  const found = book.priceFor("google-api", modelId, at);
  if (!found.known) throw new Error(found.reason);
  return found.version;
}

describe("google-api price book data", () => {
  it("loads through BundledPriceBookSource as its own channel", () => {
    expect(book.list({}).channels).toContain("google-api");
    expect(versions.length).toBeGreaterThan(0);
  });

  it("cites only google-api- sources, each a dated ai.google.dev page with a quote", () => {
    const byId = new Map(sources.map((cited) => [cited.id, cited]));
    for (const version of versions) {
      expect(version.sourceIds.length, version.id).toBeGreaterThan(0);
      for (const id of version.sourceIds) {
        expect(id, version.id).toMatch(/^google-api-/);
        expect(byId.get(id)?.url, `${version.id} -> ${id}`).toMatch(/^https:\/\/ai\.google\.dev\//);
        // Sources that record a past state (a promo, a pricing section or a launch table the pages no longer show) keep their 2026-11-06 check.
        const expected = pastStateSourceIds.has(id) ? "2026-11-06" : "2026-12-18";
        expect(byId.get(id)?.checkedAt, `${version.id} -> ${id}`).toBe(expected);
        expect(byId.get(id)?.quote, `${version.id} -> ${id}`).toBeTruthy();
      }
    }
  });

  it("names every version <channel>:<modelId>:<effectiveFrom> and starts no earlier than 2026-10-01", () => {
    for (const version of versions) {
      expect(version.id).toBe(`google-api:${version.modelId}:${version.effectiveFrom}`);
      expect(version.effectiveFrom >= "2026-10-01", version.id).toBe(true);
      expect(version.note, version.id).toBeTruthy();
    }
  });

  it("has no gaps on the channel", () => {
    expect(book.list({ channel: "google-api" }).gaps).toEqual([]);
  });

  it("has no per-token cache write price", () => {
    for (const version of versions) {
      for (const tier of version.tiers) expect(tier.cacheWriteUsdPerM, version.id).toBeNull();
    }
  });

  it("prices Gemini 3.8 Flash at its introductory price from 2026-10-01 through 2026-12-31, then the standard price", () => {
    const intro = lookup("gemini-3.8-flash", "2026-10-01T00:00:00Z");
    expect(intro.kind).toBe("promo");
    expect(intro.promoEndsAt).toBe("2026-12-31");
    expect(intro.tiers).toEqual([{ inputUsdPerM: 0.75, cachedInputUsdPerM: 0.075, cacheWriteUsdPerM: null, outputUsdPerM: 3.75 }]);
    expect(lookup("gemini-3.8-flash", "2026-12-31T23:59:59Z").id).toBe(intro.id);
    expect(lookup("gemini-3.8-flash", "2027-01-01T00:00:00Z").tiers).toEqual([
      { inputUsdPerM: 1.5, cachedInputUsdPerM: 0.15, cacheWriteUsdPerM: null, outputUsdPerM: 7.5 },
    ]);
    expect(book.priceFor("google-api", "gemini-3.8-flash", "2026-09-30T12:00:00Z")).toEqual({
      known: false,
      reason: "no price for gemini-3.8-flash on google-api before 2026-10-01",
    });
  });

  it("prices Gemini 4 Argon from its 2026-10-13 launch, introductory through 2026-11-30", () => {
    expect(book.priceFor("google-api", "gemini-4-argon", "2026-10-12T12:00:00Z").known).toBe(false);
    const intro = lookup("gemini-4-argon", "2026-10-13T00:00:00Z");
    expect(intro).toMatchObject({ kind: "promo", promoEndsAt: "2026-11-30", effectiveTo: "2026-12-01" });
    expect(intro.tiers).toEqual([{ inputUsdPerM: 2, cachedInputUsdPerM: 0.1, cacheWriteUsdPerM: null, outputUsdPerM: 10 }]);
    expect(lookup("gemini-4-argon", "2026-12-01T00:00:00Z").tiers).toEqual([
      { inputUsdPerM: 4, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: null, outputUsdPerM: 20 },
    ]);
  });

  it("prices Gemini 3.1 Pro Preview by prompt length, with a tier above 200,000 tokens", () => {
    expect(lookup("gemini-3.1-pro-preview", "2026-11-06T12:00:00Z").tiers).toEqual([
      { maxInputTokens: 200000, inputUsdPerM: 2, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: null, outputUsdPerM: 12 },
      { inputUsdPerM: 4, cachedInputUsdPerM: 0.4, cacheWriteUsdPerM: null, outputUsdPerM: 18 },
    ]);
  });

  it("bills gemini-2.5-pro at Gemini 3.8 Flash rates once it is routed there on 2026-12-01", () => {
    expect(lookup("gemini-2.5-pro", "2026-11-30T12:00:00Z").tiers).toHaveLength(2);
    expect(lookup("gemini-2.5-pro", "2026-12-01T00:00:00Z").tiers).toEqual(lookup("gemini-3.8-flash", "2026-12-01T00:00:00Z").tiers);
    expect(lookup("gemini-2.5-pro", "2027-01-01T00:00:00Z").tiers).toEqual(lookup("gemini-3.8-flash", "2027-01-01T00:00:00Z").tiers);
  });

  it("ends Gemini 4 Argon on Google's 2026-12-15 shutdown, citing the deprecations page, and leaves Gemini 3.8 Flash open", () => {
    const argon = versions.find((version) => version.id === "google-api:gemini-4-argon:2026-12-01");
    expect(argon?.effectiveTo).toBe("2026-12-15");
    expect(argon?.sourceIds).toContain("google-api-deprecations-gemini-4-argon");
    const cited = sources.find((cited) => cited.id === "google-api-deprecations-gemini-4-argon");
    expect(cited).toMatchObject({ checkedAt: "2026-12-18" });
    expect(cited?.quote).toContain("December 15, 2026");
    expect(lookup("gemini-4-argon", "2026-12-14T23:59:59Z").id).toBe(argon?.id);
    expect(book.priceFor("google-api", "gemini-4-argon", "2026-12-15T00:00:00Z").known).toBe(false);
    const flash = versions.filter((version) => version.modelId === "gemini-3.8-flash");
    expect(flash.some((version) => version.effectiveTo === undefined)).toBe(true);
  });

  it("prices Gemini 4 Carbon from its 2026-11-10 launch: introductory $2/$10 through 2026-11-30, then $4/$20", () => {
    expect(book.priceFor("google-api", "gemini-4-carbon", "2026-11-09T12:00:00Z").known).toBe(false);
    const intro = lookup("gemini-4-carbon", "2026-11-10T00:00:00Z");
    expect(intro).toMatchObject({ kind: "promo", promoEndsAt: "2026-11-30", effectiveTo: "2026-12-01" });
    expect(intro.tiers).toEqual([{ inputUsdPerM: 2, cachedInputUsdPerM: 0.1, cacheWriteUsdPerM: null, outputUsdPerM: 10 }]);
    const standard = lookup("gemini-4-carbon", "2026-12-01T00:00:00Z");
    expect(standard.kind).toBe("list");
    expect(standard.effectiveTo).toBeUndefined();
    expect(standard.tiers).toEqual([{ inputUsdPerM: 4, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: null, outputUsdPerM: 20 }]);
  });

  it("prices Gemini 4 Neon from 2026-11-18 at $3/$15 and Gemini 4 Hydrogen from 2026-11-12 at $1.50/$7.50", () => {
    expect(book.priceFor("google-api", "gemini-4-neon", "2026-11-17T23:59:59Z").known).toBe(false);
    expect(lookup("gemini-4-neon", "2026-11-18T00:00:00Z").tiers).toEqual([
      { inputUsdPerM: 3, cachedInputUsdPerM: 0.15, cacheWriteUsdPerM: null, outputUsdPerM: 15 },
    ]);
    expect(book.priceFor("google-api", "gemini-4-hydrogen", "2026-11-11T23:59:59Z").known).toBe(false);
    expect(lookup("gemini-4-hydrogen", "2026-11-12T00:00:00Z").tiers).toEqual([
      { inputUsdPerM: 1.5, cachedInputUsdPerM: 0.075, cacheWriteUsdPerM: null, outputUsdPerM: 7.5 },
    ]);
  });

  it("records the 2027-01-12 Gemini 4 cache-write charge (1.25x input) in the notes with its source, without a dated price", () => {
    const cited = sources.find((candidate) => candidate.id === "google-api-pricing-gemini-4-cache-writes");
    expect(cited?.quote).toContain("Starting January 12, 2027, cache writes on all Gemini 4 models cost 1.25x your service tier's base input rate.");
    for (const modelId of ["gemini-4-carbon", "gemini-4-neon", "gemini-4-hydrogen"]) {
      for (const version of versions.filter((candidate) => candidate.modelId === modelId)) {
        expect(version.sourceIds, version.id).toContain("google-api-pricing-gemini-4-cache-writes");
        expect(version.note, version.id).toContain("2027-01-12");
        expect(version.effectiveFrom < "2027-01-12", version.id).toBe(true);
      }
    }
  });

  it("prices Gemini 3.6 Flash at its introductory $0.75/$3.75 through 2026-12-31, then $1.50/$7.50, and Gemini 3.5 Flash-Lite at $0.30/$2.50", () => {
    expect(lookup("gemini-3.6-flash", "2026-12-31T23:59:59Z").tiers).toEqual([
      { inputUsdPerM: 0.75, cachedInputUsdPerM: 0.075, cacheWriteUsdPerM: null, outputUsdPerM: 3.75 },
    ]);
    expect(lookup("gemini-3.6-flash", "2027-01-01T00:00:00Z").tiers).toEqual([
      { inputUsdPerM: 1.5, cachedInputUsdPerM: 0.15, cacheWriteUsdPerM: null, outputUsdPerM: 7.5 },
    ]);
    expect(lookup("gemini-3.5-flash-lite", "2026-12-18T00:00:00Z").tiers).toEqual([
      { inputUsdPerM: 0.3, cachedInputUsdPerM: 0.03, cacheWriteUsdPerM: null, outputUsdPerM: 2.5 },
    ]);
  });

  it("cites the deprecations page for the Gemini 2.5 Pro and Flash routing, which the pricing page no longer states", () => {
    for (const [modelId, sourceId, target] of [
      ["gemini-2.5-pro", "google-api-deprecations-gemini-2.5-pro", "gemini-3.8-flash"],
      ["gemini-2.5-flash", "google-api-deprecations-gemini-2.5-flash", "gemini-3.5-flash-lite"],
    ] as const) {
      const cited = sources.find((candidate) => candidate.id === sourceId);
      expect(cited, sourceId).toMatchObject({ checkedAt: "2026-12-18", url: "https://ai.google.dev/gemini-api/docs/deprecations" });
      expect(cited?.quote, sourceId).toContain(`Effective December 1, 2026, the endpoint automatically routes API requests to \`${target}\`.`);
      for (const version of versions.filter((candidate) => candidate.modelId === modelId)) expect(version.sourceIds, version.id).toContain(sourceId);
    }
  });
});
