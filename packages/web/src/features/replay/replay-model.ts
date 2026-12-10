// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { SessionReplay, VendorProfileSummary } from "@agent-cost-analyzer/domain";
import type { ReplayOptions, Route } from "../../routes/route.js";

// The pure rules between the route's replay options (route-grammar.md §2, §8)
// and the replay as the view shows it.

const DEFAULT_OPTIONS: ReplayOptions = { channel: "session-channel", compare: false };

// The options a route carries: a session route's, else the defaults.
export function replayOptionsOf(route: Route): ReplayOptions {
  return route.kind === "session" ? route.replay : DEFAULT_OPTIONS;
}

// The same route with some options changed; a null model is no model. A
// route that carries none is returned as it is.
export function withReplayOptions(route: Route, patch: { model?: string | null; channel?: ReplayOptions["channel"]; compare?: boolean }): Route {
  if (route.kind !== "session") return route;
  const model = patch.model === undefined ? route.replay.model : (patch.model ?? undefined);
  const replay: ReplayOptions = {
    ...(model === undefined ? {} : { model }),
    channel: patch.channel ?? route.replay.channel,
    compare: patch.compare ?? route.replay.compare,
  };
  return { ...route, replay };
}

// Replay Off: the model, the channel and the toggle dropped (§4.2).
export function withoutReplayOptions(route: Route): Route {
  return route.kind === "session" ? { ...route, replay: { ...DEFAULT_OPTIONS } } : route;
}

// The models a session can be replayed on: those a vendor profile simulates
// (the others are listed in the picker, disabled).
export function offeredReplayModels(profiles: readonly VendorProfileSummary[]): ReadonlySet<string> {
  return new Set(profiles.flatMap((profile) => profile.models.filter((model) => model.simulated).map((model) => model.modelId)));
}

// The replay vendor's display name, for "the Anthropic API's prices".
export function replayVendorName(replay: SessionReplay, profiles: readonly VendorProfileSummary[]): string {
  return profiles.find((profile) => profile.vendorId === replay.vendorId)?.displayName ?? replay.vendorId;
}
