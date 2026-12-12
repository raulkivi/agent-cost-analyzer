// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { AppHeader } from "../components/AppHeader.js";
import { ConnectAgent } from "../components/mcp-setup/ConnectAgent.js";
import { serverStatusOf } from "../lib/server-status.js";
import type { Layout } from "../lib/layout.js";
import type { Mode } from "../routes/shell-view.js";
import { ConfigBanner, SettingsAllowance, type Settings } from "../features/settings/index.js";
import type { ShellBootstrap } from "./use-shell-bootstrap.js";

export interface ShellHeaderProps {
  shell: Pick<ShellBootstrap, "route" | "nav" | "notice" | "logProviders" | "productProfile" | "profileSettled" | "features" | "health" | "healthFailed">;
  layout: Layout;
  settings: Settings;
  // The shell's error line.
  fetchError: string | null;
  // Show the header's own Back button (the host has no browser Back).
  backControl: boolean;
  // Whether the host offers Connect an agent.
  connectAgent: boolean;
  onModeChange(next: Mode): void;
  onFixSetting?: (settingId: string) => void;
}

// The header, the error and notice lines under it, and the config banner.
export function ShellHeader({ shell, layout, settings, fetchError, backControl, connectAgent, onModeChange, onFixSetting }: ShellHeaderProps) {
  const { route, nav, notice, logProviders, productProfile, profileSettled, features, health, healthFailed } = shell;
  const { mode } = nav.view;

  // The header's choice: the route names the provider (a push), and the
  // server switches to it, as it always did, even to the one already active.
  function handleProviderChange(id: string): void {
    nav.changeProvider(id);
    logProviders.choose(id);
  }

  return (
    <>
      <AppHeader
        mode={mode}
        onModeChange={onModeChange}
        {...settings.header}
        providers={logProviders.providers}
        activeProviderId={logProviders.activeProviderId}
        onProviderChange={handleProviderChange}
        displayName={productProfile?.displayName}
        providerSelect={features.providerSelect}
        profilePending={!profileSettled}
        allowance={features.monthlyAllowance && mode === "analyze" ? <SettingsAllowance narrow={layout === "narrow"} /> : undefined}
        back={backControl ? { enabled: route.canGoBack, onBack: route.back } : undefined}
        connectAgent={connectAgent ? <ConnectAgent /> : undefined}
        server={serverStatusOf(health, healthFailed)}
      />
      {fetchError && (
        <p role="alert" className="fetch-error">
          {fetchError}
        </p>
      )}
      {notice && <p role="status" className="fetch-error">{notice}</p>}
      <ConfigBanner settings={settings} onFixSetting={onFixSetting} />
    </>
  );
}
