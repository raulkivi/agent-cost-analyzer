// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it, vi } from "vitest";
import type { HostCapabilities } from "../host/host-capabilities.js";
import { FALLBACK_FEATURES } from "./fallback-features.js";
import { hostActionsFor } from "./host-actions.js";

const offered = { ...FALLBACK_FEATURES, settingFixes: true, openInEditor: true };

function hostWith(overrides: Partial<HostCapabilities>): HostCapabilities {
  return { copyToClipboard: () => Promise.resolve(), ...overrides };
}

describe("hostActionsFor", () => {
  it("offers nothing the product leaves out, even where the host can do it", () => {
    const host = hostWith({ openSetting: vi.fn(), openTextDocument: vi.fn() });
    expect(hostActionsFor(FALLBACK_FEATURES, host, vi.fn())).toEqual({ fixSetting: undefined, openPromptInEditor: undefined });
  });

  it("offers nothing the host cannot do, even where the product has it", () => {
    expect(hostActionsFor(offered, hostWith({}), vi.fn())).toEqual({ fixSetting: undefined, openPromptInEditor: undefined });
  });

  it("opens a setting and a prompt through the host", () => {
    const openSetting = vi.fn(() => Promise.resolve());
    const openTextDocument = vi.fn(() => Promise.resolve());
    const actions = hostActionsFor(offered, hostWith({ openSetting, openTextDocument }), vi.fn());
    actions.fixSetting!("chat.agent.maxRequests");
    actions.openPromptInEditor!("You are a helpful agent.");
    expect(openSetting).toHaveBeenCalledWith("chat.agent.maxRequests");
    expect(openTextDocument).toHaveBeenCalledWith("You are a helpful agent.", "plaintext");
  });

  it("reports a failure on the error line", async () => {
    const onError = vi.fn();
    const failing = () => Promise.reject(new Error("host gone"));
    const actions = hostActionsFor(offered, hostWith({ openSetting: failing, openTextDocument: failing }), onError);
    actions.fixSetting!("a.setting");
    actions.openPromptInEditor!("text");
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(2));
    expect(onError).toHaveBeenCalledWith("host gone");
  });
});
