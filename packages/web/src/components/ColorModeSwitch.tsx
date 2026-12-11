// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { parseThemePreference, type ThemePreference } from "../lib/theme-mode.js";

// A select named "Color theme", not a segmented control: five segments do not
// fit the header at 1440px, and a visible caption would cost the status text its
// room there. Self-contained, so it can move into another panel by
// changing only where it is rendered.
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
    <span className="nav-field nav-field--theme">
      <select
        aria-label="Color theme"
        title="Color theme"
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
    </span>
  );
}
