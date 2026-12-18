// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useCallback, useEffect, useMemo, useState } from "react";
import { channelLabel, type Session, type SessionReplay, type VendorProfileSummary } from "@agent-cost-analyzer/domain";
import { useApiClient } from "../../api-client/api-context.js";
import type { ReplayApi } from "../../api-client/api-client.js";
import type { RouteControl } from "../../routes/use-route.js";
import { useAnalyzeReplay, type AnalyzeReplay, type ReplayViewOptions } from "../../state/use-analyze-replay.js";
import type { ReplayLoader } from "../../state/use-session-replay.js";
import { profileModelIdFor } from "../../lib/replay-models.js";
import { replayChannelFor, retirementOf, withoutRetired, type ModelRetirement } from "../../lib/retired-models.js";
import { offeredReplayModels, replayOptionsOf, withReplayOptions, withoutReplayOptions } from "./replay-model.js";

export interface UseReplayOptions {
  // The shell's route control: the shell calls this hook above the route
  // provider, so it hands the control in.
  control: Pick<RouteControl, "route" | "navigate" | "correct">;
  // The route's open session, once loaded.
  session: Session | null;
  // features.sessionReplay, in Analyze mode.
  enabled: boolean;
  // The vendor profiles behind the picker: fetched by the shell, which
  // shares them with Learn.
  profiles: VendorProfileSummary[];
}

// What the shell hands to the replay's slot components.
export interface ReplayController extends AnalyzeReplay {
  session: Session | null;
  profiles: VendorProfileSummary[];
  // Whether the replay's parts show: Analyze, a product with replay, a session.
  shown: boolean;
  // Compare models replaces the turns table.
  compareShown: boolean;
  // The ready replay while the replay shows.
  ready?: SessionReplay;
  // What the turns table adds its Simulated columns for: the ready replay,
  // except while Compare models is open.
  tableReplay?: SessionReplay;
  // Why a model the user had chosen is gone: its vendor retired it on the
  // price channel now selected. Shown beside the picker until a model is
  // picked again or another session opens.
  retiredNote?: string;
  // A comparison dropped these models, retired on the selected prices.
  noteRetiredInComparison(modelIds: readonly string[]): void;
}

const retiredText = (retirement: ModelRetirement, outcome: string): string =>
  `${retirement.displayName} was retired from ${channelLabel(retirement.channel)} on ${retirement.retiredOn}, so ${outcome}.`;

// The open session's replay: its model, price channel and Compare models
// toggle in the route (a change is a replace, route-grammar.md §7), its
// replay fetched through the provided API client. A model no vendor profile
// offers, or a session whose provider cannot be replayed, is Replay Off:
// the options are dropped from the route (§4.2) by a guarded correction, and
// until that lands the render already reads Off, so no request names the
// model. Until the profiles are loaded nothing can be told, so a model waits.
export function useReplay({ control, session, enabled, profiles: allProfiles }: UseReplayOptions): ReplayController {
  const { route, navigate, correct } = control;
  const api: ReplayApi = useApiClient();
  const load = useCallback<ReplayLoader>((sessionId, query, signal) => api.getSessionReplay(sessionId, query, signal), [api]);
  const written = replayOptionsOf(route);
  // A model retired on the price channel the replay is priced in (the one
  // selected, else the session's) is no choice, except the session's own,
  // which stays so its replay and self-check can be read.
  const providerId = session?.providerId;
  const { profiles, channelOf, retiredPick } = useMemo(() => {
    const own = session ? profileModelIdFor(session.model, allProfiles) : undefined;
    const channelOf = replayChannelFor(providerId, written.channel);
    const retiredPick = written.model === undefined || written.model === own ? undefined : retirementOf(allProfiles, written.model, channelOf);
    return { profiles: withoutRetired(allProfiles, channelOf, own === undefined ? [] : [own]), channelOf, retiredPick };
  }, [allProfiles, session, providerId, written.channel, written.model]);
  const offered = useMemo(() => offeredReplayModels(profiles), [profiles]);
  const unoffered = written.model !== undefined && profiles.length > 0 && !offered.has(written.model) && retiredPick === undefined;
  // Kept with the session it belongs to, so another session never shows it.
  const [noted, setNoted] = useState<{ sessionId: string; text: string } | undefined>(undefined);
  const sessionId = session?.id;
  const setRetiredNote = useCallback((text: string | undefined) => setNoted(text === undefined || sessionId === undefined ? undefined : { sessionId, text }), [sessionId]);
  const retiredNote = noted !== undefined && noted.sessionId === sessionId ? noted.text : undefined;
  const model = written.model !== undefined && offered.has(written.model) ? written.model : null;

  const replay = useAnalyzeReplay({
    session: session ? { id: session.id, ...(session.providerId ? { providerId: session.providerId } : {}) } : null,
    enabled: enabled && session !== null,
    options: { model, pricing: written.channel, compareOpen: written.compare },
    onOptionsChange: (patch: Partial<ReplayViewOptions>) =>
      navigate(
        withReplayOptions(route, {
          ...("model" in patch ? { model: patch.model ?? null } : {}),
          ...(patch.pricing === undefined ? {} : { channel: patch.pricing }),
          ...(patch.compareOpen === undefined ? {} : { compare: patch.compareOpen }),
        }),
        "replace",
      ),
    load,
  });

  const shown = enabled && session !== null;
  const hasOptions = written.model !== undefined || written.channel !== "session-channel" || written.compare;
  const unavailable = shown && replay.unavailableReason !== undefined;
  useEffect(() => {
    if (shown && hasOptions && (unoffered || unavailable)) correct(withoutReplayOptions(route));
  }, [shown, hasOptions, unoffered, unavailable, route, correct]);

  // A retired pick drops the model alone: the user's price and Compare
  // choices stay, and the note says why the picker went back to Off.
  useEffect(() => {
    if (!shown || retiredPick === undefined) return;
    setRetiredNote(retiredText(retiredPick, "Replay on is back to Off (measured only)"));
    correct(withReplayOptions(route, { model: null }));
  }, [shown, retiredPick, route, correct, setRetiredNote]);
  useEffect(() => {
    if (written.model !== undefined && retiredPick === undefined) setRetiredNote(undefined);
  }, [written.model, retiredPick, setRetiredNote]);
  const noteRetiredInComparison = useCallback(
    (modelIds: readonly string[]) => {
      const notes = modelIds.flatMap((id) => {
        const retirement = retirementOf(allProfiles, id, channelOf);
        return retirement === undefined ? [] : [retiredText(retirement, "it was removed from the comparison")];
      });
      if (notes.length > 0) setRetiredNote(notes.join(" "));
    },
    [allProfiles, channelOf, setRetiredNote],
  );

  const compareShown = shown && !unavailable && written.compare;
  const ready = shown ? replay.replay : undefined;
  return {
    ...replay,
    compareOpen: compareShown,
    session,
    profiles,
    shown,
    compareShown,
    noteRetiredInComparison,
    ...(retiredNote ? { retiredNote } : {}),
    ...(ready ? { ready } : {}),
    ...(ready && !compareShown ? { tableReplay: ready } : {}),
  };
}
