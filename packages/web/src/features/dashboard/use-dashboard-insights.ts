// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useCallback } from "react";
import type { InsightsApi } from "../../api-client/api-client.js";
import { insightsQueryFor, type DatasetLoad } from "../../components/insights/InsightsDashboard.js";
import { useCancellableLoad } from "../../lib/use-cancellable-load.js";
import type { DayRange } from "../../routes/route.js";

// The dataset for the route's range, over the provided client's getInsights.
// It does not load while the Projects editor shows (that route has no
// range); the load when the editor closes picks up the changed projects.
export function useDashboardInsights(api: InsightsApi, range: DayRange, now: Date, enabled: boolean): DatasetLoad {
  const load = useCallback(
    (signal: AbortSignal) => api.getInsights(insightsQueryFor(range, now), signal).then((dataset) => ({ dataset, range })),
    [api, range, now],
  );
  const { state, cancel, retry } = useCancellableLoad(load, enabled);
  // The answer for another range shows as loading until the new one comes,
  // so nothing reads the old range's rows as the new range's.
  if (state.kind !== "ready") return { state, cancel, retry };
  return { state: state.data.range === range ? { kind: "ready", data: state.data.dataset } : { kind: "loading" }, cancel, retry };
}
