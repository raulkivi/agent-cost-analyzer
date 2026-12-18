// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { CHANNEL, vendorApiChannel, type VendorProfileSummary } from "@agent-cost-analyzer/domain";
import type { ReplayChannel } from "../routes/route.js";

// The summaries list a model with the retirements already in effect, per
// channel, so a model its vendor retired on a channel is still known (a past
// session on it replays) but is no longer a choice there.

// The price channel a model is priced in: one for all (Learn's Copilot), or
// by the model's vendor (a replay on a vendor's own API). None drops nothing.
export type ChannelOf = string | undefined | ((vendorId: string) => string | undefined);

const channelOfVendor = (channelOf: ChannelOf, vendorId: string): string | undefined =>
  typeof channelOf === "function" ? channelOf(vendorId) : channelOf;

type Retirements = VendorProfileSummary["models"][number]["retirements"];

// The profiles without the models retired on their channel; a vendor with
// none left goes too. `keepModelIds` stay (the session's own model). The list
// is returned as it is when nothing goes.
export function withoutRetired(profiles: VendorProfileSummary[], channelOf: ChannelOf, keepModelIds: readonly string[] = []): VendorProfileSummary[] {
  const retired = (vendorId: string, modelId: string, retirements: Retirements): boolean => {
    const channel = channelOfVendor(channelOf, vendorId);
    return channel !== undefined && !keepModelIds.includes(modelId) && (retirements?.some((entry) => entry.channel === channel) ?? false);
  };
  if (!profiles.some((profile) => profile.models.some((model) => retired(profile.vendorId, model.modelId, model.retirements)))) return profiles;
  return profiles
    .map((profile) => ({ ...profile, models: profile.models.filter((model) => !retired(profile.vendorId, model.modelId, model.retirements)) }))
    .filter((profile) => profile.models.length > 0);
}

// The channel a replay target is priced in, as the server's replayChannel
// has it: Copilot for Copilot's prices, a Copilot (VS Code) session's own
// channel included; else the target vendor's own API (a Claude Code session
// replayed on GPT is priced at OpenAI's API price).
export function replayChannelFor(providerId: string | undefined, pricing: ReplayChannel): (vendorId: string) => string | undefined {
  if (pricing === "copilot" || (pricing === "session-channel" && providerId === "vscode")) return () => CHANNEL.githubCopilot;
  return vendorApiChannel;
}

export interface ModelRetirement {
  displayName: string;
  channel: string;
  retiredOn: string;
}

// The retirement that keeps a model off its channel, if there is one.
export function retirementOf(profiles: readonly VendorProfileSummary[], modelId: string, channelOf: ChannelOf): ModelRetirement | undefined {
  for (const profile of profiles) {
    const model = profile.models.find((candidate) => candidate.modelId === modelId);
    if (model === undefined) continue;
    const channel = channelOfVendor(channelOf, profile.vendorId);
    const entry = channel === undefined ? undefined : model.retirements?.find((candidate) => candidate.channel === channel);
    return entry === undefined ? undefined : { displayName: model.displayName, channel: entry.channel, retiredOn: entry.retiredOn };
  }
  return undefined;
}
