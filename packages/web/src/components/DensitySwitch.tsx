// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { DensityPreference } from "../lib/density.js";
import { SegmentedControl } from "./ui/SegmentedControl.js";

const OPTIONS = [
  { value: "dense", label: "Dense" },
  { value: "comfortable", label: "Comfortable" },
] as const;

interface DensitySwitchProps {
  preference: DensityPreference;
  onChange: (preference: DensityPreference) => void;
}

export function DensitySwitch({ preference, onChange }: DensitySwitchProps) {
  return <SegmentedControl name="density" label="Density" options={OPTIONS} value={preference} onChange={onChange} />;
}
