// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { CHANNEL, type VendorProfileSummary } from "@agent-cost-analyzer/domain";
import { defaultSimulatedModel } from "../../lib/default-simulated-model.js";
import { withoutRetired } from "../../lib/retired-models.js";

// The pure rules of Learn's vendor simulation: which model a scenario is
// replayed on, and which models the Vendors tab compares.

// Learn prices every model from GitHub's Copilot table, so a model Copilot
// retired is no longer a choice in its picker, its vendors panel or its
// "How vendors differ" card (the Anthropic API may still serve it).
export function learnProfilesOf(profiles: VendorProfileSummary[]): VendorProfileSummary[] {
  return withoutRetired(profiles, CHANNEL.githubCopilot);
}

// The models a profile simulates (the others are listed, disabled).
export function simulatedModelIdsOf(profiles: readonly VendorProfileSummary[]): ReadonlySet<string> {
  return new Set(profiles.flatMap((profile) => profile.models.filter((model) => model.simulated).map((model) => model.modelId)));
}

// The model the scenario is replayed on: the person's pick when a profile
// simulates it, else the default (D3: the one the recent sessions used most).
// Nothing while the product has no simulation or the profiles have not loaded.
export function resolveSimulationModel({
  enabled,
  profiles,
  picked,
  sessions,
}: {
  enabled: boolean;
  profiles: VendorProfileSummary[];
  picked: string | null;
  sessions: { model: string }[];
}): string | undefined {
  if (!enabled || profiles.length === 0) return undefined;
  return picked !== null && simulatedModelIdsOf(profiles).has(picked) ? picked : defaultSimulatedModel(sessions, profiles);
}

export function simulationProfileOf(profiles: readonly VendorProfileSummary[], modelId: string | undefined): VendorProfileSummary | undefined {
  return profiles.find((profile) => profile.models.some((model) => model.modelId === modelId));
}

// Step 13.8: the scenario on each vendor's default model, plus the models
// added in the Vendors tab. No added models means the server's own default.
export function comparisonModelIds(profiles: readonly VendorProfileSummary[], extraModelIds: readonly string[]): string[] | undefined {
  if (extraModelIds.length === 0) return undefined;
  const simulated = simulatedModelIdsOf(profiles);
  const defaults = profiles.filter((profile) => simulated.has(profile.defaultModelId)).map((profile) => profile.defaultModelId);
  return [...defaults, ...extraModelIds];
}
