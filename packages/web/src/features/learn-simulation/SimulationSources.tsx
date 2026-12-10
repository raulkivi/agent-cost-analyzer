// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { SourcesFooter } from "../../components/learn/SourcesFooter.js";
import type { SimulationModel } from "./use-simulation-model.js";

// Below the turns table (the session turns feature's `footer` slot): where
// the simulated vendor's caching rules come from.
export function SimulationSources({ simulation }: { simulation: SimulationModel }) {
  const { profile } = simulation;
  if (profile === undefined) return null;
  return <SourcesFooter sources={profile.sources} oldestCheckedAt={profile.oldestCheckedAt} />;
}
