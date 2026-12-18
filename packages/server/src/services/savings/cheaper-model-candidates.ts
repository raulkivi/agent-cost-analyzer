// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { modelRetirementOn, type VendorProfile } from "@agent-cost-analyzer/domain";
import type { ChannelResolution } from "../cost-attribution/channel-resolver.js";
import { ReplayModelResolver } from "../session-replay/replay-model-resolver.js";
import { MAX_CHEAPER_MODELS, type CheaperModelCandidates, type CheaperModelsFound } from "./detectors/cheaper-model-detector.js";

// Phase 16 SR8 (D5): the vendor profile's own word on what is cheaper. Each
// model may name a cheaper sibling; the chain from the session's model is the
// candidate list, so no model of another vendor and no price is guessed. A
// sibling that would not really cost less shows up in the replay (its
// simulated cost is not lower) and is left out of the report there.
// A sibling its vendor retired on the session's price channel by today is
// skipped (the replay would refuse it); the walk goes on to the next one.
export class ProfileCheaperModels implements CheaperModelCandidates {
  private readonly resolver: ReplayModelResolver;

  // `now` is injected, as in the replay: this never reads the clock itself.
  constructor(
    profiles: readonly VendorProfile[],
    private readonly now: () => Date = () => new Date(),
  ) {
    this.resolver = new ReplayModelResolver(profiles);
  }

  candidatesFor(model: string, channel: ChannelResolution): CheaperModelsFound {
    const today = this.now().toISOString().slice(0, 10);
    const models: string[] = [];
    const seen = new Set<string>();
    let skippedRetired = false;
    let current = this.resolver.findModel(model);
    while (current !== undefined && models.length < MAX_CHEAPER_MODELS) {
      seen.add(current.model.modelId.toLowerCase());
      const siblingId = current.model.cheaperSiblingId;
      if (siblingId === undefined || seen.has(siblingId.toLowerCase())) break;
      // Same vendor: the sibling is looked up in the model's own profile.
      const sibling = current.profile.models.find((candidate) => candidate.modelId.toLowerCase() === siblingId.toLowerCase());
      if (sibling === undefined) break;
      if (channel.known && modelRetirementOn(sibling, channel.channel, today) !== undefined) skippedRetired = true;
      else models.push(sibling.modelId);
      current = { profile: current.profile, model: sibling };
    }
    return { models, allRetired: models.length === 0 && skippedRetired };
  }
}
