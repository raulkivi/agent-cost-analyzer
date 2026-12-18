// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadScenarioScripts } from "../../data-sources/learn-scripts/loader.js";
import { loadVendorProfiles } from "../../data-sources/vendor-profiles/loader.js";
import { simulateScenario } from "./simulate-scenario.js";

const profiles = loadVendorProfiles(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../fixtures/vendor-profiles",
  ),
);
const anthropic = profiles.find((p) => p.vendorId === "anthropic")!;
const script = loadScenarioScripts().find(
  (s) => s.id === "cascading-model-switch-then-ttl-lapse",
)!;

describe("cascading-model-switch-then-ttl-lapse", () => {
  const session = simulateScenario(script, {
    profile: anthropic,
    modelId: "claude-sonnet-5.5",
    harness: "vscode-local",
    harnessCacheDefaults: false,
  });
  const models = session.turns.map((t) => t.usage.model);

  it("asks for the more capable model in turn 3", () => {
    expect(script.steps[2]!.events).toEqual([
      { type: "model-switch", toRole: "primary" },
    ]);
  });

  it("runs turns 1-2 on the cheaper model and turns 3-6 on the primary", () => {
    expect(models).toEqual([
      "claude-haiku-5.5",
      "claude-haiku-5.5",
      "claude-sonnet-5.5",
      "claude-sonnet-5.5",
      "claude-sonnet-5.5",
      "claude-sonnet-5.5",
    ]);
  });
});
