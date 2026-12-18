// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { VendorProfileSummary } from "@agent-cost-analyzer/domain";
import { makeVendorProfile } from "../test-support/replay-fixture.js";
import { replayChannelFor, retirementOf, withoutRetired } from "./retired-models.js";

const COPILOT = "github-copilot";

function profiles(): VendorProfileSummary[] {
  const anthropic = makeVendorProfile("anthropic", "Anthropic", [
    ["claude-sonnet-5.5", true],
    ["claude-fable-5", true],
  ]);
  const google = makeVendorProfile("google", "Google", [["gemini-4-argon", true]]);
  const retirements = [{ channel: COPILOT, retiredOn: "2026-12-14" }];
  const retire = (profile: VendorProfileSummary, modelId: string): VendorProfileSummary => ({
    ...profile,
    models: profile.models.map((model) => (model.modelId === modelId ? { ...model, retirements } : model)),
  });
  return [retire(anthropic, "claude-fable-5"), retire(google, "gemini-4-argon")];
}

const idsOf = (list: VendorProfileSummary[]) => list.flatMap((profile) => profile.models.map((model) => model.modelId));

describe("withoutRetired", () => {
  it("drops the models retired on the channel, and a vendor left with none", () => {
    const kept = withoutRetired(profiles(), COPILOT);
    expect(idsOf(kept)).toEqual(["claude-sonnet-5.5"]);
    expect(kept.map((profile) => profile.vendorId)).toEqual(["anthropic"]);
  });

  it("drops nothing on a channel that retired none of them, or when there is no channel", () => {
    expect(idsOf(withoutRetired(profiles(), "anthropic-api"))).toEqual(["claude-sonnet-5.5", "claude-fable-5", "gemini-4-argon"]);
    expect(idsOf(withoutRetired(profiles(), undefined))).toEqual(["claude-sonnet-5.5", "claude-fable-5", "gemini-4-argon"]);
  });

  it("keeps the models named, such as the session's own", () => {
    expect(idsOf(withoutRetired(profiles(), COPILOT, ["claude-fable-5"]))).toEqual(["claude-sonnet-5.5", "claude-fable-5"]);
  });

  it("returns the same list when nothing is dropped", () => {
    const list = makeVendorProfile("anthropic", "Anthropic", [["claude-sonnet-5.5", true]]);
    expect(withoutRetired([list], COPILOT)[0]).toBe(list);
  });
});

describe("withoutRetired with a channel per vendor", () => {
  const withApiRetirement = (): VendorProfileSummary[] => {
    const google = makeVendorProfile("google", "Google", [["gemini-4-argon", true], ["gemini-4-carbon", true]]);
    return [{ ...google, models: google.models.map((model) => (model.modelId === "gemini-4-argon" ? { ...model, retirements: [{ channel: "google-api", retiredOn: "2026-12-15" }] } : model)) }];
  };

  it("asks the function for each vendor's channel", () => {
    const kept = withoutRetired(withApiRetirement(), (vendorId) => (vendorId === "google" ? "google-api" : undefined));
    expect(idsOf(kept)).toEqual(["gemini-4-carbon"]);
  });

  it("drops nothing for a vendor the function gives no channel", () => {
    expect(idsOf(withoutRetired(withApiRetirement(), () => undefined))).toEqual(["gemini-4-argon", "gemini-4-carbon"]);
  });
});

describe("replayChannelFor: the price channel a replay target is priced in, as the server's replayChannel", () => {
  it("is Copilot for a VS Code session on its own channel, whatever the vendor", () => {
    expect(replayChannelFor("vscode", "session-channel")("anthropic")).toBe(COPILOT);
    expect(replayChannelFor("vscode", "session-channel")("google")).toBe(COPILOT);
  });

  it("is the target vendor's own API for any other session on its own channel", () => {
    expect(replayChannelFor("claude-code", "session-channel")("anthropic")).toBe("anthropic-api");
    expect(replayChannelFor("claude-code", "session-channel")("openai")).toBe("openai-api");
    expect(replayChannelFor(undefined, "session-channel")("google")).toBe("google-api");
  });

  it("follows the prices the user picked: Copilot for one, the vendor's API for the other", () => {
    expect(replayChannelFor("claude-code", "copilot")("anthropic")).toBe(COPILOT);
    expect(replayChannelFor("vscode", "api")("anthropic")).toBe("anthropic-api");
    expect(replayChannelFor("vscode", "api")("openai")).toBe("openai-api");
  });

  it("has none for a vendor with no API channel of its own", () => {
    expect(replayChannelFor("claude-code", "session-channel")("microsoft")).toBeUndefined();
    expect(replayChannelFor("claude-code", "api")("microsoft")).toBeUndefined();
  });
});

describe("retirementOf", () => {
  it("names the model, channel and date of a retirement on the model's channel", () => {
    const channelOf = replayChannelFor("claude-code", "copilot");
    expect(retirementOf(profiles(), "claude-fable-5", channelOf)).toEqual({ displayName: "claude-fable-5", channel: COPILOT, retiredOn: "2026-12-14" });
  });

  it("is undefined for a model retired elsewhere only, or not at all", () => {
    expect(retirementOf(profiles(), "claude-fable-5", replayChannelFor("claude-code", "api"))).toBeUndefined();
    expect(retirementOf(profiles(), "claude-sonnet-5.5", replayChannelFor("claude-code", "copilot"))).toBeUndefined();
    expect(retirementOf(profiles(), "no-such-model", replayChannelFor("claude-code", "copilot"))).toBeUndefined();
  });
});
