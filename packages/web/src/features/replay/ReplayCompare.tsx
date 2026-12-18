// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useCallback } from "react";
import { useApiClient } from "../../api-client/api-context.js";
import type { ReplayApi } from "../../api-client/api-client.js";
import { CompareModelsView } from "../../components/replay/CompareModelsView.js";
import { initialCompareModels } from "../../lib/replay-models.js";
import type { ReplayComparisonLoader } from "../../state/use-replay-comparison.js";
import type { ReplayController } from "./use-replay.js";

// In place of the turns table while Compare models is open (the session
// turns feature's `comparing` slot): one session's total on several models,
// asked of the provided API client.
export function ReplayCompare({ replay }: { replay: ReplayController }) {
  const api: ReplayApi = useApiClient();
  const loadComparison = useCallback<ReplayComparisonLoader>((sessionId, query, signal) => api.compareSessionReplay(sessionId, query, signal), [api]);
  const { session, profiles } = replay;
  if (!session) return null;
  return (
    <CompareModelsView
      sessionId={session.id}
      {...(session.providerId ? { providerId: session.providerId } : {})}
      profiles={profiles}
      initialModels={initialCompareModels({ replayModel: replay.model, sessionModel: session.model, profiles })}
      pricing={replay.pricing}
      onPricingChange={replay.setPricing}
      onModelsDropped={replay.noteRetiredInComparison}
      loadComparison={loadComparison}
    />
  );
}
