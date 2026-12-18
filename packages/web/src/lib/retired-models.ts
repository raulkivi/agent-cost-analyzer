// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { CHANNEL, type VendorProfileSummary } from "@agent-cost-analyzer/domain";

// The summaries list a model with the retirements already in effect, per
// channel, so a model GitHub retired from Copilot is still known (a past
// session on it replays) but is no longer a choice there.

// The profiles without the models retired on `channel`; a vendor with none
// left goes too. `keepModelIds` stay (the session's own model). With no
// channel nothing is dropped. The list is returned as it is when nothing goes.
export function withoutRetired(
  profiles: VendorProfileSummary[],
  channel: string | undefined,
  keepModelIds: readonly string[] = [],
): VendorProfileSummary[] {
  if (channel === undefined) return profiles;
  const retired = (modelId: string, retirements: VendorProfileSummary["models"][number]["retirements"]): boolean =>
    !keepModelIds.includes(modelId) && (retirements?.some((entry) => entry.channel === channel) ?? false);
  if (!profiles.some((profile) => profile.models.some((model) => retired(model.modelId, model.retirements)))) return profiles;
  return profiles
    .map((profile) => ({ ...profile, models: profile.models.filter((model) => !retired(model.modelId, model.retirements)) }))
    .filter((profile) => profile.models.length > 0);
}

// The channel a session's replay is priced in by default: Copilot for a VS
// Code session. A session of another provider ran on a vendor's API, which
// retires nothing yet; the server still refuses a retired target whatever
// price channel the user picks.
export function replayPickerChannel(providerId: string | undefined): string | undefined {
  return providerId === "vscode" ? CHANNEL.githubCopilot : undefined;
}
