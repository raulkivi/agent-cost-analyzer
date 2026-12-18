// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { VendorProfileSummary } from "@agent-cost-analyzer/domain";
import { makeVendorProfile } from "../test-support/replay-fixture.js";
import { replayPickerChannel, withoutRetired } from "./retired-models.js";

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

describe("replayPickerChannel", () => {
  it("is Copilot for a VS Code session, whose replay is priced there, and none for the others", () => {
    expect(replayPickerChannel("vscode")).toBe(COPILOT);
    expect(replayPickerChannel("claude-code")).toBeUndefined();
    expect(replayPickerChannel(undefined)).toBeUndefined();
  });
});
