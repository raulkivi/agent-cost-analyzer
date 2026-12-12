// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppHeader } from "./AppHeader.js";

describe("AppHeader", () => {
  // Step 10.11: no "GitHub Copilot Chat" caption: the standalone app reads
  // every provider, and the extension's editor tab already names it. The
  // brand sits in one block the VS Code theme can hide.
  it("renders the wordmark in its own block, without a Copilot-only caption", () => {
    render(
      <AppHeader mode="learn" onModeChange={vi.fn()} hasConfigWarnings={false} onConfigClick={vi.fn()} />,
    );

    expect(screen.getByText("Session Analyzer").closest(".nav-brand-block")).not.toBeNull();
    // Laid out by the stylesheet, not inline, so the VS Code theme's
    // display: none can win over it.
    expect((screen.getByText("Session Analyzer").closest(".nav-brand-block") as HTMLElement).style.display).toBe("");
    expect(screen.queryByText("GitHub Copilot Chat")).not.toBeInTheDocument();
  });

  describe("server status", () => {
    const base = { mode: "learn" as const, onModeChange: vi.fn(), hasConfigWarnings: false, onConfigClick: vi.fn() };
    const display = { colorMode: { preference: "auto" as const, onChange: vi.fn() } };

    it("shows nothing in the header while the server is ok or still being asked", () => {
      for (const server of [{ kind: "reported" as const, status: "ok", version: "1.2.3" }, { kind: "checking" as const }]) {
        const { unmount } = render(<AppHeader {...base} server={server} />);
        expect(screen.getByRole("status")).toBeEmptyDOMElement();
        expect(screen.queryByText(/server/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/status: ok/)).not.toBeInTheDocument();
        unmount();
      }
    });

    it("warns in the header, as a status, when the server is not ok or did not answer", () => {
      const { rerender } = render(<AppHeader {...base} server={{ kind: "reported", status: "degraded", version: "1.2.3" }} />);
      const status = screen.getByRole("status");
      expect(status).toHaveTextContent("Server: degraded");
      expect(status.querySelector("svg[aria-hidden='true']")).not.toBeNull();
      expect(status.closest("header")).not.toBeNull();
      rerender(<AppHeader {...base} server={{ kind: "unreachable" }} />);
      expect(screen.getByRole("status")).toHaveTextContent("Server unreachable");
    });

    it("keeps one live region across states, so a change is announced", () => {
      const { rerender } = render(<AppHeader {...base} server={{ kind: "checking" }} />);
      const region = screen.getByRole("status");
      rerender(<AppHeader {...base} server={{ kind: "unreachable" }} />);
      expect(screen.getByRole("status")).toBe(region);
    });

    it("lists the server's status and version in the Display panel, not in the header", () => {
      render(<AppHeader {...base} {...display} server={{ kind: "reported", status: "ok", version: "1.2.3" }} />);
      fireEvent.click(screen.getByRole("button", { name: "Display" }));
      expect(screen.getByText("Server: ok · v1.2.3")).toHaveClass("display-menu-server");
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    });
  });

  it("keeps the retention field as narrow as its number", () => {
    render(
      <AppHeader
        mode="analyze"
        onModeChange={vi.fn()}
        hasConfigWarnings={false}
        onConfigClick={vi.fn()}
        minRetainedSessionLogsThreshold={200}
        onRetentionThresholdChange={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Retention threshold").style.width).toBe("6em");
  });

  it("renders a Learn/Analyze mode switch reflecting the current mode", () => {
    render(
      <AppHeader mode="analyze" onModeChange={vi.fn()} hasConfigWarnings={false} onConfigClick={vi.fn()} />,
    );

    expect(screen.getByLabelText("Analyze")).toBeChecked();
    expect(screen.getByLabelText("Learn")).not.toBeChecked();
  });

  it("calls onModeChange when a different mode is selected", () => {
    const onModeChange = vi.fn();
    render(
      <AppHeader mode="learn" onModeChange={onModeChange} hasConfigWarnings={false} onConfigClick={vi.fn()} />,
    );

    fireEvent.click(screen.getByLabelText("Analyze"));

    expect(onModeChange).toHaveBeenCalledWith("analyze");
  });

  it("renders a clickable Config button when there are warnings", () => {
    const onConfigClick = vi.fn();
    render(
      <AppHeader mode="learn" onModeChange={vi.fn()} hasConfigWarnings={true} onConfigClick={onConfigClick} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Config" }));

    expect(onConfigClick).toHaveBeenCalledTimes(1);
  });

  it("renders a static 'Config ✓' tag with no button when there are no warnings", () => {
    render(
      <AppHeader mode="learn" onModeChange={vi.fn()} hasConfigWarnings={false} onConfigClick={vi.fn()} />,
    );

    expect(screen.getByText("Config ✓")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Config" })).not.toBeInTheDocument();
  });

  const providers = [
    { id: "vscode", label: "VS Code", available: true },
    { id: "mitmproxy", label: "mitmproxy", available: false, unavailableReason: "not configured" },
  ];

  it("does not render a provider select in Learn mode", () => {
    render(
      <AppHeader
        mode="learn"
        onModeChange={vi.fn()}
        hasConfigWarnings={false}
        onConfigClick={vi.fn()}
        providers={providers}
        activeProviderId="vscode"
        onProviderChange={vi.fn()}
      />,
    );

    expect(screen.queryByLabelText("Log provider")).not.toBeInTheDocument();
  });

  it("does not render a provider select when no providers are supplied", () => {
    render(
      <AppHeader mode="analyze" onModeChange={vi.fn()} hasConfigWarnings={false} onConfigClick={vi.fn()} />,
    );

    expect(screen.queryByLabelText("Log provider")).not.toBeInTheDocument();
  });

  it("renders a provider select in Analyze mode reflecting the active provider", () => {
    render(
      <AppHeader
        mode="analyze"
        onModeChange={vi.fn()}
        hasConfigWarnings={false}
        onConfigClick={vi.fn()}
        providers={providers}
        activeProviderId="vscode"
        onProviderChange={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Log provider")).toHaveValue("vscode");
    expect(screen.getByRole("option", { name: /VS Code/ })).not.toBeDisabled();
    expect(screen.getByRole("option", { name: /mitmproxy \(unavailable\)/ })).toBeDisabled();
  });

  it("calls onProviderChange when a different provider is selected", () => {
    const onProviderChange = vi.fn();
    render(
      <AppHeader
        mode="analyze"
        onModeChange={vi.fn()}
        hasConfigWarnings={false}
        onConfigClick={vi.fn()}
        providers={providers}
        activeProviderId="vscode"
        onProviderChange={onProviderChange}
      />,
    );

    fireEvent.change(screen.getByLabelText("Log provider"), { target: { value: "mitmproxy" } });

    expect(onProviderChange).toHaveBeenCalledWith("mitmproxy");
  });

  it("does not render a retention-threshold control when the new props aren't supplied", () => {
    render(
      <AppHeader mode="learn" onModeChange={vi.fn()} hasConfigWarnings={false} onConfigClick={vi.fn()} />,
    );

    expect(screen.queryByLabelText("Retention threshold")).not.toBeInTheDocument();
  });

  it("renders the retention-threshold control in Learn mode", () => {
    render(
      <AppHeader
        mode="learn"
        onModeChange={vi.fn()}
        hasConfigWarnings={false}
        onConfigClick={vi.fn()}
        minRetainedSessionLogsThreshold={200}
        onRetentionThresholdChange={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Retention threshold")).toHaveValue(200);
  });

  it("renders the retention-threshold control regardless of hasConfigWarnings", () => {
    const { rerender } = render(
      <AppHeader
        mode="analyze"
        onModeChange={vi.fn()}
        hasConfigWarnings={true}
        onConfigClick={vi.fn()}
        minRetainedSessionLogsThreshold={200}
        onRetentionThresholdChange={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("Retention threshold")).toBeInTheDocument();

    rerender(
      <AppHeader
        mode="analyze"
        onModeChange={vi.fn()}
        hasConfigWarnings={false}
        onConfigClick={vi.fn()}
        minRetainedSessionLogsThreshold={200}
        onRetentionThresholdChange={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("Retention threshold")).toBeInTheDocument();
  });

  it("calls onRetentionThresholdChange with the new numeric value on blur", () => {
    const onRetentionThresholdChange = vi.fn();
    render(
      <AppHeader
        mode="learn"
        onModeChange={vi.fn()}
        hasConfigWarnings={false}
        onConfigClick={vi.fn()}
        minRetainedSessionLogsThreshold={200}
        onRetentionThresholdChange={onRetentionThresholdChange}
      />,
    );

    const input = screen.getByLabelText("Retention threshold");
    fireEvent.change(input, { target: { value: "300" } });
    fireEvent.blur(input);

    expect(onRetentionThresholdChange).toHaveBeenCalledWith(300);
  });

  describe("product profile (vscode-extension.md §3.3, G10)", () => {
    it.each(["Agent Cost Analyzer", "AI Credits Analyzer"])("shows the product's display name %s as the wordmark", (displayName) => {
      render(
        <AppHeader
          mode="learn"
          onModeChange={vi.fn()}
          hasConfigWarnings={false}
          onConfigClick={vi.fn()}
          displayName={displayName}
        />,
      );

      expect(screen.getByText(displayName)).toBeInTheDocument();
      expect(screen.queryByText("Session Analyzer")).not.toBeInTheDocument();
    });

    it("shows the provider select in Analyze mode when the product has one (standalone)", () => {
      render(
        <AppHeader
          mode="analyze"
          onModeChange={vi.fn()}
          hasConfigWarnings={false}
          onConfigClick={vi.fn()}
          providers={providers}
          activeProviderId="vscode"
          onProviderChange={vi.fn()}
          providerSelect={true}
        />,
      );

      expect(screen.getByRole("combobox", { name: "Log provider" })).toBeInTheDocument();
    });

    it("hides the provider select when the product has a single provider (extension)", () => {
      render(
        <AppHeader
          mode="analyze"
          onModeChange={vi.fn()}
          hasConfigWarnings={false}
          onConfigClick={vi.fn()}
          providers={providers}
          activeProviderId="vscode"
          onProviderChange={vi.fn()}
          providerSelect={false}
        />,
      );

      expect(screen.queryByRole("combobox", { name: "Log provider" })).not.toBeInTheDocument();
      expect(screen.queryByText("Source")).not.toBeInTheDocument();
    });

    // Step 10.7 (from 10.5): until the profile resolves or fails, the header
    // can't know the product, so it shows neither product's brand.
    it("holds an empty brand area and no provider select while the profile is pending", () => {
      render(
        <AppHeader
          mode="analyze"
          onModeChange={vi.fn()}
          hasConfigWarnings={false}
          onConfigClick={vi.fn()}
          providers={providers}
          activeProviderId="vscode"
          onProviderChange={vi.fn()}
          profilePending
        />,
      );

      expect(screen.queryByText("Session Analyzer")).not.toBeInTheDocument();
      expect(screen.queryByText("GitHub Copilot Chat")).not.toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: "Log provider" })).not.toBeInTheDocument();
      expect(screen.getByTestId("brand-placeholder")).toHaveAttribute("aria-busy", "true");
      // The mode switch doesn't depend on the product.
      expect(screen.getByLabelText("Analyze")).toBeChecked();
    });
  });

  it("draws the logo at 24px through the stylesheet", () => {
    const { container } = render(
      <AppHeader mode="learn" onModeChange={vi.fn()} hasConfigWarnings={false} onConfigClick={vi.fn()} />,
    );
    const logo = container.querySelector(".nav-logo") as HTMLElement;
    expect(logo).not.toBeNull();
    expect(logo.style.width).toBe("");
  });

  it("shows the colour-theme switch only when the host offers it", () => {
    const props = { mode: "learn" as const, onModeChange: vi.fn(), hasConfigWarnings: false, onConfigClick: vi.fn() };
    const { rerender } = render(<AppHeader {...props} />);
    expect(screen.queryByRole("button", { name: "Display" })).not.toBeInTheDocument();

    const onColorModeChange = vi.fn();
    rerender(<AppHeader {...props} colorMode={{ preference: "auto", onChange: onColorModeChange }} />);
    expect(screen.queryByRole("combobox", { name: "Color theme" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Color theme" }), { target: { value: "dark" } });
    expect(onColorModeChange).toHaveBeenCalledWith("dark");
  });

  it("shows the density switch only when the host offers it", () => {
    const props = { mode: "learn" as const, onModeChange: vi.fn(), hasConfigWarnings: false, onConfigClick: vi.fn() };
    const { rerender } = render(<AppHeader {...props} />);
    expect(screen.queryByRole("button", { name: "Display" })).not.toBeInTheDocument();

    const onDensityChange = vi.fn();
    rerender(<AppHeader {...props} density={{ preference: "dense", onChange: onDensityChange }} />);
    expect(screen.queryByRole("radiogroup", { name: "Density" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    fireEvent.click(screen.getByRole("radio", { name: "Comfortable" }));
    expect(onDensityChange).toHaveBeenCalledWith("comfortable");
  });

  it("has one Display button holding both settings when the host offers both", () => {
    render(
      <AppHeader
        mode="learn"
        onModeChange={vi.fn()}
        hasConfigWarnings={false}
        onConfigClick={vi.fn()}
        colorMode={{ preference: "auto", onChange: vi.fn() }}
        density={{ preference: "dense", onChange: vi.fn() }}
      />,
    );
    expect(screen.getAllByRole("button", { name: "Display" })).toHaveLength(1);
    expect(screen.queryByRole("combobox", { name: "Color theme" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    expect(screen.getByRole("combobox", { name: "Color theme" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Density" })).toBeInTheDocument();
  });

  it("puts the connect-agent slot after Retention and before the server warning, in both modes", () => {
    for (const mode of ["learn", "analyze"] as const) {
      const { unmount } = render(
        <AppHeader
          mode={mode}
          onModeChange={vi.fn()}
          hasConfigWarnings={false}
          onConfigClick={vi.fn()}
          minRetainedSessionLogsThreshold={200}
          onRetentionThresholdChange={vi.fn()}
          server={{ kind: "unreachable" }}
          connectAgent={<button type="button">Connect slot</button>}
        />,
      );
      const retention = screen.getByLabelText("Retention threshold");
      const slot = screen.getByRole("button", { name: "Connect slot" });
      const status = screen.getByRole("status");
      expect(retention.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(slot.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      unmount();
    }
  });

  it("marks the header so the brand does not give way to the button", () => {
    render(<AppHeader mode="learn" onModeChange={vi.fn()} hasConfigWarnings={false} onConfigClick={vi.fn()} connectAgent={<span />} />);
    expect(screen.getByRole("banner")).toHaveClass("nav--connect");
  });

  it("draws no connect-agent slot when none is given", () => {
    render(<AppHeader mode="learn" onModeChange={vi.fn()} hasConfigWarnings={false} onConfigClick={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Connect an agent" })).not.toBeInTheDocument();
  });
});
