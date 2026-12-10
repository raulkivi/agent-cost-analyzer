// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useState } from "react";
import type { SessionReplay } from "@agent-cost-analyzer/domain";
import type { ReplayPricingRequest } from "../api-client/replay.js";
import { replayUnavailableReason } from "../lib/replay-models.js";
import { useSessionReplay, type ReplayLoader, type SessionReplayLoad } from "./use-session-replay.js";

// Phase 14 step 14.7: the open Analyze session's replay as the App shows it
// (plan §3): the Replay on model, the price channel shared by the strip, the
// summary panel and Compare models, and which of those is open. Controlled
// since task 3.6: the model, the channel and the Compare models toggle are
// the route's (route-grammar.md §8), so the caller owns them and this hook
// reports each choice instead of keeping it. Only the summary panel's
// disclosure stays here, per session.

export interface AnalyzeReplaySession {
  id: string;
  providerId?: string;
}

// What the caller owns.
export interface ReplayViewOptions {
  model: string | null;
  pricing: ReplayPricingRequest;
  compareOpen: boolean;
}

export interface AnalyzeReplay extends ReplayViewOptions {
  summaryOpen: boolean;
  load: SessionReplayLoad;
  // The ready replay, if any.
  replay?: SessionReplay;
  // Why this session can't be replayed (D1), if it can't.
  unavailableReason?: string;
  setModel(model: string | null): void;
  setPricing(pricing: ReplayPricingRequest): void;
  setSummaryOpen(open: boolean): void;
  setCompareOpen(open: boolean): void;
}

export function useAnalyzeReplay({
  session,
  enabled,
  options,
  onOptionsChange,
  load,
}: {
  session: AnalyzeReplaySession | null;
  // features.sessionReplay, in Analyze mode.
  enabled: boolean;
  options: ReplayViewOptions;
  onOptionsChange(patch: Partial<ReplayViewOptions>): void;
  load?: ReplayLoader;
}): AnalyzeReplay {
  const key = session ? JSON.stringify([session.providerId ?? null, session.id]) : null;
  const [summary, setSummary] = useState<{ key: string | null; open: boolean }>({ key, open: false });
  // A disclosure stored for another session is that session's: this one starts closed.
  const summaryOpen = summary.key === key && summary.open;

  const unavailableReason = session ? replayUnavailableReason(session.providerId) : undefined;
  const active = enabled && session !== null && unavailableReason === undefined;
  const replayLoad = useSessionReplay({
    sessionId: session?.id ?? "",
    ...(session?.providerId ? { providerId: session.providerId } : {}),
    model: active ? options.model : null,
    pricing: options.pricing,
    ...(load ? { load } : {}),
  });

  return {
    ...options,
    summaryOpen,
    load: replayLoad,
    ...(replayLoad.replay ? { replay: replayLoad.replay } : {}),
    ...(unavailableReason ? { unavailableReason } : {}),
    setModel: (model) => onOptionsChange({ model }),
    setPricing: (pricing) => onOptionsChange({ pricing }),
    setSummaryOpen: (open) => setSummary({ key, open }),
    setCompareOpen: (compareOpen) => onOptionsChange({ compareOpen }),
  };
}
