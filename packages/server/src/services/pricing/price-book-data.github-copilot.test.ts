// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { BundledPriceBookSource, defaultPriceBookDir } from "./bundled-price-book-source.js";
import { PriceBook } from "./price-book.js";

// Step 15.5 data, D8 (revised): GitHub Copilot's price history from
// 2026-10-01, as github/docs' data/tables/copilot/models-and-pricing.yml
// proves it. The table at 7f63f3a (2026-09-29) was unchanged until 9c7da1a
// (2026-10-02), so what it lists was in force on 2026-10-01; later changes
// start on the date of the commit that made them.
const source = new BundledPriceBookSource(defaultPriceBookDir());
const book = new PriceBook(source);
const { versions, sources } = source.load();
const copilot = versions.filter((version) => version.channel === "github-copilot");

function versionAt(modelId: string, at: string) {
  const lookup = book.priceFor("github-copilot", modelId, at);
  return lookup.known ? lookup.version : undefined;
}

// Models added to the table after 2026-10-01, with the commit date that added them.
const ADDED = { "claude-haiku-5.5": "2026-10-07", "gemini-4-argon": "2026-10-13", "gpt-6.1-terra": "2026-10-26",
  "claude-fable-5.2": "2026-11-09", "gemini-4-carbon": "2026-11-10", "gemini-4-hydrogen": "2026-11-13",
  "mai-code-2": "2026-11-17", "mai-code-2-flash": "2026-11-17", "gpt-6.2-astra": "2026-11-17",
  "gpt-6.2-sol": "2026-11-17", "gemini-4-neon": "2026-11-18", "gpt-6.3-astra": "2026-12-12",
  "kimi-k3.1-pro": "2026-12-15" } as const;

// Models in the table on 2026-10-01 that GitHub removed later, with the
// date of the commit that removed them (9c7da1a, 4dd188c, 623045c, 4582b5e) or,
// for the four models of the 2026-12-14 deprecation (318de94), the retirement date
// GitHub lists (Gemini 4 Argon is tested apart: it was added after 2026-10-01). They
// stay in the book so October turns on them are priced (owner, 2026-11-05).
const REMOVED = {
  "claude-opus-4.7": "2026-10-02",
  "gemini-3.5-flash": "2026-10-02",
  "gemini-3.6-flash": "2026-10-02",
  "kimi-k2.7-code": "2026-10-02",
  "gpt-5-mini": "2026-10-19",
  "gpt-5.4": "2026-10-19",
  "gpt-5.4-mini": "2026-10-19",
  "gpt-5.5": "2026-10-19",
  "gemini-3.7-flash": "2026-10-19",
  "claude-opus-5": "2026-11-16",
  "gpt-5.6-terra": "2026-11-16",
  "claude-opus-4.8-fast": "2026-12-01",
  "claude-fable-5": "2026-12-14",
  "gemini-3.8-flash": "2026-12-14",
  "grok-4.6": "2026-12-14",
} as const;

describe("GitHub Copilot price history (step 15.5, D8 from 2026-10-01)", () => {
  it("prices every model listed on 2026-10-01 from that day", () => {
    const models = [...new Set(copilot.map((version) => version.modelId))];
    expect(models.length).toBe(48);
    for (const modelId of models.filter((id) => !(id in ADDED))) {
      expect(versionAt(modelId, "2026-10-01T00:00:00Z")?.effectiveFrom, modelId).toBe("2026-10-01");
      expect(book.priceFor("github-copilot", modelId, "2026-09-30T23:59:59Z").known, modelId).toBe(false);
    }
    expect(versionAt("gpt-5.6-sol", "2026-10-01")).toMatchObject({
      id: "github-copilot:gpt-5.6-sol:2026-10-01",
      tiers: [
        { maxInputTokens: 272000, inputUsdPerM: 4, cachedInputUsdPerM: 0.4, cacheWriteUsdPerM: 5, outputUsdPerM: 20 },
        { inputUsdPerM: 8, cachedInputUsdPerM: 0.8, cacheWriteUsdPerM: 10, outputUsdPerM: 30 },
      ],
    });
  });

  it("starts each model added later on the day its row was added", () => {
    for (const [modelId, added] of Object.entries(ADDED)) {
      const previousDay = new Date(Date.parse(`${added}T00:00:00Z`) - 1).toISOString();
      expect(book.priceFor("github-copilot", modelId, previousDay).known, modelId).toBe(false);
      expect(versionAt(modelId, `${added}T00:00:00Z`)?.id, modelId).toBe(`github-copilot:${modelId}:${added}`);
    }
  });

  it("prices Claude Fable 5.2 from the day its row was added", () => {
    expect(versionAt("claude-fable-5.2", "2026-11-09")).toMatchObject({
      kind: "list",
      tiers: [{ inputUsdPerM: 8, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: 10, extendedCacheWriteUsdPerM: 16, outputUsdPerM: 40 }],
    });
  });

  it("prices the new November models, including long-context tiers and promotions", () => {
    expect(versionAt("gpt-6.2-astra", "2026-11-17")?.tiers).toEqual([
      { maxInputTokens: 272000, inputUsdPerM: 8, cachedInputUsdPerM: 0.4, cacheWriteUsdPerM: 10, outputUsdPerM: 40 },
      { inputUsdPerM: 16, cachedInputUsdPerM: 0.8, cacheWriteUsdPerM: 20, outputUsdPerM: 60 },
    ]);
    expect(versionAt("gpt-6.2-sol", "2026-11-17")?.tiers).toEqual([
      { maxInputTokens: 272000, inputUsdPerM: 2, cachedInputUsdPerM: 0.1, cacheWriteUsdPerM: 2.5, outputUsdPerM: 10 },
      { inputUsdPerM: 4, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: 5, outputUsdPerM: 15 },
    ]);
    expect(versionAt("gemini-4-neon", "2026-11-18")?.tiers).toEqual([
      { inputUsdPerM: 3, cachedInputUsdPerM: 0.15, cacheWriteUsdPerM: null, outputUsdPerM: 15 },
    ]);
    for (const [modelId, input, cached, output] of [
      ["mai-code-2", 0.5, 0.025, 2.5],
      ["mai-code-2-flash", 0.05, 0.005, 0.25],
    ] as const) {
      expect(versionAt(modelId, "2026-11-17")).toMatchObject({
        kind: "promo", promoEndsAt: "2027-05-17", effectiveTo: "2027-05-17",
        tiers: [{ inputUsdPerM: input, cachedInputUsdPerM: cached, cacheWriteUsdPerM: null, outputUsdPerM: output }],
      });
      expect(versionAt(modelId, "2027-05-17")).toBeUndefined();
    }
  });

  it("prices the November Gemini models from their addition dates", () => {
    expect(versionAt("gemini-4-carbon", "2026-11-10")).toMatchObject({
      kind: "promo",
      promoEndsAt: "2026-12-01",
      effectiveTo: "2026-12-01",
      tiers: [{ inputUsdPerM: 2, cachedInputUsdPerM: 0.1, cacheWriteUsdPerM: null, outputUsdPerM: 10 }],
    });
    expect(versionAt("gemini-4-hydrogen", "2026-11-13")).toMatchObject({
      kind: "list",
      tiers: [{ inputUsdPerM: 1.5, cachedInputUsdPerM: 0.075, cacheWriteUsdPerM: null, outputUsdPerM: 7.5 }],
    });
  });

  it("raises Gemini 4 Argon and Carbon to their list prices when the promotion ends on 2026-12-01", () => {
    for (const modelId of ["gemini-4-argon", "gemini-4-carbon"]) {
      expect(versionAt(modelId, "2026-11-30T23:59:59Z"), modelId).toMatchObject({
        kind: "promo",
        effectiveTo: "2026-12-01",
        tiers: [{ inputUsdPerM: 2, cachedInputUsdPerM: 0.1, cacheWriteUsdPerM: null, outputUsdPerM: 10 }],
      });
      expect(versionAt(modelId, "2026-12-01T00:00:00Z"), modelId).toMatchObject({
        id: `github-copilot:${modelId}:2026-12-01`,
        kind: "list",
        tiers: [{ inputUsdPerM: 4, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: null, outputUsdPerM: 20 }],
      });
      expect(book.newestVersion("github-copilot", modelId)?.id).toBe(`github-copilot:${modelId}:2026-12-01`);
    }
  });

  it("keeps Claude Opus 4.8 (fast mode)'s prices until GitHub removed it on 2026-12-01 (4582b5e)", () => {
    expect(versionAt("claude-opus-4.8-fast", "2026-11-30T23:59:59Z")).toMatchObject({
      tiers: [{ inputUsdPerM: 10, cachedInputUsdPerM: 1, cacheWriteUsdPerM: 12.5, outputUsdPerM: 50 }],
    });
    expect(book.priceFor("github-copilot", "claude-opus-4.8-fast", "2026-12-01T00:00:00Z").known).toBe(false);
  });

  it("prices GPT-6.3 Astra and Kimi K3.1 Pro from the commits that added them (273bec9, 87c6179)", () => {
    expect(versionAt("gpt-6.3-astra", "2026-12-12")).toMatchObject({
      kind: "list",
      tiers: [
        { maxInputTokens: 272000, inputUsdPerM: 8, cachedInputUsdPerM: 0.4, cacheWriteUsdPerM: 10, outputUsdPerM: 40 },
        { inputUsdPerM: 16, cachedInputUsdPerM: 0.8, cacheWriteUsdPerM: 20, outputUsdPerM: 60 },
      ],
    });
    expect(versionAt("kimi-k3.1-pro", "2026-12-15")).toMatchObject({
      kind: "list",
      tiers: [{ inputUsdPerM: 2, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: null, outputUsdPerM: 10 }],
    });
  });

  it("keeps the prices of the four models GitHub retired on 2026-12-14 (318de94) up to that day", () => {
    expect(versionAt("claude-fable-5", "2026-12-13T23:59:59Z")?.tiers).toEqual([
      { inputUsdPerM: 10, cachedInputUsdPerM: 1, cacheWriteUsdPerM: 12.5, extendedCacheWriteUsdPerM: 20, outputUsdPerM: 50 },
    ]);
    expect(versionAt("gemini-3.8-flash", "2026-12-13T23:59:59Z")).toMatchObject({
      kind: "promo",
      promoEndsAt: "2026-12-31",
      tiers: [{ inputUsdPerM: 0.75, cachedInputUsdPerM: 0.075, cacheWriteUsdPerM: null, outputUsdPerM: 3.75 }],
    });
    expect(versionAt("grok-4.6", "2026-12-13T23:59:59Z")?.tiers).toHaveLength(2);
    expect(versionAt("gemini-4-argon", "2026-12-13T23:59:59Z")).toMatchObject({
      id: "github-copilot:gemini-4-argon:2026-12-01",
      effectiveTo: "2026-12-14",
      tiers: [{ inputUsdPerM: 4, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: null, outputUsdPerM: 20 }],
    });
    for (const modelId of ["claude-fable-5", "gemini-3.8-flash", "grok-4.6", "gemini-4-argon"]) {
      expect(book.priceFor("github-copilot", modelId, "2026-12-14T00:00:00Z"), modelId).toEqual({
        known: false,
        reason: `no price for ${modelId} on github-copilot from 2026-12-14`,
      });
    }
  });

  it("halves Claude Sonnet 5.5's cached input price on 2026-10-07 (eb975b9)", () => {
    expect(versionAt("claude-sonnet-5.5", "2026-10-06T23:59:59Z")).toMatchObject({
      id: "github-copilot:claude-sonnet-5.5:2026-10-01",
      effectiveTo: "2026-10-07",
      tiers: [{ inputUsdPerM: 2, cachedInputUsdPerM: 0.2, cacheWriteUsdPerM: 2.5, outputUsdPerM: 10 }],
    });
    expect(versionAt("claude-sonnet-5.5", "2026-10-07T00:00:00Z")).toMatchObject({
      id: "github-copilot:claude-sonnet-5.5:2026-10-07",
      tiers: [{ inputUsdPerM: 2, cachedInputUsdPerM: 0.1, cacheWriteUsdPerM: 2.5, outputUsdPerM: 10 }],
    });
    expect(book.newestVersion("github-copilot", "claude-sonnet-5.5")?.id).toBe("github-copilot:claude-sonnet-5.5:2026-10-07");
  });

  it("ends each removed model on the day of the commit that removed it", () => {
    for (const [modelId, removedOn] of Object.entries(REMOVED)) {
      const version = versionAt(modelId, "2026-10-01T12:00:00Z");
      expect(version?.effectiveTo, modelId).toBe(removedOn);
      expect(book.priceFor("github-copilot", modelId, `${removedOn}T00:00:00Z`), modelId).toEqual({
        known: false,
        reason: `no price for ${modelId} on github-copilot from ${removedOn}`,
      });
    }
    expect(versionAt("gpt-5.5", "2026-10-18")).toMatchObject({
      tiers: [
        { maxInputTokens: 272000, inputUsdPerM: 5, cachedInputUsdPerM: 0.5, cacheWriteUsdPerM: null, outputUsdPerM: 30 },
        { inputUsdPerM: 10, cachedInputUsdPerM: 1, cacheWriteUsdPerM: null, outputUsdPerM: 45 },
      ],
    });
    expect(versionAt("claude-opus-4.7", "2026-10-01")).toMatchObject({
      tiers: [{ inputUsdPerM: 5, cachedInputUsdPerM: 0.5, cacheWriteUsdPerM: 6.25, extendedCacheWriteUsdPerM: 10, outputUsdPerM: 25 }],
    });
    expect(versionAt("gemini-3.6-flash", "2026-10-01")).toMatchObject({ kind: "promo", promoEndsAt: "2026-12-31", effectiveTo: "2026-10-02" });
  });

  it("keeps Gemini 3.8 Flash's promotion in force from 2026-10-01 until GitHub retired the model on 2026-12-14, before the promotion's stated end", () => {
    expect(versionAt("gemini-3.8-flash", "2026-10-01")).toMatchObject({ kind: "promo", promoEndsAt: "2026-12-31", effectiveTo: "2026-12-14" });
    expect(versionAt("gemini-4-argon", "2026-10-13")).toMatchObject({ kind: "promo", promoEndsAt: "2026-12-01", effectiveTo: "2026-12-01" });
  });

  it("has one version per model except where a price changed", () => {
    const counts = new Map<string, number>();
    for (const version of copilot) counts.set(version.modelId, (counts.get(version.modelId) ?? 0) + 1);
    expect([...counts].filter(([, count]) => count > 1)).toEqual([["claude-sonnet-5.5", 2], ["gemini-4-argon", 2], ["gemini-4-carbon", 2]]);
  });

  it("cites, first, the price table pinned at the github/docs commit that proves each version's start", () => {
    const byId = new Map(sources.map((cited) => [cited.id, cited]));
    const proving: Record<string, string> = {
      "2026-10-01": "7f63f3a5dce5e0caffcc9c4326cdac982c7adc73",
      "2026-10-07": "eb975b9c497b7f4bd04a020afe730565a1e33921",
      "2026-10-13": "924579599358cb4235d5d40975ae6d905bc24554",
      "2026-10-26": "cc0c29a040c251c48ed65198f108a484c33406fa",
      "2026-11-09": "0b4f88436db837e6e125efaaf953a8496d165ad1",
      "2026-11-10": "d8541d452854274e2d37ddaba9613dc8c4fa524d",
      "2026-11-13": "63ea423926305be335413f4cbafb72766f1e6100",
      "2026-11-18": "240664c0875ef93e33e4e39d518cfb8574cc0a5e",
      "2026-12-01": "d5bfb215fa90a4e177c2e7f84f59dd2b9e4ceb55",
      "2026-12-12": "273bec9bb0a06a26f061b597710c8a8efc640cd4",
      "2026-12-15": "87c61798eb7cdf036223daa7101da992b51006d5",
    };
    for (const version of copilot) {
      const first = byId.get(version.sourceIds[0]!);
      const commit = version.effectiveFrom === "2026-11-17"
        ? version.modelId.startsWith("mai-") ? "5baaf9699698ed5f935ebc84ea2693a88ab6d8f7" : "bb006de4a5d7733f84212771ac84b947f657060d"
        : proving[version.effectiveFrom];
      expect(first?.url, version.id).toBe(
        `https://github.com/github/docs/blob/${commit}/data/tables/copilot/models-and-pricing.yml`,
      );
      expect(first?.checkedAt, version.id).toBe(version.effectiveFrom >= "2026-12-12" ? "2026-12-18" : version.effectiveFrom >= "2026-12-01" ? "2026-12-12" : version.effectiveFrom >= "2026-11-17" ? "2026-11-30" : version.effectiveFrom >= "2026-11-09" ? "2026-11-16" : "2026-11-05");
      expect(first?.quote ?? "", version.id).not.toBe("");
      // A version still in force also cites the table as of its last commit (cc0c29a).
      if (!(version.modelId in REMOVED) && (version.effectiveTo === undefined || version.kind === "promo")) expect(version.sourceIds, version.id).toContain("gh-pricing-table");
    }
  });
});
