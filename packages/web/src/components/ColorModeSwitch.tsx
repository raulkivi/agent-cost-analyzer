// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { parseThemePreference, type ThemePreference } from "../lib/theme-mode.js";

// A select named "Color theme", not a segmented control: five segments do not
// fit the Display panel's width. It lives in that panel, so it carries a
// visible caption; the aria-label keeps the name stable.
const OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "paper", label: "Paper" },
  { value: "contrast", label: "High contrast" },
];

interface ColorModeSwitchProps {
  preference: ThemePreference;
  onChange: (preference: ThemePreference) => void;
}

export function ColorModeSwitch({ preference, onChange }: ColorModeSwitchProps) {
  return (
    <label className="display-menu-field">
      <span className="display-menu-label">Color theme</span>
      <select
        aria-label="Color theme"
        className="input"
        value={preference}
        onChange={(event) => onChange(parseThemePreference(event.target.value))}
      >
        {OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
