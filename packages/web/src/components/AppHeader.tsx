// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ReactNode } from "react";
import type { LogProviderDescriptor } from "@agent-cost-analyzer/domain";
import type { Mode } from "../routes/shell-view.js";
import type { ThemePreference } from "../lib/theme-mode.js";
import type { DensityPreference } from "../lib/density.js";
import { BrandGlyph } from "./ui/BrandGlyph.js";
import { DisplayMenu } from "./DisplayMenu.js";
import { SegmentedControl } from "./ui/SegmentedControl.js";
import { Tag } from "./ui/Tag.js";
import { serverLine, serverWarning, type ServerStatus } from "../lib/server-status.js";

const MODE_OPTIONS = [
  { value: "learn", label: "Learn" },
  { value: "analyze", label: "Analyze" },
] as const;

interface AppHeaderProps {
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  hasConfigWarnings: boolean;
  onConfigClick: () => void;
  // Analyze-mode-only log-provider select (architecture-reference.md §4.2). Optional
  // so callers/tests that don't care about provider selection (or render
  // Learn mode) can omit them entirely.
  providers?: LogProviderDescriptor[];
  activeProviderId?: string;
  onProviderChange?: (id: string) => void;
  // Always-visible retention-threshold control (docs/plans/retention-
  // threshold-configurable.md) — unlike the provider select above, this is
  // not mode- or warning-gated. Optional so callers/tests that don't care
  // can omit them entirely.
  minRetainedSessionLogsThreshold?: number;
  onRetentionThresholdChange?: (value: number) => void;
  // From the ProductProfile (vscode-extension.md §3.3): the wordmark, and
  // whether the product offers a provider select at all (false when it has
  // exactly one provider). Omitted, the header looks as it always has.
  displayName?: string;
  providerSelect?: boolean;
  // True until the ProductProfile resolves or fails: the brand area stays
  // empty and there's no provider select, so the extension never flashes
  // the standalone wordmark or select first (step 10.7, found in 10.5).
  profilePending?: boolean;
  // What the shell knows about the server. The Display panel lists it; the
  // header shows something only when it is not ok (owner decision 2026-12-12).
  server?: ServerStatus;
  // Present only where the host offers the color theme (standalone app); shown in the Display panel.
  colorMode?: { preference: ThemePreference; onChange: (preference: ThemePreference) => void };
  // Present only where the host offers the density setting (standalone app), as
  // the host owns the layout everywhere else; shown in the Display panel.
  density?: { preference: DensityPreference; onChange: (preference: DensityPreference) => void };
  // The monthly allowance gauge (Analyze mode, standalone app): sits after the
  // provider select. Its presence caps the Source select and lets the server
  // status text truncate first, so the gauge keeps its room (Header.dc.html).
  allowance?: ReactNode;
  // The "Connect an agent" button (standalone app, both modes): after
  // Retention, before the status text and the color switch.
  connectAgent?: ReactNode;
  // The app's own Back button, for a host with no browser Back (the VS Code
  // webview). Absent, no button: the standalone app's header is unchanged.
  back?: { enabled: boolean; onBack: () => void };
}

const DEFAULT_DISPLAY_NAME = "Session Analyzer";

export function AppHeader({
  mode,
  onModeChange,
  hasConfigWarnings,
  onConfigClick,
  providers = [],
  activeProviderId,
  onProviderChange,
  minRetainedSessionLogsThreshold,
  onRetentionThresholdChange,
  displayName = DEFAULT_DISPLAY_NAME,
  providerSelect = true,
  profilePending = false,
  server,
  colorMode,
  density,
  allowance,
  connectAgent,
  back,
}: AppHeaderProps) {
  const warning = server ? serverWarning(server) : null;
  return (
    <header className={["nav", allowance && "nav--allowance", connectAgent && "nav--connect"].filter(Boolean).join(" ")}>
      {back && (
        <button
          type="button"
          className="btn btn-secondary nav-back"
          aria-label="Back"
          title="Back"
          disabled={!back.enabled}
          onClick={back.onBack}
        >
          <span aria-hidden="true">←</span> Back
        </button>
      )}
      {/* The brand; the VS Code theme hides it, since the editor tab
          already names the panel (step 10.11). */}
      <div className="nav-brand-block">
        <BrandGlyph className="nav-logo" />
        {profilePending ? (
          <div data-testid="brand-placeholder" aria-busy="true" className="nav-brand-placeholder" />
        ) : (
          <div className="nav-brand">{displayName}</div>
        )}
      </div>
      <div className="mr-auto" />
      <SegmentedControl name="mode" options={MODE_OPTIONS} value={mode} onChange={onModeChange} />
      {!profilePending && providerSelect && mode === "analyze" && providers.length > 0 && onProviderChange && (
        <label className="nav-field">
          <span className="text-muted text-2xs">
            Source
          </span>
          <select
            aria-label="Log provider"
            className="input"
            value={activeProviderId}
            onChange={(event) => onProviderChange(event.target.value)}
          >
            {providers.map((provider) => (
              <option key={provider.id} value={provider.id} disabled={!provider.available}>
                {provider.label}
                {provider.available ? "" : " (unavailable)"}
              </option>
            ))}
          </select>
        </label>
      )}
      {allowance}
      {minRetainedSessionLogsThreshold !== undefined && onRetentionThresholdChange && (
        <label className="nav-field">
          <span className="text-muted text-2xs">
            Retention
          </span>
          <input
            aria-label="Retention threshold"
            className="input"
            style={{ width: "6em" }}
            type="number"
            min={1}
            step={1}
            defaultValue={minRetainedSessionLogsThreshold}
            onBlur={(event) => {
              const value = Number(event.target.value);
              if (Number.isInteger(value) && value > 0) {
                onRetentionThresholdChange(value);
              }
            }}
          />
        </label>
      )}
      {connectAgent}
      {/* A live region that is always present, so a change is announced; empty, it takes no room. */}
      {server && (
        <span className="app-status" role="status">
          {warning && (
            <span className="tag server-warning">
              <svg className="server-warning-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <path d="M8 1.5 15 14H1Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                <path d="M8 6v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="8" cy="11.8" r="0.9" fill="currentColor" />
              </svg>
              {warning}
            </span>
          )}
        </span>
      )}
      {(colorMode || density) && <DisplayMenu colorMode={colorMode} density={density} serverLine={server && serverLine(server)} />}
      {hasConfigWarnings ? (
        <button
          className="btn btn-secondary ml-2"
          onClick={onConfigClick}
        >
          Config
        </button>
      ) : (
        <Tag variant="neutral" className="ml-2">
          Config &#10003;
        </Tag>
      )}
    </header>
  );
}
