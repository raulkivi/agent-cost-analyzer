// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { AssumptionsPopover } from "../../components/learn/AssumptionsPopover.js";
import { VendorPicker } from "../../components/learn/VendorPicker.js";
import type { SimulationModel } from "./use-simulation-model.js";

// Above Learn's turns: the model the scenario is simulated on, and the
// assumptions behind that vendor's simulation. Nothing until there is one.
export function SimulationBar({ simulation }: { simulation: SimulationModel }) {
  const { modelId, profile, profiles, pick } = simulation;
  if (modelId === undefined || profile === undefined) return null;
  return (
    <div className="learn-simulation-bar">
      <VendorPicker profiles={profiles} value={modelId} onChange={pick} />
      <AssumptionsPopover assumptions={profile.assumptions} />
    </div>
  );
}
