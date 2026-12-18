// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  changeKindSchema,
  type ModelPrice,
  type PriceTier,
  type VendorProfile,
} from "@agent-cost-analyzer/domain";
import { findVendorModel, loadVendorProfiles } from "./loader.js";

// Step 13.2 exit criterion: the bundled profiles cover every model in the
// price-table snapshot, cite a source for every model and rule, and carry
// GitHub's prices exactly.
const fixturesDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../fixtures/vendor-profiles",
);
const snapshotPath = path.join(fixturesDir, "copilot-price-table.snapshot.yml");

type Row = Record<string, string>;

// The snapshot is a flat list of `key: value` maps; a full YAML parser
// would be a new dependency for a shape this small.
function parseTableRows(text: string): Row[] {
  const rows: Row[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const entry = trimmed.startsWith("- ") ? trimmed.slice(2) : trimmed;
    if (trimmed.startsWith("- ")) rows.push({});
    const match = /^([a-z_]+):\s*(.*)$/.exec(entry);
    if (match === null || rows.length === 0) {
      throw new Error(`Unexpected snapshot line: ${line}`);
    }
    rows[rows.length - 1][match[1]] = unquote(match[2]);
  }
  return rows;
}

function unquote(value: string): string {
  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replaceAll("''", "'");
  }
  if (value.startsWith('"') && value.endsWith('"')) return value.slice(1, -1);
  return value;
}

function displayNameOf(row: Row): string {
  return row.model.replace(/\[\^[^\]]+\]/g, "").trim();
}

function usd(value: string | undefined): number | null {
  if (value === undefined || value === "Not applicable") return null;
  const match = /^\$(\d+(?:\.\d+)?)$/.exec(value);
  if (match === null) throw new Error(`Unexpected price: ${value}`);
  return Number(match[1]);
}

// GitHub writes "≤ 200K" for the default tier and "> 200K" above it; the
// default tier's upper bound is inclusive.
function maxInputTokensOf(threshold: string | undefined): number | undefined {
  if (threshold === undefined || threshold === "Not applicable") {
    return undefined;
  }
  const upTo = /^≤ (\d+)K$/.exec(threshold);
  if (upTo !== null) return Number(upTo[1]) * 1000;
  if (/^> \d+K$/.test(threshold)) return undefined;
  throw new Error(`Unexpected threshold: ${threshold}`);
}

const vendorIdByProvider: Record<string, string> = {
  openai: "openai",
  anthropic: "anthropic",
  google: "google",
  xai: "xai",
  microsoft: "microsoft",
  moonshot_ai: "moonshot",
};

interface TableModel {
  displayName: string;
  vendorId: string;
  releaseStatus: string;
  hasPromo: boolean;
  tiers: PriceTier[];
}

function tableModels(rows: Row[]): TableModel[] {
  const byName = new Map<string, TableModel>();
  for (const row of rows) {
    const displayName = displayNameOf(row);
    const vendorId = vendorIdByProvider[row.provider];
    if (vendorId === undefined) {
      throw new Error(`Unmapped provider: ${row.provider}`);
    }
    const tier: PriceTier = {
      inputUsdPerM: usd(row.input) ?? Number.NaN,
      cachedInputUsdPerM: usd(row.cached_input) ?? Number.NaN,
      cacheWriteUsdPerM: usd(row.cache_write),
      outputUsdPerM: usd(row.output) ?? Number.NaN,
    };
    const maxInputTokens = maxInputTokensOf(row.threshold);
    if (maxInputTokens !== undefined) tier.maxInputTokens = maxInputTokens;
    const existing = byName.get(displayName);
    if (existing === undefined) {
      byName.set(displayName, {
        displayName,
        vendorId,
        releaseStatus: row.release_status,
        hasPromo: row.model.includes("promo]"),
        tiers: [tier],
      });
    } else {
      existing.tiers.push(tier);
    }
  }
  return [...byName.values()];
}

// GitHub's table has no 1-hour write column; that price comes from the
// vendor's own docs, so it isn't part of the round trip.
function comparableTier(tier: PriceTier): PriceTier {
  const rest = { ...tier };
  delete rest.extendedCacheWriteUsdPerM;
  return rest;
}

const profiles: VendorProfile[] = loadVendorProfiles(fixturesDir);
const table = tableModels(parseTableRows(readFileSync(snapshotPath, "utf-8")));
const allModels: { profile: VendorProfile; model: ModelPrice }[] =
  profiles.flatMap((profile) =>
    profile.models.map((model) => ({ profile, model })),
  );

const isRetiredOnCopilot = (model: ModelPrice): boolean =>
  model.retirements?.some((entry) => entry.channel === "github-copilot") ?? false;

function byDisplayName(name: string) {
  return allModels.find(({ model }) => model.displayName === name);
}

describe("bundled vendor profiles (step 13.2)", () => {
  it("has one profile per Copilot vendor", () => {
    expect(profiles.map((profile) => profile.vendorId).sort()).toEqual([
      "anthropic",
      "google",
      "microsoft",
      "moonshot",
      "openai",
      "xai",
    ]);
  });

  it("parses the snapshot into models", () => {
    expect(table.length).toBeGreaterThan(0);
  });

  it("lists every snapshot model under its vendor", () => {
    for (const expected of table) {
      const found = byDisplayName(expected.displayName);
      expect(found, expected.displayName).toBeDefined();
      expect(found?.profile.vendorId).toBe(expected.vendorId);
      expect(found?.model.vendorId).toBe(expected.vendorId);
    }
  });

  it("lists no model the snapshot lacks unless GitHub retired it from Copilot", () => {
    const inTable = new Set(table.map((model) => model.displayName));
    const extra = allModels.filter(({ model }) => !inTable.has(model.displayName));
    for (const { model } of extra) {
      expect(model.retirements?.map((entry) => entry.channel), model.modelId).toContain("github-copilot");
    }
    const tableOnly = allModels.filter(({ model }) => inTable.has(model.displayName));
    expect(tableOnly.map(({ model }) => model.displayName).sort()).toEqual(
      table.map((model) => model.displayName).sort(),
    );
  });

  it("uses unique model ids that findVendorModel resolves", () => {
    const ids = allModels.map(({ model }) => model.modelId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { profile, model } of allModels) {
      expect(findVendorModel(profiles, model.modelId)?.profile.vendorId).toBe(
        profile.vendorId,
      );
    }
  });

  it("round-trips every price tier exactly", () => {
    for (const expected of table) {
      const found = byDisplayName(expected.displayName);
      expect(
        found?.model.tiers.map(comparableTier),
        expected.displayName,
      ).toEqual(expected.tiers);
    }
  });

  it("keeps the snapshot's release status", () => {
    for (const expected of table) {
      expect(
        byDisplayName(expected.displayName)?.model.releaseStatus,
        expected.displayName,
      ).toBe(expected.releaseStatus);
    }
  });

  it("dates every model whose price is promotional", () => {
    for (const expected of table) {
      const promoEndsAt = byDisplayName(expected.displayName)?.model
        .promoEndsAt;
      if (expected.hasPromo) {
        expect(promoEndsAt, expected.displayName).toMatch(
          /^\d{4}-\d{2}-\d{2}$/,
        );
      } else {
        expect(promoEndsAt, expected.displayName).toBeUndefined();
      }
    }
  });

  it("cites a resolvable source for every model", () => {
    for (const { profile, model } of allModels) {
      const known = new Set(profile.sources.map((source) => source.id));
      expect(model.sourceIds.length, model.modelId).toBeGreaterThan(0);
      for (const id of model.sourceIds) {
        expect(known.has(id), `${model.modelId} -> ${id}`).toBe(true);
      }
    }
  });

  it("cites a resolvable source for every rule that isn't unknown", () => {
    for (const profile of profiles) {
      const known = new Set(profile.sources.map((source) => source.id));
      for (const rule of profile.invalidation) {
        const label = `${profile.vendorId} ${rule.change}`;
        if (rule.confidence === "unknown") {
          expect(rule.invalidatesFrom, label).toBe("unknown");
          continue;
        }
        expect(rule.sourceIds.length, label).toBeGreaterThan(0);
        for (const id of rule.sourceIds) {
          expect(known.has(id), `${label} -> ${id}`).toBe(true);
        }
      }
    }
  });

  it("states each change kind exactly once per vendor", () => {
    for (const profile of profiles) {
      expect(
        profile.invalidation.map((rule) => rule.change).sort(),
        profile.vendorId,
      ).toEqual([...changeKindSchema.options].sort());
    }
  });

  it("resolves every assumption's sources", () => {
    for (const profile of profiles) {
      const known = new Set(profile.sources.map((source) => source.id));
      for (const assumption of profile.assumptions) {
        for (const id of assumption.sourceIds ?? []) {
          expect(known.has(id), `${profile.vendorId} -> ${id}`).toBe(true);
        }
      }
    }
  });

  it("dates every source and keeps source ids unique", () => {
    for (const profile of profiles) {
      const ids = profile.sources.map((source) => source.id);
      expect(new Set(ids).size, profile.vendorId).toBe(ids.length);
      for (const source of profile.sources) {
        expect(source.checkedAt, source.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(source.url, source.id).toMatch(/^https:\/\//);
      }
    }
  });

  it("leaves Moonshot AI and Microsoft unsimulated (D1)", () => {
    for (const vendorId of ["moonshot", "microsoft"]) {
      const profile = profiles.find((p) => p.vendorId === vendorId);
      expect(profile?.caching.kind, vendorId).toBe("unknown");
    }
    for (const vendorId of ["anthropic", "openai", "google", "xai"]) {
      const profile = profiles.find((p) => p.vendorId === vendorId);
      expect(profile?.caching.kind, vendorId).not.toBe("unknown");
    }
  });

  it("names a default model each profile lists", () => {
    for (const profile of profiles) {
      expect(
        profile.models.some(
          (model) => model.modelId === profile.defaultModelId,
        ),
        profile.vendorId,
      ).toBe(true);
    }
  });

  // Google documents Gemini 4's prompt order: configuration (thinking_level
  // first), then tools, then system_instruction, then the conversation.
  it("follows Gemini 4's documented prompt order for Google", () => {
    const google = profiles.find((p) => p.vendorId === "google");
    const ruleFor = (change: string) =>
      google?.invalidation.find((rule) => rule.change === change);
    for (const [change, layer] of [
      ["tools-changed", "tools"],
      ["system-changed", "system"],
      ["thinking-changed", "tools"],
    ] as const) {
      expect(ruleFor(change)?.invalidatesFrom, change).toBe(layer);
      expect(ruleFor(change)?.confidence, change).toBe("documented");
    }
    for (const change of [
      "image-added",
      "image-removed",
      "model-switch",
      "tool-choice-changed",
    ]) {
      expect(ruleFor(change)?.invalidatesFrom, change).toBe("unknown");
    }
  });

  // Google's Gemini 4 caching guide: a 4,096-token minimum and a trailing
  // 2,050-token window every request recomputes (S17).
  it("carries Gemini 4's documented caching minimum and trailing window for Google", () => {
    const google = profiles.find((p) => p.vendorId === "google")!;
    expect(google.caching).toMatchObject({
      kind: "best-effort",
      minCacheableTokens: 4096,
      trailingRecomputeTokens: 2050,
    });
    // Only Gemini 3.8 Flash (retired) overrides it: the trailing window is
    // documented for Gemini 4 and newer, and that model predates Gemini 4.
    expect(google.models.filter((m) => m.cachingKind !== undefined).map((m) => m.modelId)).toEqual(["gemini-3.8-flash"]);
    const cited = (sourceId: string, figure: string) => {
      const source = google.sources.find((s) => s.id === sourceId);
      expect(source?.quote, sourceId).toContain(figure);
      const assumption = google.assumptions.find((a) =>
        a.sourceIds?.includes(sourceId),
      );
      expect(assumption?.confidence, sourceId).toBe("documented");
      expect(assumption?.text, sourceId).toContain(figure);
    };
    cited("google-caching-min-tokens", "4,096");
    cited("google-caching-multi-turn", "2,050");
  });

  // xAI documents neither, so its best-effort caching keeps no minimum and
  // no window.
  it("gives xAI no caching minimum and no trailing window", () => {
    const xai = profiles.find((p) => p.vendorId === "xai")!;
    expect(xai.caching).not.toHaveProperty("minCacheableTokens");
    expect(xai.caching).not.toHaveProperty("trailingRecomputeTokens");
  });

  it("falls back to Claude Sonnet 5.5 for Anthropic (D3)", () => {
    const anthropic = profiles.find((p) => p.vendorId === "anthropic");
    expect(anthropic?.defaultModelId).toBe("claude-sonnet-5.5");
  });

  it("never lets a model still offered on Copilot point at a sibling Copilot retired", () => {
    for (const { profile, model } of allModels) {
      const sibling = profile.models.find((candidate) => candidate.modelId === model.cheaperSiblingId);
      if (sibling === undefined || !isRetiredOnCopilot(sibling)) continue;
      expect(isRetiredOnCopilot(model), `${model.modelId} -> ${sibling.modelId}`).toBe(true);
    }
  });

  it("points every cheaper sibling at a cheaper model of the same vendor", () => {
    for (const { profile, model } of allModels) {
      if (model.cheaperSiblingId === undefined) continue;
      const sibling = profile.models.find(
        (candidate) => candidate.modelId === model.cheaperSiblingId,
      );
      expect(sibling, model.modelId).toBeDefined();
      expect(sibling?.tiers[0].inputUsdPerM).toBeLessThan(
        model.tiers[0].inputUsdPerM,
      );
      expect(sibling?.tiers[0].outputUsdPerM).toBeLessThan(
        model.tiers[0].outputUsdPerM,
      );
    }
  });
});

// Re-check 2026-12-18 (docs/learn-rule-register.md): documented behaviors the
// simulator can't express without a new layer or change kind are recorded as
// sourced assumptions, and the rules they would touch stay as they were.
describe("vendor behaviors recorded but not simulated (re-check 2026-12-18)", () => {
  const profile = (vendorId: string) =>
    profiles.find((p) => p.vendorId === vendorId)!;
  const ruleFor = (vendorId: string, change: string) =>
    profile(vendorId).invalidation.find((rule) => rule.change === change);
  const quoteOf = (vendorId: string, sourceId: string) =>
    profile(vendorId).sources.find((s) => s.id === sourceId)?.quote;
  const assumptionCiting = (vendorId: string, sourceId: string) =>
    profile(vendorId).assumptions.find((a) => a.sourceIds?.includes(sourceId));

  // OpenAI bills top-level instructions uncached on GPT-6.2 and later, so an
  // "invalidates nothing" rule on a cached system layer would match no real
  // request; Copilot's placement of its instructions isn't documented.
  it("records OpenAI's GPT-6.2 top-level instructions without changing the system rule", () => {
    expect(quoteOf("openai", "openai-pc-instructions-after-input")).toContain(
      "Models starting with GPT-6.2, including Astra and Sol, append these instructions after `input`",
    );
    expect(quoteOf("openai", "openai-pc-instructions-uncached")).toContain(
      "at the uncached input-token rate on every request",
    );
    const documented = assumptionCiting(
      "openai",
      "openai-pc-instructions-after-input",
    );
    expect(documented?.confidence).toBe("documented");
    expect(documented?.sourceIds).toContain("openai-pc-instructions-uncached");
    for (const name of ["GPT-6.2 Astra", "GPT-6.2 Sol", "GPT-6.3 Astra"]) {
      expect(documented?.text).toContain(name);
    }
    expect(documented?.text).not.toMatch(/GPT-6\.1|GPT-6 /);
    expect(
      profile("openai").assumptions.some(
        (a) =>
          a.confidence === "unknown" &&
          a.text.includes("top-level `instructions`") &&
          a.text.includes("Copilot"),
      ),
    ).toBe(true);
    expect(ruleFor("openai", "system-changed")).toMatchObject({
      invalidatesFrom: "system",
      confidence: "inferred",
    });
  });

  it("records OpenAI's configuration_update and keeps the effort rule unknown", () => {
    expect(quoteOf("openai", "openai-pc-configuration-update")).toContain(
      "On supported GPT-6 and later models, append a `configuration_update` input item",
    );
    const effort = assumptionCiting("openai", "openai-pc-configuration-update");
    expect(effort?.confidence).toBe("documented");
    expect(effort?.text).toContain("configuration_update");
    expect(ruleFor("openai", "thinking-changed")?.invalidatesFrom).toBe(
      "unknown",
    );
  });

  it("cites OpenAI's 0.05x cache-read list for the five models it names", () => {
    const sourceId = "openai-pc-cache-read-rate";
    expect(quoteOf("openai", sourceId)).toContain(
      "0.05× on GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol, GPT-6.1 Sol, and GPT-6.1 Terra",
    );
    expect(assumptionCiting("openai", sourceId)?.confidence).toBe(
      "documented",
    );
    const named = [
      "gpt-6.3-astra",
      "gpt-6.2-astra",
      "gpt-6.2-sol",
      "gpt-6.1-sol",
      "gpt-6.1-terra",
    ];
    for (const model of profile("openai").models) {
      expect(model.sourceIds.includes(sourceId), model.modelId).toBe(
        named.includes(model.modelId),
      );
      if (!named.includes(model.modelId)) continue;
      // GitHub's cached price already carries the ratio; no price changes.
      for (const tier of model.tiers) {
        expect(tier.cachedInputUsdPerM / tier.inputUsdPerM, model.modelId)
          .toBeCloseTo(0.05, 10);
      }
    }
  });

  it("names the models whose effort change can reach Anthropic's tool and system caches", () => {
    const effort = assumptionCiting("anthropic", "anthropic-pc-effort");
    expect(effort?.text).toContain(
      "Claude Opus 5, Claude Sonnet 5, Claude Fable 5, Claude Mythos 5 and earlier models that support effort",
    );
  });

  // No script event or replay change is "non-tool-result user content after
  // thinking", so the documented split is an assumption, not a rule.
  it("records Anthropic's thinking-block preservation per model", () => {
    expect(quoteOf("anthropic", "anthropic-pc-thinking-preserved")).toContain(
      "thinking blocks are preserved by default even when non-tool-result user content is added, so the cache remains valid",
    );
    expect(quoteOf("anthropic", "anthropic-pc-thinking-stripped")).toContain(
      "adding non-tool-result user content invalidates the cache and strips all previous thinking blocks from context",
    );
    const preserved = assumptionCiting(
      "anthropic",
      "anthropic-pc-thinking-preserved",
    );
    expect(preserved?.confidence).toBe("documented");
    expect(preserved?.sourceIds).toContain("anthropic-pc-thinking-stripped");
    expect(preserved?.text).toContain("Claude Haiku 4.5 and Claude Sonnet 4");
  });

  // Claude Code caches CLAUDE.md and memory with the conversation; the
  // simulator's static prefix has no such part, so compaction stays a
  // messages-layer invalidation for every harness.
  it("records Claude Code's project-context rebuild after compaction", () => {
    expect(
      quoteOf("anthropic", "claude-code-compaction-project-context"),
    ).toContain(
      "after `/compact` or automatic compaction its cache is rebuilt even if its files are unchanged",
    );
    expect(quoteOf("anthropic", "claude-code-compaction-system-prompt")).toContain(
      "when the conversation's prompt is current, the next request reads this layer from the cache",
    );
    const compaction = assumptionCiting(
      "anthropic",
      "claude-code-compaction-project-context",
    );
    expect(compaction?.confidence).toBe("documented");
    expect(compaction?.text).toMatch(/^Claude Code harness only/);
    expect(compaction?.sourceIds).toContain(
      "claude-code-compaction-system-prompt",
    );
  });
});

// GitHub's model-deprecation-history.yml at 318de94 (read 2026-12-18) dates
// each retirement from Copilot. A vendor's own API may still serve the model;
// its retirements there are in the next block.
describe("models GitHub retired from Copilot", () => {
  const retired: Record<string, { name: string; date: string }> = {
    "claude-fable-5": { name: "Claude Fable 5", date: "2026-12-14" },
    "claude-haiku-4.5": { name: "Claude Haiku 4.5", date: "2026-12-14" },
    "gemini-3.8-flash": { name: "Gemini 3.8 Flash", date: "2026-12-14" },
    "gemini-4-argon": { name: "Gemini 4 Argon", date: "2026-12-14" },
    "grok-4.6": { name: "Grok 4.6", date: "2026-12-14" },
    "claude-opus-4.8-fast": { name: "Claude Opus 4.8 (fast mode) (preview)", date: "2026-11-30" },
    "claude-opus-4.8": { name: "Claude Opus 4.8", date: "2026-11-16" },
    "claude-opus-5": { name: "Claude Opus 5", date: "2026-11-16" },
    "gpt-5.6-terra": { name: "GPT-5.6 Terra", date: "2026-11-16" },
    "claude-sonnet-4.6": { name: "Claude Sonnet 4.6", date: "2026-09-01" },
    "claude-sonnet-4": { name: "Claude Sonnet 4", date: "2026-05-01" },
  };

  const copilotRetirementOf = (model: ModelPrice) => model.retirements?.find((entry) => entry.channel === "github-copilot");

  it("lists each one, retired on its date on the Copilot channel", () => {
    for (const [modelId, expected] of Object.entries(retired)) {
      const found = findVendorModel(profiles, modelId);
      expect(found, modelId).toBeDefined();
      expect(found?.model.displayName).toBe(expected.name);
      expect(copilotRetirementOf(found!.model)?.retiredOn, modelId).toBe(expected.date);
    }
  });

  it("marks no other model as retired on Copilot", () => {
    const marked = allModels.filter(({ model }) => copilotRetirementOf(model) !== undefined).map(({ model }) => model.modelId);
    expect(marked.sort()).toEqual(Object.keys(retired).sort());
  });

  it("quotes GitHub's retirement entry in a source of the model's own profile", () => {
    for (const [modelId, expected] of Object.entries(retired)) {
      const { profile, model } = findVendorModel(profiles, modelId)!;
      const [yamlId] = copilotRetirementOf(model)!.sourceIds;
      const source = profile.sources.find((candidate) => candidate.id === yamlId);
      expect(source?.url, modelId).toContain("model-deprecation-history.yml");
      expect(source?.quote, modelId).toContain(`name: '${expected.name}'`);
      expect(source?.quote, modelId).toContain(`retirement_date: '${expected.date}'`);
    }
  });

  it("quotes GitHub's annual-plan condition for the three models it applies to", () => {
    for (const modelId of ["claude-haiku-4.5", "claude-opus-4.8", "claude-sonnet-4.6"]) {
      const { profile, model } = findVendorModel(profiles, modelId)!;
      const retirement = copilotRetirementOf(model)!;
      expect(retirement.note, modelId).toBeDefined();
      const source = profile.sources.find((candidate) => candidate.id === retirement.sourceIds[1]);
      expect(source?.url, modelId).toContain("supported-models#model-retirement-history");
      expect(source?.quote, modelId).toContain(`${model.displayName} was retired on`);
      expect(source?.quote, modelId).toContain("remains available to individual Copilot subscribers on annual");
    }
  });

  it("notes the condition on no other model", () => {
    const withNote = allModels.filter(({ model }) => model.retirements?.some((entry) => entry.note !== undefined));
    expect(withNote.map(({ model }) => model.modelId).sort()).toEqual(["claude-haiku-4.5", "claude-opus-4.8", "claude-sonnet-4.6"]);
  });

  it("keeps each vendor's default model on offer", () => {
    for (const profile of profiles) {
      const model = profile.models.find((candidate) => candidate.modelId === profile.defaultModelId);
      expect(model?.retirements, profile.vendorId).toBeUndefined();
    }
  });

  it("keeps the caching rules the models had before they were removed", () => {
    expect(findVendorModel(profiles, "claude-opus-4.8-fast")?.model.cachingKind).toMatchObject({
      kind: "breakpoints",
      defaultTtlMinutes: 5,
      minCacheableTokens: 1024,
    });
    expect(findVendorModel(profiles, "gpt-5.6-terra")?.model.cachingKind).toMatchObject({
      kind: "automatic-prefix",
      minCacheableTokens: 1024,
    });
    expect(findVendorModel(profiles, "gemini-3.8-flash")?.model.cachingKind).toMatchObject({
      kind: "best-effort",
      minCacheableTokens: 4096,
    });
    expect(findVendorModel(profiles, "gemini-3.8-flash")?.model.cachingKind).not.toHaveProperty("trailingRecomputeTokens");
    expect(findVendorModel(profiles, "gemini-4-argon")?.model.cachingKind).toBeUndefined();
    expect(findVendorModel(profiles, "claude-fable-5")?.model.cheaperSiblingId).toBe("claude-opus-5.5");
    expect(findVendorModel(profiles, "claude-opus-5")?.model.cheaperSiblingId).toBe("claude-sonnet-5");
  });
});

// The API price books end a model's last price version on the vendor's own
// shutdown date and cite the vendor's notice. The profile marks the same
// date on the same channel, so the replay pickers stop offering the model.
describe("models a vendor retired from its own API", () => {
  interface BookVersion {
    modelId: string;
    effectiveFrom: string;
    effectiveTo?: string;
    sourceIds: string[];
  }
  interface BookFile {
    channel: string;
    sources: { id: string; url: string; quote: string; checkedAt: string }[];
    versions: BookVersion[];
  }
  const bookDir = path.join(fixturesDir, "..", "price-book");
  const apiBooks: BookFile[] = readdirSync(bookDir)
    .filter((file) => file.endsWith("-api.json"))
    .sort()
    .map((file) => JSON.parse(readFileSync(path.join(bookDir, file), "utf-8")) as BookFile);

  // A model is retired when none of its versions on the channel stays open:
  // the price ended and no later version took over. A model whose old price
  // ended because a newer version starts has an open version and is not.
  function bookRetirement(book: BookFile, modelId: string): { retiredOn: string; sourceIds: string[] } | undefined {
    const versions = book.versions.filter((version) => version.modelId === modelId);
    if (versions.length === 0 || versions.some((version) => version.effectiveTo === undefined)) return undefined;
    const last = versions.reduce((a, b) => (b.effectiveTo! > a.effectiveTo! ? b : a));
    return { retiredOn: last.effectiveTo!, sourceIds: last.sourceIds };
  }

  it("marks a profile model retired on an API channel exactly when its last price version there ends with no successor", () => {
    let checked = 0;
    for (const book of apiBooks) {
      for (const { model } of allModels) {
        const fromBook = bookRetirement(book, model.modelId);
        const marked = model.retirements?.find((entry) => entry.channel === book.channel);
        expect(marked?.retiredOn, `${model.modelId} on ${book.channel}`).toBe(fromBook?.retiredOn);
        if (marked !== undefined) checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("cites the vendor's notice the price book cites, with the same URL and verbatim quote", () => {
    for (const book of apiBooks) {
      for (const { profile, model } of allModels) {
        const marked = model.retirements?.find((entry) => entry.channel === book.channel);
        const fromBook = bookRetirement(book, model.modelId);
        if (marked === undefined || fromBook === undefined) continue;
        const cited = marked.sourceIds.map((id) => profile.sources.find((source) => source.id === id));
        const bookSources = fromBook.sourceIds.map((id) => book.sources.find((source) => source.id === id)!);
        for (const source of cited) {
          const same = bookSources.find((candidate) => candidate.url === source?.url && candidate.quote === source?.quote);
          expect(same, `${model.modelId} on ${book.channel}`).toBeDefined();
          expect(source?.checkedAt, model.modelId).toBe(same?.checkedAt);
        }
      }
    }
  });

  it("lists the models the vendors retired, with their dates", () => {
    const marked = allModels.flatMap(({ model }) =>
      (model.retirements ?? [])
        .filter((entry) => entry.channel !== "github-copilot")
        .map((entry) => `${model.modelId} ${entry.channel} ${entry.retiredOn}`),
    );
    expect(marked.sort()).toEqual([
      "claude-opus-4.8-fast anthropic-api 2026-11-30",
      "gemini-4-argon google-api 2026-12-15",
      "gpt-5.3-codex openai-api 2027-04-01",
      "gpt-5.4-nano openai-api 2027-04-01",
    ]);
  });
});
