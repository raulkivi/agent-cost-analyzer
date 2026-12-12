// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { Tabs } from "../components/ui/Tabs.js";
import type { Layout } from "../lib/layout.js";
import type { CenterView } from "../routes/shell-view.js";
import type { CenterViewOption } from "./shell-layout.js";

export interface CenterViewSelectProps {
  // Prefix of the tab ids; CenterColumn gives the same one to the tabpanel it labels.
  idBase: string;
  layout: Layout;
  options: readonly CenterViewOption[];
  value: CenterView;
  onChange(view: CenterView): void;
}

// Analyze's view switch: a <select> at narrow widths (§3.5 Layout), tabs otherwise.
// Manual activation: a tab changes the route and can start a fetch, so arrow keys
// only move focus and Enter or Space selects.
export function CenterViewSelect({ idBase, layout, options, value, onChange }: CenterViewSelectProps) {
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
    <Tabs idBase={idBase} label="Center views" tabs={options} value={value} onChange={onChange} activation="manual" />
  );
}
