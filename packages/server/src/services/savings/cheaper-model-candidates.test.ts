// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadVendorProfiles } from "../../data-sources/vendor-profiles/loader.js";
import type { ChannelResolution } from "../cost-attribution/channel-resolver.js";
import { ProfileCheaperModels } from "./cheaper-model-candidates.js";

// Phase 16 SR8 (docs/plans/savings-report.md §12 D5): the models a vendor's
// profile documents as cheaper, each the cheaper sibling of the one before,
// nearest first, at most 3, never from another vendor. Over the real profiles.
const profiles = loadVendorProfiles(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../fixtures/vendor-profiles"));
const TODAY = () => new Date("2026-12-18T12:00:00Z");
const candidates = new ProfileCheaperModels(profiles, TODAY);
const API = { known: true, channel: "anthropic-api" } as const;
const COPILOT = { known: true, channel: "github-copilot" } as const;
const UNKNOWN = { known: false, reason: "No channel is known." } as const;
const modelsOf = (model: string, channel: ChannelResolution = API, source: ProfileCheaperModels = candidates) => source.candidatesFor(model, channel).models;

describe("ProfileCheaperModels", () => {
  it("follows the cheaper-sibling chain, nearest first, up to 3 models", () => {
    expect(modelsOf("claude-fable-5.1")).toEqual(["claude-opus-5.5", "claude-sonnet-5.5", "claude-haiku-5.5"]);
    expect(modelsOf("claude-opus-5.5")).toEqual(["claude-sonnet-5.5", "claude-haiku-5.5"]);
  });

  it("resolves a log's spelling of the model", () => {
    expect(modelsOf("claude-opus-5.5-20261001")).toEqual(["claude-sonnet-5.5", "claude-haiku-5.5"]);
  });

  it("has none for the cheapest of a chain, an unknown model or no model", () => {
    expect(modelsOf("claude-haiku-5.5")).toEqual([]);
    expect(modelsOf("no-such-model")).toEqual([]);
    expect(modelsOf("")).toEqual([]);
  });

  it("ends a cyclic chain instead of looping", () => {
    const [anthropic] = profiles.filter((profile) => profile.vendorId === "anthropic");
    const looped = { ...anthropic!, models: anthropic!.models.map((model) => (model.modelId === "claude-haiku-5.5" ? { ...model, cheaperSiblingId: "claude-sonnet-5" } : model)) };

    expect(modelsOf("claude-sonnet-5", API, new ProfileCheaperModels([looped], TODAY))).toEqual(["claude-haiku-5.5"]);
  });
});

// Phase 16 follow-up: a sibling its vendor retired on the session's price
// channel is skipped; the walk goes on to the next live one.
describe("ProfileCheaperModels: retired siblings", () => {
  it("skips siblings retired on the channel and takes the next live ones", () => {
    // Opus 4.8 (fast) → Opus 4.8 → Sonnet 4.6 → Haiku 4.5 → Haiku 5.5; Copilot retired the first three.
    expect(candidates.candidatesFor("claude-opus-4.8-fast", COPILOT)).toEqual({ models: ["claude-haiku-5.5"], allRetired: false });
  });

  it("differs by channel: the Anthropic API still serves what Copilot retired", () => {
    expect(modelsOf("claude-opus-4.8-fast", API)).toEqual(["claude-opus-4.8", "claude-sonnet-4.6", "claude-haiku-4.5"]);
    expect(modelsOf("claude-opus-4.8-fast", COPILOT)).toEqual(["claude-haiku-5.5"]);
  });

  it("says every cheaper model was retired when the chain runs out", () => {
    // Gemini 4 Argon → Gemini 3.8 Flash, which Copilot retired and nothing follows.
    expect(candidates.candidatesFor("gemini-4-argon", COPILOT)).toEqual({ models: [], allRetired: true });
    expect(candidates.candidatesFor("gemini-4-argon", { known: true, channel: "google-api" })).toEqual({ models: ["gemini-3.8-flash"], allRetired: false });
  });

  it("says nothing was retired when the model has no cheaper sibling at all", () => {
    expect(candidates.candidatesFor("claude-haiku-5.5", COPILOT)).toEqual({ models: [], allRetired: false });
  });

  it("changes nothing for a chain with no retirement", () => {
    expect(modelsOf("claude-fable-5.1", COPILOT)).toEqual(["claude-opus-5.5", "claude-sonnet-5.5", "claude-haiku-5.5"]);
  });

  it("takes a retirement from its date, never from the clock: the day before it is still offered", () => {
    const before = new ProfileCheaperModels(profiles, () => new Date("2027-03-31T23:00:00Z"));
    const on = new ProfileCheaperModels(profiles, () => new Date("2027-04-01T00:00:00Z"));
    // GPT-5.3 Codex → GPT-5.4 Nano (retired from the OpenAI API on 2027-04-01) → GPT-6 Luna.
    expect(modelsOf("gpt-5.3-codex", { known: true, channel: "openai-api" }, before)).toEqual(["gpt-5.4-nano", "gpt-6-luna"]);
    expect(modelsOf("gpt-5.3-codex", { known: true, channel: "openai-api" }, on)).toEqual(["gpt-6-luna"]);
  });

  it("filters nothing when the session's channel is unknown", () => {
    expect(modelsOf("claude-opus-4.8-fast", UNKNOWN)).toEqual(["claude-opus-4.8", "claude-sonnet-4.6", "claude-haiku-4.5"]);
  });
});
