// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConfigStatus, ProductProfile, Session } from "@agent-cost-analyzer/domain";
import { App } from "./App.js";
import * as allowanceClient from "./api-client/monthly-allowance.js";
import { AppHeader } from "./components/AppHeader.js";
import { MonthlyAllowance } from "./components/allowance/MonthlyAllowance.js";
import * as mcpSetupClient from "./api-client/mcp-setup.js";
import { ConnectAgent } from "./components/mcp-setup/ConnectAgent.js";
import { mcpSetupResponse } from "./test-support/mcp-setup-fixture.js";
import { atLeastNearAnswer, knownAnswer, noSourceAnswer, notSetAnswer, overAnswer, unknownAnswer } from "./test-support/allowance-fixture.js";
import { resetApiTransport } from "./api-client/current-transport.js";
import { ReplayStatus } from "./components/replay/ReplayStatus.js";
import { ReplaySummaryStrip } from "./components/replay/ReplaySummaryStrip.js";
import { ExplanationPanel } from "./components/ExplanationPanel.js";
import { SessionKpiTiles } from "./components/SessionKpiTiles.js";
import { TurnInspector } from "./components/TurnInspector.js";
import { TurnMetrics } from "./components/TurnMetrics.js";
import { TurnsTable } from "./components/TurnsTable.js";
import { AsyncView, cancelledEmptyState } from "./components/ui/AsyncView.js";
import { resetHostCapabilities, setHostCapabilities } from "./host/current-host-capabilities.js";
import { resetViewStateStorage } from "./state/current-view-state-storage.js";
import { makeAuditRollup, makeSessionAudit } from "./test-support/audit-fixture.js";
import { axeViolations } from "./test-support/axe.js";
import { parseRules } from "./test-support/css-rules.js";
import { sampleCostComparison, sampleCostSeries } from "./test-support/cost-fixture.js";
import { sampleInsightsDataset } from "./test-support/insights-fixture.js";
import { makeReplay, REPLAY_PROFILES } from "./test-support/replay-fixture.js";
import { makeRun, makeTurnWithRuns } from "./test-support/subagent-fixture.js";
import { makeSavingsReport, UNPRICED_ROW } from "./test-support/savings-fixture.js";
import { makeTurn } from "./test-support/turn-fixture.js";
import themeCss from "./theme.css?raw";
import vscodeThemeCss from "./theme-vscode.css?raw";

// MS7: the allowance gauge and its dialogs talk to the server through these.
vi.mock("./api-client/monthly-allowance.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api-client/monthly-allowance.js")>()),
  getMonthlyAllowance: vi.fn(),
  setMonthlyAllowance: vi.fn(),
}));

// MC12: the Connect an agent dialog reads GET /api/mcp/setup through this.
vi.mock("./api-client/mcp-setup.js", () => ({ fetchMcpSetup: vi.fn() }));

// vscode-extension.md §3.5 Accessibility: axe-core finds no WCAG 2.2 A/AA
// violation in any view, in VS Code's dark, light and high-contrast themes
// and in the standalone app. Each theme fixture is what a webview gets: a
// body class and the theme's --vscode-* variables (VS Code's Dark Modern,
// Light Modern and Dark High Contrast values), with both stylesheets
// loaded.
const THEMES = {
  standalone: { className: "", vars: {} },
  "vscode-dark": {
    className: "vscode-dark",
    vars: {
      "--vscode-editor-background": "#1f1f1f",
      "--vscode-editor-foreground": "#cccccc",
      "--vscode-descriptionForeground": "#9d9d9d",
      "--vscode-focusBorder": "#0078d4",
      "--vscode-button-background": "#0078d4",
      "--vscode-button-foreground": "#ffffff",
      "--vscode-input-background": "#313131",
      "--vscode-panel-border": "#2b2b2b",
      "--vscode-textLink-foreground": "#4daafc",
      "--vscode-font-family": "system-ui, sans-serif",
      "--vscode-font-size": "13px",
    },
  },
  "vscode-light": {
    className: "vscode-light",
    vars: {
      "--vscode-editor-background": "#ffffff",
      "--vscode-editor-foreground": "#3b3b3b",
      "--vscode-descriptionForeground": "#3b3b3b",
      "--vscode-focusBorder": "#005fb8",
      "--vscode-button-background": "#005fb8",
      "--vscode-button-foreground": "#ffffff",
      "--vscode-input-background": "#ffffff",
      "--vscode-panel-border": "#e5e5e5",
      "--vscode-textLink-foreground": "#005fb8",
      "--vscode-font-family": "system-ui, sans-serif",
      "--vscode-font-size": "13px",
    },
  },
  "vscode-high-contrast": {
    className: "vscode-high-contrast",
    vars: {
      "--vscode-editor-background": "#000000",
      "--vscode-editor-foreground": "#ffffff",
      "--vscode-descriptionForeground": "#ffffff",
      "--vscode-focusBorder": "#f38518",
      "--vscode-contrastBorder": "#6fc3df",
      "--vscode-button-background": "#000000",
      "--vscode-button-foreground": "#ffffff",
      "--vscode-input-background": "#000000",
      "--vscode-panel-border": "#6fc3df",
      "--vscode-textLink-foreground": "#21a6ff",
      "--vscode-font-family": "system-ui, sans-serif",
      "--vscode-font-size": "13px",
    },
  },
} as const;

type ThemeName = keyof typeof THEMES;

function applyTheme(name: ThemeName): void {
  const theme = THEMES[name];
  document.body.className = theme.className;
  document.body.removeAttribute("style");
  for (const [variable, value] of Object.entries(theme.vars)) {
    document.body.style.setProperty(variable, value);
  }
}

let styles: HTMLStyleElement[] = [];

const scenario: Session = {
  id: "cache-basics",
  mode: "learn",
  title: "Cache Basics",
  model: "example-model",
  category: "caching",
  usageDataAvailable: true,
  turns: [makeTurn({ index: 1, explanation: "first turn explanation" }), makeTurn({ index: 2 })],
  turnCount: 2,
  costAiCredits: { known: true, value: 0.02 },
};

const sessionSummary: Session = {
  id: "session-1",
  mode: "analyze",
  title: "Fix the bug",
  model: "claude-sonnet",
  startedAt: "2026-10-24T10:00:00.000Z",
  usageDataAvailable: true,
  turns: [],
  turnCount: 1,
  costAiCredits: { known: true, value: 0.01 },
};

const fullSession: Session = {
  ...sessionSummary,
  turns: [
    makeTurn({
      index: 0,
      triggeredEvent: "model-switch",
      explanation: "analyze turn explanation",
      toolCalls: [
        { name: "Bash", argsSummary: "ls", shell: { command: "ls", program: "ls" }, outcome: { status: "error", failureCategory: "command-not-found", exitCode: 127 } },
      ],
    }),
  ],
  systemPrompt: [{ kind: "built-in", label: "Base system prompt", tokenCount: { known: true, value: 1200 } }],
  toolInventory: [{ name: "Bash", loaded: true, invokedInTurns: [0] }],
};

const loggingWarning = {
  code: "logging-disabled" as const,
  severity: "required" as const,
  settingId: "github.copilot.chat.agentDebugLog.fileLogging.enabled",
  currentValue: false,
  recommendedValue: true,
  message: "GitHub Copilot Chat debug logging is disabled.",
  helpSteps: ["Turn it on."],
};

const extensionProfile: ProductProfile = {
  productId: "vscode-extension",
  displayName: "AI Credits Analyzer",
  version: "0.1.0",
  features: { providerSelect: false, crossProviderInsights: false, settingFixes: true, openInEditor: true, sessionSidebar: false, vendorSimulation: false, costAnalysis: false, projectsAndBilling: false, sessionReplay: false, savingsReport: false, monthlyAllowance: false },
};

interface Backend {
  sessions: Session[];
  warnings: ConfigStatus["warnings"];
  profile: ProductProfile | null;
  // Step 14.7: the open session is a Claude Code one, so it can be replayed.
  replayable?: boolean;
  // Phase 16 SR14: the savings report the fake backend answers.
  savings?: ReturnType<typeof makeSavingsReport>;
}

let backend: Backend;

function json(body: unknown, ok = true, status = 200) {
  return Promise.resolve({ ok, status, json: () => Promise.resolve(body), text: () => Promise.resolve(String(body)) });
}

function fakeFetch(url: string) {
  if (url === "/api/product") return backend.profile ? json(backend.profile) : json({ error: "Not found" }, false, 404);
  if (url === "/api/health") return json({ status: "ok", version: "0.8.0" });
  if (url === "/api/learn/scenarios") return json([scenario]);
  if (url === "/api/log-providers")
    return json({ providers: [{ id: "vscode", label: "VS Code", available: true }], activeProviderId: "vscode" });
  if (url === "/api/sessions") return json(backend.sessions);
  if (url === "/api/sessions/session-1") return json(backend.replayable ? { ...fullSession, providerId: "claude-code" } : fullSession);
  if (url === "/api/vendors") return json(REPLAY_PROFILES);
  if (url.startsWith("/api/sessions/session-1/replay?")) return json(makeReplay({ sessionId: "session-1" }));
  if (url === "/api/sessions/session-1/audit") return json(makeSessionAudit({ sessionId: "session-1" }));
  if (url === "/api/sessions/session-1/system-prompt")
    return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve("You are helpful.\n<rules>Be brief.</rules>") });
  if (url === "/api/sessions/session-1/turns/0")
    return json({
      turnIndex: 0,
      userMessage: [{ kind: "text", text: "Fix it" }],
      rounds: [
        {
          request: { index: 0, addedMessages: [{ kind: "text", text: "{\"a\":1}" }], toolCalls: [] },
          response: { index: 0, response: [{ kind: "text", text: "Done." }] },
        },
      ],
    });
  if (url.startsWith("/api/insights")) return json(sampleInsightsDataset());
  if (url.startsWith("/api/savings")) return json(backend.savings ?? makeSavingsReport());
  if (url.startsWith("/api/cost/timeseries")) return json(sampleCostSeries());
  if (url.startsWith("/api/cost/compare")) return json(sampleCostComparison());
  if (url.startsWith("/api/audit"))
    return json(makeAuditRollup({ sessions: [{ sessionId: "session-1", title: "Fix the bug", toolCalls: 4, failed: 3, unknown: 0 }] }));
  if (url === "/api/config/status")
    return json({
      checkedAt: "2026-10-24T00:00:00.000Z",
      vscodeUserSettingsPath: "/home/user/.config/Code/User/settings.json",
      loggingEnabled: backend.warnings.length === 0,
      maxRetainedSessionLogs: 200,
      minRetainedSessionLogsThreshold: 200,
      warnings: backend.warnings,
    });
  return Promise.reject(new Error(`Unhandled fetch url in test: ${url}`));
}

async function expectNoViolations(): Promise<void> {
  expect(await axeViolations(document.body)).toEqual([]);
}

// Below wide widths the explanation sits in a closed drawer, so wait for the
// turns table instead.
async function openAnalyzeSession(): Promise<void> {
  render(<App />);
  fireEvent.click(screen.getByLabelText("Analyze"));
  fireEvent.click(await screen.findByRole("button", { name: "Fix the bug" }));
  await screen.findAllByRole("columnheader");
}

describe.each(Object.keys(THEMES) as ThemeName[])("axe: no WCAG 2.2 AA violations (%s)", (theme) => {
  beforeEach(() => {
    backend = { sessions: [sessionSummary], warnings: [], profile: null };
    vi.stubGlobal("fetch", vi.fn(fakeFetch));
    styles = [themeCss, vscodeThemeCss].map((css) => {
      const style = document.createElement("style");
      style.textContent = css;
      document.head.append(style);
      return style;
    });
    applyTheme(theme);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetApiTransport();
    resetHostCapabilities();
    resetViewStateStorage();
    for (const style of styles) style.remove();
    document.body.className = "";
    document.body.removeAttribute("style");
  });

  it("Learn mode, a scenario's turns", async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Cache Basics" }));
    await screen.findByText("first turn explanation");

    await expectNoViolations();
  });

  it("the webview host's header, with its Back button disabled and then enabled", async () => {
    render(<App backControl />);
    await screen.findByRole("button", { name: "Cache Basics" });
    expect(screen.getByRole("button", { name: "Back" })).toBeDisabled();
    await expectNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Cache Basics" }));
    await screen.findByText("first turn explanation");
    expect(screen.getByRole("button", { name: "Back" })).toBeEnabled();
    await expectNoViolations();

    fireEvent.click(screen.getByLabelText("Analyze"));
    await screen.findByRole("button", { name: "Fix the bug" });
    expect(screen.getByRole("button", { name: "Back" })).toBeEnabled();
    await expectNoViolations();
  });

  it("Analyze mode, a session's turns, with each right-column tab and the column chooser open", async () => {
    await openAnalyzeSession();
    await expectNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Columns" }));
    await expectNoViolations();

    fireEvent.click(screen.getByRole("tab", { name: "System prompt" }));
    await expectNoViolations();
    fireEvent.click(screen.getByRole("tab", { name: "Tools" }));
    await expectNoViolations();
  });

  it("Tool audit", async () => {
    await openAnalyzeSession();
    fireEvent.click(screen.getByRole("tab", { name: "Tool audit" }));
    await screen.findByRole("group", { name: "Failure rate" });

    await expectNoViolations();
  });

  it("All sessions", async () => {
    await openAnalyzeSession();
    fireEvent.click(screen.getByRole("tab", { name: "All sessions" }));
    await screen.findByRole("table", { name: "Sessions" });

    await expectNoViolations();
  });

  it("Dashboard", async () => {
    await openAnalyzeSession();
    fireEvent.click(screen.getByRole("tab", { name: "Dashboard" }));
    await screen.findByRole("group", { name: "AI Credits" });

    await expectNoViolations();
  });

  // Phase 15 step 15.4: the Project, Repository, Vendor and Channel list
  // boxes, with a selection in two of them (selected, possible and
  // excluded values all on screen).
  it("Dashboard, with the attribution list boxes and a project and repository selected", async () => {
    await openAnalyzeSession();
    fireEvent.click(screen.getByRole("tab", { name: "Dashboard" }));
    await screen.findByRole("group", { name: "AI Credits" });
    for (const name of ["Project", "Repository", "Vendor", "Channel"]) {
      expect(screen.getByRole("listbox", { name })).toBeInTheDocument();
    }

    fireEvent.click(within(screen.getByRole("listbox", { name: "Project" })).getByRole("option", { name: /Customer portal/ }));
    fireEvent.click(within(screen.getByRole("listbox", { name: "Repository" })).getByRole("option", { name: /github.com\/acme\/portal/ }), {
      ctrlKey: true,
    });

    expect(screen.getByRole("listitem", { name: "Project: Customer portal" })).toBeInTheDocument();
    await expectNoViolations();
  });

  // Phase 15 step 15.6: the Cost basis list box with a value selected, and
  // the cost tile's basis switch.
  it("Dashboard, with the Cost basis list box selected and the cost shown at one basis", async () => {
    await openAnalyzeSession();
    fireEvent.click(screen.getByRole("tab", { name: "Dashboard" }));
    await screen.findByRole("group", { name: "Cost" });

    fireEvent.click(within(screen.getByRole("listbox", { name: "Cost basis" })).getByRole("option", { name: /Priced/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Priced" }));

    expect(screen.getByRole("listitem", { name: "Cost basis: Priced" })).toBeInTheDocument();
    await expectNoViolations();
  });

  // Phase 15 step 15.9: the cost tabs, in the standalone app's profile
  // (the extension has none until step 15.14).
  describe("cost tabs", () => {
    const standaloneProfile: ProductProfile = {
      productId: "standalone",
      displayName: "Agent Cost Analyzer",
      version: "0.9.0",
      features: { providerSelect: true, crossProviderInsights: true, settingFixes: false, openInEditor: false, sessionSidebar: false, vendorSimulation: false, costAnalysis: true, projectsAndBilling: true, sessionReplay: false, savingsReport: false, monthlyAllowance: false },
    };

    async function openCostTab(name: "Cost over time" | "Compare") {
      backend.profile = standaloneProfile;
      await openAnalyzeSession();
      fireEvent.click(screen.getByRole("tab", { name: "Dashboard" }));
      await screen.findByRole("group", { name: "AI Credits" });
      fireEvent.click(within(screen.getByRole("radiogroup", { name: "Dashboard view" })).getByRole("radio", { name }));
    }

    it("Cost over time, with a price marker's tooltip open, then as a table", async () => {
      await openCostTab("Cost over time");
      await screen.findByRole("group", { name: "Total cost" });
      fireEvent.focus(screen.getByRole("button", { name: /^Price \u00b7 claude-sonnet-5.5/ }));
      expect(screen.getByRole("tooltip")).toBeInTheDocument();
      await expectNoViolations();

      fireEvent.focus(screen.getByRole("group", { name: /Cost over time, 3 projects/ }));
      await expectNoViolations();
      fireEvent.click(screen.getByRole("button", { name: "View as table" }));
      await expectNoViolations();
    });

    it("Compare, every chart viewed as a table", async () => {
      await openCostTab("Compare");
      // One project and No project: the explanatory empty state.
      expect(await screen.findByText(/Compare needs two or more/)).toBeInTheDocument();
      await expectNoViolations();
      fireEvent.click(within(screen.getByRole("radiogroup", { name: "Group by" })).getByRole("radio", { name: "Repository" }));
      await screen.findByRole("table", { name: /Compare/ });
      await expectNoViolations();
      for (const toggle of screen.getAllByRole("button", { name: "View as table" })) fireEvent.click(toggle);
      await expectNoViolations();
    });
  });

  // Phase 16 SR14: the Savings tab in the standalone app (a Dashboard view)
  // and in the extension (a view after Dashboard), each in this theme.
  describe("Savings tab", () => {
    const savingsProfile = (extension: boolean): ProductProfile => ({
      productId: extension ? "vscode-extension" : "standalone",
      displayName: extension ? "AI Credits Analyzer" : "Agent Cost Analyzer",
      version: "0.13.0",
      features: {
        providerSelect: !extension,
        crossProviderInsights: !extension,
        settingFixes: extension,
        openInEditor: extension,
        sessionSidebar: false,
        vendorSimulation: false,
        costAnalysis: true,
        projectsAndBilling: !extension,
        sessionReplay: false,
        savingsReport: true,
        monthlyAllowance: false,
      },
    });

    async function openSavings(extension: boolean) {
      backend.profile = savingsProfile(extension);
      await openAnalyzeSession();
      if (extension) {
        fireEvent.click(await screen.findByRole("tab", { name: "Savings" }));
      } else {
        fireEvent.click(screen.getByRole("tab", { name: "Dashboard" }));
        await screen.findByRole("group", { name: "AI Credits" });
        fireEvent.click(within(screen.getByRole("radiogroup", { name: "Dashboard view" })).getByRole("radio", { name: "Savings" }));
      }
      await screen.findByRole("list", { name: "AI Credits" });
    }

    it.each([false, true])("the ranked lists, Simulated and Not analysed (extension: %s)", async (extension) => {
      await openSavings(extension);

      await expectNoViolations();
    });

    it("a row's detail, with the price versions open", async () => {
      await openSavings(false);
      fireEvent.click(within(screen.getByRole("list", { name: "AI Credits" })).getAllByRole("button")[1]!);
      await screen.findByRole("region", { name: "Savings detail" });
      screen.getByText(/^Price versions/).closest("details")!.setAttribute("open", "");

      await expectNoViolations();
    });

    it("a Simulated row's detail", async () => {
      await openSavings(false);
      fireEvent.click(within(screen.getByRole("list", { name: "Simulated savings" })).getByRole("button"));
      await screen.findByRole("region", { name: "Savings detail" });

      await expectNoViolations();
    });

    it("every amount unknown, with sessions left out", async () => {
      backend = { ...backend, savings: makeSavingsReport({ opportunities: [UNPRICED_ROW], simulated: [], sessionsLeftOut: [{ providerId: "vscode", reason: "over the session limit", sessions: 3 }] }) };
      await openSavings(false);

      await expectNoViolations();
    });
  });

  it("TurnInspector", async () => {
    await openAnalyzeSession();
    fireEvent.click(screen.getByRole("button", { name: "Inspect request/response" }));
    await screen.findByText("Request · round 0");

    await expectNoViolations();
  });

  it("SystemPromptInspector, in each format", async () => {
    await openAnalyzeSession();
    fireEvent.click(screen.getByRole("tab", { name: "System prompt" }));
    fireEvent.click(screen.getByRole("button", { name: "Open system prompt inspector" }));
    await screen.findByRole("button", { name: /rules/i });
    await expectNoViolations();

    fireEvent.click(screen.getByLabelText("Raw"));
    await expectNoViolations();
    fireEvent.click(screen.getByLabelText("Icicle"));
    await expectNoViolations();
  });

  // "View as table" (§3.5): every chart's table twin passes axe too.
  function viewAllChartsAsTables(): number {
    const toggles = screen.getAllByRole("button", { name: "View as table" });
    for (const toggle of toggles) fireEvent.click(toggle);
    return toggles.length;
  }

  it("Dashboard, every chart viewed as a table", async () => {
    await openAnalyzeSession();
    fireEvent.click(screen.getByRole("tab", { name: "Dashboard" }));
    await screen.findByRole("group", { name: "AI Credits" });

    const count = viewAllChartsAsTables();

    expect(count).toBeGreaterThan(1);
    expect(screen.getAllByRole("table", { name: /./ }).length).toBeGreaterThanOrEqual(count);
    await expectNoViolations();
  });

  it("Tool audit, every chart viewed as a table", async () => {
    await openAnalyzeSession();
    fireEvent.click(screen.getByRole("tab", { name: "Tool audit" }));
    await screen.findByRole("group", { name: "Failure rate" });

    viewAllChartsAsTables();

    await expectNoViolations();
  });

  it("All sessions, every chart viewed as a table", async () => {
    await openAnalyzeSession();
    fireEvent.click(screen.getByRole("tab", { name: "All sessions" }));
    await screen.findByRole("table", { name: "Sessions" });

    viewAllChartsAsTables();

    await expectNoViolations();
  });

  it("the AI Credits sparkline viewed as a table", async () => {
    await openAnalyzeSession();

    fireEvent.click(screen.getByRole("button", { name: "View as table" }));

    expect(screen.getByRole("table", { name: "AI Credits per turn" })).toBeInTheDocument();
    await expectNoViolations();
  });

  it("the system prompt icicle viewed as a table", async () => {
    await openAnalyzeSession();
    fireEvent.click(screen.getByRole("tab", { name: "System prompt" }));
    fireEvent.click(screen.getByRole("button", { name: "Open system prompt inspector" }));
    await screen.findByRole("button", { name: /rules/i });
    fireEvent.click(screen.getByLabelText("Icicle"));

    fireEvent.click(screen.getByRole("button", { name: "View as table" }));

    expect(screen.getByRole("table", { name: "Prompt composition" })).toBeInTheDocument();
    await expectNoViolations();
  });

  it("AdviceExportDialog, with its preview", async () => {
    await openAnalyzeSession();
    fireEvent.click(screen.getByRole("checkbox", { name: /Fix the bug/ }));
    fireEvent.click(screen.getByRole("button", { name: "Export advice" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Preview" }));

    await expectNoViolations();
  });

  // MS7 (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/monthly-allowance-standalone.md §4.7, board A11y.dc.html): the
  // gauge in the header in each state, the details dialog and the settings
  // dialog, with a server 400 on two fields.
  describe("monthly allowance", () => {
    async function headerWithGauge(answer: ReturnType<typeof knownAnswer>) {
      vi.mocked(allowanceClient.getMonthlyAllowance).mockResolvedValue(answer);
      render(
        <AppHeader
          mode="analyze"
          onModeChange={vi.fn()}
          hasConfigWarnings={false}
          onConfigClick={vi.fn()}
          providers={[{ id: "vscode", label: "VS Code (local Copilot Chat)", available: true }]}
          activeProviderId="vscode"
          onProviderChange={vi.fn()}
          allowance={<MonthlyAllowance narrow={false} />}
        />,
      );
      return screen.findByRole("button", { name: /AI Credits this month|Near limit|Over the allowance|Set monthly allowance/ });
    }

    it.each([
      ["normal", knownAnswer],
      ["partial near", atLeastNearAnswer],
      ["over", overAnswer],
      ["unknown", unknownAnswer],
      ["no source", noSourceAnswer],
      ["not set", notSetAnswer],
    ])("the header gauge: %s", async (_state, answer) => {
      await headerWithGauge(answer());

      await expectNoViolations();
    });

    it("the narrow gauge", async () => {
      vi.mocked(allowanceClient.getMonthlyAllowance).mockResolvedValue(atLeastNearAnswer());
      render(<MonthlyAllowance narrow />);
      await screen.findByRole("button", { name: /Near limit/ });

      await expectNoViolations();
    });

    it.each([
      ["partial near", atLeastNearAnswer],
      ["over", overAnswer],
      ["unknown", unknownAnswer],
      ["no source", noSourceAnswer],
    ])("the details dialog: %s", async (_state, answer) => {
      fireEvent.click(await headerWithGauge(answer()));
      await screen.findByRole("dialog", { name: "Monthly allowance" });

      await expectNoViolations();
    });

    it("the settings dialog, and with a server 400 on two fields", async () => {
      vi.mocked(allowanceClient.setMonthlyAllowance).mockRejectedValue(
        new allowanceClient.AllowanceSettingsRejected(
          { aiCredits: "Allowance must be above 0 and at most 1,000,000,000.", resetDay: "Reset day must be a whole number from 1 to 28." },
          [],
        ),
      );
      fireEvent.click(await headerWithGauge(notSetAnswer()));
      await screen.findByRole("dialog", { name: "Monthly allowance" });
      await expectNoViolations();

      fireEvent.change(screen.getByLabelText("Monthly allowance (AI Credits)"), { target: { value: "0" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByText("Nothing was saved. The gauge is unchanged.");

      await expectNoViolations();
    });
  });

  // MC12 (mcp-client-setup.md §5.6.1, board A11y.dc.html): the open dialog in
  // each state, in both color modes of the ledger theme.
  describe("Connect an agent dialog", () => {
    beforeEach(() => {
      window.localStorage.clear();
      vi.mocked(mcpSetupClient.fetchMcpSetup).mockResolvedValue(mcpSetupResponse());
    });
    afterEach(() => {
      delete document.documentElement.dataset.colorMode;
      vi.unstubAllGlobals();
    });

    async function openDialog(tab?: string) {
      render(<ConnectAgent />);
      fireEvent.click(screen.getByRole("button", { name: "Connect an agent" }));
      await screen.findByRole("dialog", { name: "Connect an agent" });
      await screen.findByRole("group", { name: /^Setup (command|JSON) for/ });
      if (tab) fireEvent.click(screen.getByRole("tab", { name: tab }));
    }

    it.each(["light", "dark"])("the closed button and the dialog on Claude Code, %s", async (mode) => {
      document.documentElement.dataset.colorMode = mode;
      await openDialog();

      await expectNoViolations();
    });

    it("the Cursor tab, with its install link and JSON", async () => {
      await openDialog("Cursor");
      await screen.findByRole("link", { name: "Add to Cursor" });

      await expectNoViolations();
    });

    it("loading", async () => {
      vi.mocked(mcpSetupClient.fetchMcpSetup).mockReturnValue(new Promise(() => undefined));
      render(<ConnectAgent />);
      fireEvent.click(screen.getByRole("button", { name: "Connect an agent" }));
      await screen.findByText("Loading setup details…");

      await expectNoViolations();
    });

    it("an API error, with the command still shown", async () => {
      vi.mocked(mcpSetupClient.fetchMcpSetup).mockRejectedValue(new Error("status 500"));
      render(<ConnectAgent />);
      fireEvent.click(screen.getByRole("button", { name: "Connect an agent" }));
      await screen.findByRole("alert");

      await expectNoViolations();
    });

    it("the narrow dialog, with a select in place of the tabs", async () => {
      vi.stubGlobal(
        "matchMedia",
        vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
      );
      await openDialog();
      expect(screen.getByRole("combobox", { name: "Agent" })).toBeInTheDocument();

      await expectNoViolations();
    });
  });

  it("ConfigWarningBanner, with the extension's Fix buttons", async () => {
    backend = { ...backend, warnings: [loggingWarning], profile: extensionProfile };
    setHostCapabilities({
      copyToClipboard: vi.fn().mockResolvedValue(undefined),
      openSetting: vi.fn().mockResolvedValue(undefined),
      openTextDocument: vi.fn().mockResolvedValue(undefined),
    });
    render(<App />);
    await screen.findByRole("button", { name: /^Enable / });

    await expectNoViolations();
  });

  it("first run: no sessions yet (empty state)", async () => {
    backend = { ...backend, sessions: [], warnings: [loggingWarning] };
    render(<App />);
    fireEvent.click(screen.getByLabelText("Analyze"));
    await screen.findByRole("heading", { name: "No Copilot Chat sessions found yet" });

    await expectNoViolations();
  });

  it("loading, with the header held for the profile", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
      render(<App />);
      await act(async () => {
        vi.advanceTimersByTime(400);
      });
      expect(screen.getAllByTestId("async-skeleton").length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
    await expectNoViolations();
  });

  // Phase 14 step 14.7: a session replayed on another model (boards 1, 2, 4).
  describe("session replay", () => {
    it("Analyze mode, a session replayed: the picker, the strip, the Simulated columns and the turn note, then the summary panel", async () => {
      backend.replayable = true;
      backend.profile = {
        productId: "standalone",
        displayName: "Agent Cost Analyzer",
        version: "0.9.0",
        features: { providerSelect: true, crossProviderInsights: true, settingFixes: false, openInEditor: false, sessionSidebar: false, vendorSimulation: true, costAnalysis: false, projectsAndBilling: false, sessionReplay: true, savingsReport: true, monthlyAllowance: false },
      };
      await openAnalyzeSession();
      const picker = await screen.findByLabelText("Replay on");
      await expectNoViolations();
      fireEvent.change(picker, { target: { value: "claude-sonnet-5.5" } });
      await screen.findByRole("region", { name: "Replay summary" });
      await screen.findByRole("region", { name: "Simulated on claude-sonnet-5.5" });
      await expectNoViolations();

      fireEvent.click(screen.getByRole("button", { name: "Columns" }));
      await expectNoViolations();

      fireEvent.click(screen.getByRole("button", { name: "Replay summary" }));
      await screen.findByRole("dialog");
      await expectNoViolations();
    });

    it("the replay table with a turn not replayed, a failed self-check and an unpriced replay", async () => {
      const replay = makeReplay({
        selfCheck: { model: "claude-opus-5.5", models: ["claude-opus-5.5"], requests: 40, matching: 37, readTolerancePercent: 5, passed: false },
        pricing: { channel: null, reason: "No price channel is known, so nothing simulated is priced.", asOf: "2026-10-21", requested: "session-channel" },
      });
      render(
        <main>
          <ReplaySummaryStrip replay={replay} vendorName="Anthropic" onOpenSummary={vi.fn()} onPricingChange={vi.fn()} />
          <TurnsTable turns={[0, 1, 2].map((index) => makeTurn({ index }))} selectedTurnIndex={0} onSelectTurn={vi.fn()} replay={replay} />
        </main>,
      );
      await expectNoViolations();
    });

    // Step 10.19 (SA13): the four states of the approved mock-ups.
    describe("subagent runs", () => {
      const reason = "The subagent log runSubagent-Plan this turn started is missing.";
      const states = {
        known: makeTurnWithRuns([makeRun(), makeRun({ id: "call_2", agentName: "Plan", costAiCredits: { known: true, value: 11.95 } })]),
        "0.00 run": makeTurnWithRuns([makeRun({ roundsCount: 0, costAiCredits: { known: true, value: 0 } })]),
        unknown: makeTurnWithRuns([makeRun()], { unreadReason: reason }),
        "matched by time": makeTurnWithRuns([makeRun({ attribution: "timestamp" })]),
      };

      it.each(Object.entries(states))("the turns table, explanation block, drawer line and inspector note: %s", async (_name, turn) => {
        render(
          <main>
            <TurnsTable turns={[makeTurn({ index: 1 }), turn]} selectedTurnIndex={1} onSelectTurn={vi.fn()} />
            <TurnMetrics turns={[turn]} turnIndex={0} columns={["output"]} />
            <ExplanationPanel turn={turn} mode="analyze" />
            <TurnInspector sessionId="s" turnIndex={2} turn={turn} usageDataAvailable={false} onClose={vi.fn()} />
          </main>,
        );
        await expectNoViolations();
      });

      it.each([
        ["known", { runs: 3, costAiCredits: { known: true as const, value: 54.65 } }],
        ["unknown", { runs: 1, costAiCredits: { known: false as const, reason } }],
      ])("the KPI tile sub-line: %s", async (_name, spend) => {
        render(
          <main>
            <SessionKpiTiles turns={[makeTurn()]} subagentSpend={spend} />
          </main>,
        );
        await expectNoViolations();
      });
    });

    it("the not replayable, loading and error states", async () => {
      vi.useFakeTimers();
      try {
        render(
          <main>
            <ReplayStatus status="idle" model={null} onCancel={vi.fn()} onRetry={vi.fn()} />
            <ReplayStatus status="error" errorStatus={404} error="This provider's logs can't be replayed yet." model="claude-sonnet-5.5" onCancel={vi.fn()} onRetry={vi.fn()} />
            <ReplayStatus status="error" error="network error" model="claude-sonnet-5.5" onCancel={vi.fn()} onRetry={vi.fn()} />
            <ReplayStatus status="loading" model="claude-sonnet-5.5" onCancel={vi.fn()} onRetry={vi.fn()} />
          </main>,
        );
        act(() => {
          vi.advanceTimersByTime(300);
        });
      } finally {
        vi.useRealTimers();
      }
      await expectNoViolations();
    });
  });

  it("error, partial and cancelled AsyncView states", async () => {
    render(
      <main>
        <AsyncView
          status="error"
          loadingText="Loading…"
          error={{ title: "Couldn't load the session list", details: "SQLITE_BUSY", onRetry: vi.fn() }}
        />
        <AsyncView status="ready" loadingText="Loading…" partial="AI Credits are unknown for 1 of 4 sessions.">
          <p>totals</p>
        </AsyncView>
        <AsyncView status="empty" loadingText="Loading…" empty={cancelledEmptyState(vi.fn())} />
      </main>,
    );

    await expectNoViolations();
  });

  describe("narrow and medium panels", () => {
    function panelWidth(width: number) {
      vi.stubGlobal(
        "ResizeObserver",
        class {
          constructor(private readonly callback: ResizeObserverCallback) {}
          observe(target: Element) {
            this.callback([{ target, contentRect: { width } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver);
          }
          unobserve() {}
          disconnect() {}
        },
      );
    }

    it("640 px, with the details drawer open", async () => {
      panelWidth(640);
      await openAnalyzeSession();
      fireEvent.click(screen.getByRole("button", { name: "Details" }));
      await waitFor(() => expect(screen.getByRole("region", { name: /details/ })).toBeInTheDocument());

      await expectNoViolations();
    });

    // Step 15.9 (board 2b): the Compare tab's priority columns and a row's
    // details drawer.
    it("640 px, the Compare tab with a row's details open", async () => {
      panelWidth(640);
      backend.profile = {
        productId: "standalone",
        displayName: "Agent Cost Analyzer",
        version: "0.9.0",
        features: { providerSelect: true, crossProviderInsights: true, settingFixes: false, openInEditor: false, sessionSidebar: false, vendorSimulation: false, costAnalysis: true, projectsAndBilling: true, sessionReplay: false, savingsReport: false, monthlyAllowance: false },
      };
      await openAnalyzeSession();
      fireEvent.change(screen.getByRole("combobox", { name: /^view$/i }), { target: { value: "dashboard" } });
      await screen.findByRole("group", { name: "AI Credits" });
      fireEvent.change(screen.getByRole("combobox", { name: "Dashboard view" }), { target: { value: "compare" } });
      fireEvent.click(within(screen.getByRole("radiogroup", { name: "Group by" })).getByRole("radio", { name: "Repository" }));
      fireEvent.click((await screen.findAllByRole("button", { name: /^Details for / }))[0]!);
      await expectNoViolations();
    });

    it("900 px, with the right column's drawer open", async () => {
      panelWidth(900);
      await openAnalyzeSession();
      fireEvent.click(screen.getByRole("button", { name: "Details" }));

      await expectNoViolations();
    });
  });
});

// Ledger v2 step 6 (docs/plans/ledger-v2/design-system/migration.md). jsdom
// does not resolve a stylesheet's font sizes through the cascade, so these
// read the declarations in the two stylesheets (the pattern of
// theme-roles.test.ts); the computed-styles Playwright spec covers the
// resolved values in a browser.
describe("type", () => {
  // `?raw` CSS imports come back empty under this vitest config, so read the files.
  const sheets = ["theme.css", "theme-vscode.css"].map((name) => readFileSync(path.join(import.meta.dirname, name), "utf-8"));
  const declarations = sheets.flatMap((css) => parseRules(css).flatMap((rule) => rule.declarations.map(([property, value]) => ({ rule, property, value }))));
  const declared = (selector: string, property: string): string[] =>
    declarations.filter((entry) => entry.rule.selectors.includes(selector) && entry.property === property).map((entry) => entry.value);

  it("sets no font size under 11px", () => {
    const sizes = declarations
      .filter((entry) => entry.property === "font-size" && /^[\d.]+px$/.test(entry.value) && parseFloat(entry.value) < 11)
      .map((entry) => `${entry.rule.selectors.join(", ")}: ${entry.value}`);
    expect(sizes).toEqual([]);
  });

  it("sets the KPI value and numeric table cells in tabular figures", () => {
    expect(declared(".stat-tile-value", "font-variant-numeric")).toEqual(["tabular-nums"]);
    expect(declared("td.num", "font-variant-numeric")).toEqual(["tabular-nums"]);
  });
});
