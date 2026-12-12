// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// What the shell composes for the settings (Ledger v2 phase 3, task 3.8): the
// feature's hook, the header with the pieces it supplies, and the banner. For
// the feature mounts of the baseline and the other tests; App.tsx does the
// same for real. The brand, the server status and the Connect an agent
// button stand in for what the shell owns.
import { useState } from "react";
import { AppHeader } from "../components/AppHeader.js";
import { ConnectAgent } from "../components/mcp-setup/ConnectAgent.js";
import { ConfigBanner, SettingsAllowance, useSettings } from "../features/settings/index.js";
import type { Mode } from "../routes/shell-view.js";

export function SettingsInShell({ onFixSetting, onError = () => undefined }: { onFixSetting?: (settingId: string) => void; onError?: (message: string) => void }) {
  const [mode, setMode] = useState<Mode>("learn");
  const settings = useSettings({ colorModeEnabled: true, onError });
  return (
    <>
      <AppHeader
        mode={mode}
        onModeChange={setMode}
        {...settings.header}
        displayName="Agent Cost Analyzer"
        allowance={mode === "analyze" ? <SettingsAllowance narrow={false} /> : undefined}
        connectAgent={<ConnectAgent />}
        server={{ kind: "reported", status: "ok", version: "0.1.0" }}
      />
      <ConfigBanner settings={settings} onFixSetting={onFixSetting} />
    </>
  );
}
