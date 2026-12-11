// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ComponentProps } from "react";
import type { AppHeader } from "../../components/AppHeader.js";
import { useColorMode } from "../../lib/use-color-mode.js";
import { useDensity } from "../../lib/use-density.js";
import { useConfigStatus, type ConfigStatusState } from "./use-config-status.js";

// The header props the settings supply: the config tag and its button, the
// retention threshold and the color theme switch.
export type SettingsHeaderProps = Pick<
  ComponentProps<typeof AppHeader>,
  "hasConfigWarnings" | "onConfigClick" | "minRetainedSessionLogsThreshold" | "onRetentionThresholdChange" | "colorMode" | "density"
>;

export interface Settings extends ConfigStatusState {
  header: SettingsHeaderProps;
}

export interface SettingsOptions {
  // Whether the host offers a color theme (the standalone app); where the
  // host owns the colors (the VS Code webview) the switch is absent.
  colorModeEnabled: boolean;
  // A failed call, for the shell's error line.
  onError(message: string): void;
}

// The settings surfaces the shell calls once: the config status with its
// banner, the retention threshold and the color theme. The host-only
// parts stay the shell's: it passes the fix-setting callback to the banner
// and decides which header pieces its product and host offer.
export function useSettings({ colorModeEnabled, onError }: SettingsOptions): Settings {
  const config = useConfigStatus(onError);
  const colorMode = useColorMode(colorModeEnabled);
  // Same host rule as the color theme: only the standalone app owns its look.
  const density = useDensity(colorModeEnabled);
  return {
    ...config,
    header: {
      hasConfigWarnings: config.warnings.length > 0,
      onConfigClick: config.showBanner,
      minRetainedSessionLogsThreshold: config.retentionThreshold,
      onRetentionThresholdChange: config.changeRetentionThreshold,
      colorMode: colorModeEnabled ? { preference: colorMode.preference, onChange: colorMode.setPreference } : undefined,
      density: colorModeEnabled ? { preference: density.preference, onChange: density.setPreference } : undefined,
    },
  };
}
