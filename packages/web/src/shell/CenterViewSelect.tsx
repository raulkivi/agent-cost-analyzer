// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { SegmentedControl } from "../components/ui/SegmentedControl.js";
import type { Layout } from "../lib/layout.js";
import type { CenterView } from "../routes/shell-view.js";
import type { CenterViewOption } from "./shell-layout.js";

export interface CenterViewSelectProps {
  layout: Layout;
  options: readonly CenterViewOption[];
  value: CenterView;
  onChange(view: CenterView): void;
}

// Analyze's view switch: a <select> at narrow widths (§3.5 Layout), tabs otherwise.
export function CenterViewSelect({ layout, options, value, onChange }: CenterViewSelectProps) {
  return layout === "narrow" ? (
    <label className="view-select">
      <span className="text-muted">View</span>
      <select className="input" value={value} onChange={(event) => onChange(event.target.value as CenterView)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  ) : (
    <SegmentedControl name="center-view" options={options} value={value} onChange={onChange} className="center-view-seg" />
  );
}
