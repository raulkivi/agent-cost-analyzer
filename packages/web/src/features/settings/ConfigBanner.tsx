// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { ConfigWarningBanner } from "../../components/ConfigWarningBanner.js";
import type { Settings } from "./use-settings.js";

export interface ConfigBannerProps {
  settings: Pick<Settings, "warnings" | "bannerShown" | "dismissBanner">;
  // Opens a warning's setting in the host's settings UI: the shell's, because
  // only the host can, and passed only when the product offers the fixes.
  onFixSetting?: (settingId: string) => void;
}

// The configuration warnings, until dismissed or when none is left.
export function ConfigBanner({ settings, onFixSetting }: ConfigBannerProps) {
  if (!settings.bannerShown) return null;
  return <ConfigWarningBanner warnings={settings.warnings} onDismiss={settings.dismissBanner} onFixSetting={onFixSetting} />;
}
