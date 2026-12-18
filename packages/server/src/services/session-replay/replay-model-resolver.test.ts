// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { VendorProfile } from "@agent-cost-analyzer/domain";
import { loadVendorProfiles } from "../../data-sources/vendor-profiles/loader.js";
import { ReplayModelResolver } from "./replay-model-resolver.js";

// Step 14.4 (docs/plans/analyze-session-replay.md §12.1, "Open for 14.4"):
// a log's model id → the vendor profile model a replay simulates. Over the
// real bundled profiles.

const profiles = loadVendorProfiles();
const resolver = new ReplayModelResolver(profiles);

const simulatable = profiles.flatMap((profile) =>
  profile.models
    .filter(
      (model) => (model.cachingKind ?? profile.caching).kind !== "unknown",
    )
    .map((model) => ({ profile, model })),
);

describe("ReplayModelResolver", () => {
  it("maps Claude Code's hyphenated and dated ids to the profile's dotted id", () => {
    for (const id of [
      "claude-opus-5-5",
      "claude-opus-5-5-20261001",
      "claude-opus-5-5[1m]",
      "anthropic/claude-opus-5-5",
    ]) {
      const resolved = resolver.resolve(id);
      expect(resolved).toMatchObject({
        known: true,
        vendorId: "anthropic",
        modelId: "claude-opus-5.5",
      });
      if (resolved.known) expect(resolved.profile.vendorId).toBe("anthropic");
    }
  });

  it("maps a Copilot-prefixed id and keeps the profile's own spelling", () => {
    expect(resolver.resolve("copilot/Claude-Sonnet-4.6")).toMatchObject({
      known: true,
      vendorId: "anthropic",
      modelId: "claude-sonnet-4.6",
    });
    expect(resolver.resolve("gpt-6-sol")).toMatchObject({
      known: true,
      vendorId: "openai",
      modelId: "gpt-6-sol",
    });
  });

  it("resolves a model GitHub retired from Copilot as the session's own, so a past session still replays", () => {
    expect(resolver.resolve("claude-fable-5")).toMatchObject({ known: true, vendorId: "anthropic", modelId: "claude-fable-5" });
    expect(resolver.resolve("claude-fable-5[1m]")).toMatchObject({ known: true, modelId: "claude-fable-5" });
    expect(resolver.resolve("copilot/Gemini-3.8-Flash")).toMatchObject({ known: true, vendorId: "google", modelId: "gemini-3.8-flash" });
    expect(resolver.resolve("grok-4.6")).toMatchObject({ known: true, vendorId: "xai" });
  });

  describe("as a replay target", () => {
    it("refuses a model from the day it was retired on the channel, naming the date", () => {
      const resolved = resolver.resolveTarget("claude-fable-5", "github-copilot", "2026-12-14");
      expect(resolved.known).toBe(false);
      if (!resolved.known) expect(resolved.reason).toBe("Claude Fable 5 was retired from GitHub Copilot on 2026-12-14, so a session can't be replayed on it there.");
    });

    it("offers it the day before, and on a channel that never retired it", () => {
      expect(resolver.resolveTarget("claude-fable-5", "github-copilot", "2026-12-13")).toMatchObject({ known: true, modelId: "claude-fable-5" });
      expect(resolver.resolveTarget("claude-fable-5", "anthropic-api", "2027-06-01")).toMatchObject({ known: true, modelId: "claude-fable-5" });
    });

    it("refuses a model its vendor retired from its own API from that date, and only there", () => {
      const refused = resolver.resolveTarget("claude-opus-4.8-fast", "anthropic-api", "2026-11-30");
      expect(refused.known).toBe(false);
      if (!refused.known) expect(refused.reason).toBe("Claude Opus 4.8 (fast mode) (preview) was retired from Anthropic API on 2026-11-30, so a session can't be replayed on it there.");
      expect(resolver.resolveTarget("claude-opus-4.8-fast", "anthropic-api", "2026-11-29")).toMatchObject({ known: true });
      expect(resolver.resolveTarget("gemini-4-argon", "google-api", "2026-12-15").known).toBe(false);
      expect(resolver.resolveTarget("gemini-4-argon", "openai-api", "2026-12-15")).toMatchObject({ known: true });
    });

    it("offers a model with an announced future retirement until its date, then refuses it", () => {
      expect(resolver.resolveTarget("gpt-5.3-codex", "openai-api", "2026-12-18")).toMatchObject({ known: true, modelId: "gpt-5.3-codex" });
      expect(resolver.resolveTarget("gpt-5.3-codex", "openai-api", "2027-03-31")).toMatchObject({ known: true });
      expect(resolver.resolveTarget("gpt-5.3-codex", "openai-api", "2027-04-01").known).toBe(false);
      expect(resolver.resolveTarget("gpt-5.3-codex", "github-copilot", "2027-04-01")).toMatchObject({ known: true });
    });

    it("offers a model that has no retirement, and still refuses an unknown id with the usual reason", () => {
      expect(resolver.resolveTarget("claude-opus-5-5", "github-copilot", "2027-06-01")).toMatchObject({ known: true, modelId: "claude-opus-5.5" });
      const unknown = resolver.resolveTarget("claude-opus-9-9", "github-copilot", "2027-06-01");
      expect(unknown.known).toBe(false);
    });

    it("lets the session's own models through, retired or not", () => {
      expect(resolver.resolveTarget("claude-fable-5", "github-copilot", "2027-06-01", ["claude-fable-5"])).toMatchObject({ known: true, modelId: "claude-fable-5" });
      expect(resolver.resolveTarget("claude-fable-5", "github-copilot", "2027-06-01", ["claude-fable-5-20261001"])).toMatchObject({ known: true });
    });
  });

  it("guesses no near match: an unlisted id is unknown with a reason naming it", () => {
    const resolved = resolver.resolve("claude-opus-9-9");
    expect(resolved.known).toBe(false);
    if (!resolved.known) expect(resolved.reason).toContain('"claude-opus-9-9"');
  });

  it("says the log records no model for empty, unknown and synthetic ids", () => {
    for (const id of ["", "  ", "unknown", "<synthetic>"]) {
      const resolved = resolver.resolve(id);
      expect(resolved.known).toBe(false);
      if (!resolved.known)
        expect(resolved.reason).toContain("The log records no model");
    }
  });

  it("refuses a model whose caching is undocumented (Phase 13 D1)", () => {
    // Microsoft's and Moonshot's profiles say caching isn't documented.
    for (const id of ["mai-code-1.1-flash", "kimi-k3"]) {
      const resolved = resolver.resolve(id);
      expect(resolved.known).toBe(false);
      if (!resolved.known) {
        expect(resolved.reason).toContain(id);
        expect(resolved.reason).toMatch(/caching/i);
        expect(resolved.reason).toMatch(/undocumented|isn't documented/);
      }
    }
  });

  it("uses a model's own caching kind over its profile's", () => {
    const base = profiles.find((p) => p.vendorId === "anthropic")!;
    const model = base.models.find((m) => m.modelId === "claude-sonnet-4.6")!;
    const profile: VendorProfile = {
      ...base,
      models: [
        {
          ...model,
          cachingKind: { kind: "unknown", reason: "not documented" },
        },
      ],
    };
    expect(
      new ReplayModelResolver([profile]).resolve("claude-sonnet-4.6").known,
    ).toBe(false);
  });

  it("resolves every simulatable profile model id to itself, in any case", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...simulatable),
        fc.boolean(),
        ({ profile, model }, upper) => {
          const id = upper ? model.modelId.toUpperCase() : model.modelId;
          expect(resolver.resolve(id)).toEqual({
            known: true,
            vendorId: profile.vendorId,
            modelId: model.modelId,
            profile,
          });
        },
      ),
    );
  });

  it("finds a profile model whatever its caching, for callers with their own rules (SR4)", () => {
    const microsoft = profiles.find((p) => p.vendorId === "microsoft")!;
    const model = microsoft.models[0]!;
    expect(resolver.findModel(model.modelId.toUpperCase())).toEqual({ profile: microsoft, model });
    expect(resolver.findModel("claude-opus-5-5")?.model.modelId).toBe("claude-opus-5.5");
    expect(resolver.findModel("no-such-model")).toBeUndefined();
    expect(resolver.findModel("<synthetic>")).toBeUndefined();
  });

  it("knows no model when no profiles are loaded", () => {
    expect(new ReplayModelResolver([]).resolve("claude-opus-5.5").known).toBe(
      false,
    );
  });
});
