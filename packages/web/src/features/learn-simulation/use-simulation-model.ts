// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useState } from "react";
import type { VendorProfileSummary } from "@agent-cost-analyzer/domain";
import { getViewStateStorage } from "../../state/current-view-state-storage.js";
import type { ViewStateStorage } from "../../state/view-state-storage.js";
import { resolveSimulationModel, simulationProfileOf } from "./learn-simulation-model.js";

// The view-state storage key for the person's explicit pick.
const SIMULATION_MODEL_KEY = "learnSimulationModel";

export interface SimulationModel {
  // The model the open scenario is replayed on; undefined while the product
  // has no simulation or the profiles have not loaded.
  modelId: string | undefined;
  profile: VendorProfileSummary | undefined;
  profiles: VendorProfileSummary[];
  pick(modelId: string): void;
}

export interface SimulationModelOptions {
  // features.vendorSimulation.
  enabled: boolean;
  // The vendor profiles: fetched by the shell, which shares them with the replay.
  profiles: VendorProfileSummary[];
  // The Analyze sessions, for the default model (D3).
  sessions: { model: string }[];
  storage?: ViewStateStorage;
}

// Step 13.7: the model Learn replays its scenarios on. The pick is kept
// between visits, and it is not in the route (route-grammar.md §8). The
// shell calls this hook before it loads the open scenario, because the model
// decides which copy of the scenario is loaded.
export function useSimulationModel({ enabled, profiles, sessions, storage = getViewStateStorage() }: SimulationModelOptions): SimulationModel {
  const [picked, setPicked] = useState<string | null>(() => {
    const stored = storage.get(SIMULATION_MODEL_KEY);
    return typeof stored === "string" ? stored : null;
  });
  const modelId = resolveSimulationModel({ enabled, profiles, picked, sessions });
  return {
    modelId,
    profile: simulationProfileOf(profiles, modelId),
    profiles,
    pick: (next) => {
      setPicked(next);
      storage.set(SIMULATION_MODEL_KEY, next);
    },
  };
}
