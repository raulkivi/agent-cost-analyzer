// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Settings } from "../features/settings/index.js";
import type { ShellNavigation } from "../routes/use-shell-navigation.js";
import { FALLBACK_FEATURES } from "./fallback-features.js";
import { ShellHeader, type ShellHeaderProps } from "./ShellHeader.js";
import type { ShellBootstrap } from "./use-shell-bootstrap.js";

const providers = [
  { id: "vscode", label: "VS Code", available: true },
  { id: "mitmproxy", label: "mitmproxy", available: true },
];

function renderHeader(overrides: Partial<ShellHeaderProps> = {}, shellOverrides: Partial<ShellBootstrap> = {}) {
  const nav = { view: { mode: "analyze" }, changeProvider: vi.fn() } as unknown as ShellNavigation;
  const logProviders = { status: "ready", providers, activeProviderId: "vscode", choose: vi.fn() } as ShellBootstrap["logProviders"];
  const route = { canGoBack: true, back: vi.fn() } as unknown as ShellBootstrap["route"];
  const settings = {
    warnings: [],
    bannerShown: false,
    dismissBanner: vi.fn(),
    header: { hasConfigWarnings: false, onConfigClick: vi.fn(), colorMode: { preference: "auto", onChange: vi.fn() } },
  } as unknown as Settings;
  const props: ShellHeaderProps = {
    shell: { route, nav, notice: null, logProviders, productProfile: null, profileSettled: true, features: FALLBACK_FEATURES, health: null, healthFailed: false, ...shellOverrides },
    layout: "wide",
    settings,
    fetchError: null,
    backControl: false,
    connectAgent: false,
    onModeChange: vi.fn(),
    ...overrides,
  };
  return { ...render(<ShellHeader {...props} />), nav, logProviders, route };
}

describe("ShellHeader", () => {
  it("lists the server's status in the Display panel once known, and keeps the header clear", async () => {
    const { unmount } = renderHeader();
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    expect(screen.getByText("Server: checking…")).toBeDefined();
    expect(screen.getByRole("status").textContent).toBe("");
    unmount();
    renderHeader({}, { health: { status: "ok", version: "1.2.3" } });
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    expect(screen.getByText("Server: ok · v1.2.3")).toBeDefined();
  });

  it("warns in the header when the health request failed or the status is not ok", () => {
    const { unmount } = renderHeader({}, { healthFailed: true });
    expect(screen.getByRole("status").textContent).toBe("Server unreachable");
    unmount();
    renderHeader({}, { health: { status: "degraded", version: "1.2.3" } });
    expect(screen.getByRole("status").textContent).toBe("Server: degraded");
  });

  it("shows the fetch error as an alert and a route notice as a status line", () => {
    renderHeader({ fetchError: "status 500" }, { notice: "Unknown log source x" });
    expect(screen.getByRole("alert").textContent).toBe("status 500");
    expect(screen.getByText("Unknown log source x").getAttribute("role")).toBe("status");
    expect(screen.getByRole("alert").className).toBe("fetch-error");
    expect(screen.getByText("Unknown log source x").className).toBe("fetch-error");
  });

  it("shows neither line when there is nothing to say", () => {
    const { container } = renderHeader();
    expect(container.querySelector(".fetch-error")).toBeNull();
  });

  it("names the new provider in the route and asks the server to switch", async () => {
    const { nav, logProviders } = renderHeader();
    await userEvent.setup().selectOptions(screen.getByRole("combobox", { name: "Log provider" }), "mitmproxy");
    expect(nav.changeProvider).toHaveBeenCalledWith("mitmproxy");
    expect(logProviders.choose).toHaveBeenCalledWith("mitmproxy");
  });

  it("has a Back button only where the host asks for one", async () => {
    renderHeader();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
  });

  it("goes back one step with the host's Back button", async () => {
    const { route } = renderHeader({ backControl: true });
    await userEvent.setup().click(screen.getByRole("button", { name: "Back" }));
    expect(route.back).toHaveBeenCalledTimes(1);
  });
});
