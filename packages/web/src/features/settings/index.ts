// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// The settings feature's public entry: the only module of this folder that
// the shell imports (features/import-rule.test.ts). The hook the shell calls
// once, the banner, and the allowance the header shows.
export { useSettings, type Settings, type SettingsHeaderProps, type SettingsOptions } from "./use-settings.js";
export { ConfigBanner, type ConfigBannerProps } from "./ConfigBanner.js";
export { SettingsAllowance } from "./SettingsAllowance.js";
