// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Task 3.8: what the settings feature does beyond the baseline's surfaces:
// the retention threshold, the fix-setting callback the host supplies, the
// banner's lifetime and the API calls, alone over an in-memory transport.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderFeature } from "../../test-support/feature-harness.js";
import { configStatus, loggingWarning } from "../../test-support/settings-expectations.js";
import { SettingsInShell } from "../../test-support/settings-shell.js";

describe("settings, alone over an in-memory transport", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("asks for the config status once, through the client, and for no allowance outside Analyze mode", async () => {
    const { transport } = renderFeature(() => <SettingsInShell />, { hash: "#/learn", answers: { getConfigStatus: configStatus() } });
    await screen.findByLabelText("Retention threshold");

    expect(transport.calls).toEqual([{ method: "getConfigStatus", params: undefined }]);
  });

  it("sends a changed retention threshold on blur, and takes the warnings of the answer", async () => {
    const { transport } = renderFeature(() => <SettingsInShell />, {
      hash: "#/learn",
      answers: {
        getConfigStatus: configStatus(),
        setRetentionThreshold: { ...configStatus([loggingWarning]), minRetainedSessionLogsThreshold: 300 },
      },
    });
    const input = await screen.findByLabelText("Retention threshold");

    fireEvent.change(input, { target: { value: "300" } });
    fireEvent.blur(input);

    expect(await screen.findByRole("button", { name: "Config" })).toBeInTheDocument();
    expect(transport.calls).toContainEqual({ method: "setRetentionThreshold", params: { value: 300 } });
  });

  it("sends nothing for a threshold that is not a positive whole number", async () => {
    const { transport } = renderFeature(() => <SettingsInShell />, { hash: "#/learn", answers: { getConfigStatus: configStatus() } });
    const input = await screen.findByLabelText("Retention threshold");

    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.blur(input);

    expect(transport.calls.map((call) => call.method)).toEqual(["getConfigStatus"]);
  });

  it("offers a Fix button only where the shell passes the host's callback, and hands it the setting", async () => {
    const onFixSetting = vi.fn();
    const { user } = renderFeature(() => <SettingsInShell onFixSetting={onFixSetting} />, {
      hash: "#/learn",
      answers: { getConfigStatus: configStatus([loggingWarning]) },
    });
    await user.click(await screen.findByRole("button", { name: "Config" }));

    await user.click(within(screen.getByRole("alert")).getByRole("button", { name: /^Enable/ }));

    expect(onFixSetting).toHaveBeenCalledWith("github.copilot.chat.agentDebugLog.fileLogging.enabled");
  });

  it("shows the banner at first and again from the Config button after it was dismissed", async () => {
    const { user } = renderFeature(() => <SettingsInShell />, { hash: "#/learn", answers: { getConfigStatus: configStatus([loggingWarning]) } });
    const banner = await screen.findByRole("alert");

    await user.click(within(banner).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Config" }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("reports a failed status load to the shell", async () => {
    const onError = vi.fn();
    renderFeature(() => <SettingsInShell onError={onError} />, { hash: "#/learn", answers: { getConfigStatus: () => Promise.reject(new Error("offline")) } });

    await waitFor(() => expect(onError).toHaveBeenCalledWith("offline"));
  });
});
