// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useCallback } from "react";
import type { VendorProfileSummary } from "@agent-cost-analyzer/domain";
import { useApiClient } from "../../api-client/api-context.js";
import type { ScenarioComparisonApi } from "../../api-client/api-client.js";
import { getViewStateStorage } from "../../state/current-view-state-storage.js";
import { useExtraVendorModels } from "../../state/use-extra-vendor-models.js";
import { useScenarioComparison, type ComparisonLoad, type ScenarioComparer } from "../../state/use-scenario-comparison.js";
import type { ViewStateStorage } from "../../state/view-state-storage.js";
import { comparisonModelIds } from "./learn-simulation-model.js";

export interface VendorComparison {
  load: ComparisonLoad;
  profiles: VendorProfileSummary[];
  // The models added in the Vendors tab, kept between visits (D11).
  extraModelIds: string[];
  add(modelId: string): void;
  remove(modelId: string): void;
}

export interface VendorComparisonOptions {
  // features.vendorSimulation.
  enabled: boolean;
  // The open scenario when it is simulated, else null: nothing is asked for.
  scenarioId: string | null;
  profiles: VendorProfileSummary[];
  storage?: ViewStateStorage;
}

// Step 13.8: the open scenario on each vendor's default model and the models
// added in the Vendors tab, asked of the provided API client. The shell
// calls this hook, so the added models outlive a switch of view.
export function useVendorComparison({ enabled, scenarioId, profiles, storage = getViewStateStorage() }: VendorComparisonOptions): VendorComparison {
  const api: ScenarioComparisonApi = useApiClient();
  const compare = useCallback<ScenarioComparer>((id, modelIds) => api.compareScenario(id, modelIds), [api]);
  const extras = useExtraVendorModels(storage);
  const load = useScenarioComparison(scenarioId, enabled, comparisonModelIds(profiles, extras.modelIds), compare);
  return { load, profiles, extraModelIds: extras.modelIds, add: extras.add, remove: extras.remove };
}
