// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ProductFeatures } from "@agent-cost-analyzer/domain";
import type { HostCapabilities } from "../host/host-capabilities.js";

// What only the host can do, as plain callbacks: each component gets only
// the callback it needs (ISP), and an affordance shows only when the
// product offers it and the host can do it.
export interface HostActions {
  // Opens a warning's setting in the host's settings UI.
  fixSetting?: (settingId: string) => void;
  // Opens a system prompt in an editor.
  openPromptInEditor?: (text: string) => void;
}

export function hostActionsFor(features: ProductFeatures, host: HostCapabilities, onError: (message: string) => void): HostActions {
  const { openSetting, openTextDocument } = host;
  return {
    fixSetting:
      features.settingFixes && openSetting
        ? (settingId) => {
            openSetting(settingId).catch((error: Error) => onError(error.message));
          }
        : undefined,
    openPromptInEditor:
      features.openInEditor && openTextDocument
        ? (text) => {
            openTextDocument(text, "plaintext").catch((error: Error) => onError(error.message));
          }
        : undefined,
  };
}
