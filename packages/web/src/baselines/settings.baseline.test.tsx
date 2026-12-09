// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the settings surfaces of the standalone
// app (header, config banner, colour theme, monthly allowance, Connect an // codespell:ignore colour
// agent). Must stay green through phases 2 and 3 (routes, feature split), so
// it asserts visible content only and reaches each surface by user actions.
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConfigWarning, MonthlyAllowanceAnswer } from "@agent-cost-analyzer/domain";
import { atLeastNearAnswer, nearAnswer, noSourceAnswer, notSetAnswer, unknownAnswer } from "../test-support/allowance-fixture.js";
import { mcpSetupResponse } from "../test-support/mcp-setup-fixture.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";
import { dashboardProfile } from "./dashboard-profile.js";

const profile = { ...dashboardProfile, features: { ...dashboardProfile.features, monthlyAllowance: true } };
const loggingWarning: ConfigWarning = {
  code: "logging-disabled",
  severity: "required",
  settingId: "github.copilot.chat.agentDebugLog.fileLogging.enabled",
  currentValue: false,
  recommendedValue: true,
  message: "GitHub Copilot Chat debug logging is disabled.",
  helpSteps: ["Open VS Code settings.", "Turn it on."],
};

// The allowance's period and figures come in the server's answer, so nothing
// here reads the clock; the setup details are the one request that bypasses
// the transport, which is why those tests stub the global fetch.
function renderApp(options: { allowance?: MonthlyAllowanceAnswer; warnings?: ConfigWarning[] } = {}) {
  return renderBaselineApp({
    profile,
    routes: standaloneBaselineRoutes({
      "/api/sessions": [],
      "/api/monthly-allowance": options.allowance ?? nearAnswer(),
      "/api/config/status": { checkedAt: "2026-08-08T00:00:00.000Z", vscodeUserSettingsPath: "/x", loggingEnabled: !options.warnings?.length, maxRetainedSessionLogs: 200, minRetainedSessionLogsThreshold: 200, warnings: options.warnings ?? [] },
    }),
  });
}

function stubSetupDetails(answer: "ok" | "fails") {
  vi.stubGlobal("fetch", vi.fn(() => (answer === "ok" ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(mcpSetupResponse()) }) : Promise.reject(new Error("offline")))));
}

async function openAnalyze(app: ReturnType<typeof renderApp>) {
  await app.user.click(await screen.findByLabelText("Analyze"));
}

describe("baseline: settings surfaces", () => {
  afterEach(() => {
    resetBaselineApp();
    window.localStorage.clear();
  });

  it("shows the header controls: retention threshold, connect button, server status and a clean config tag", async () => {
    renderApp();

    expect(await screen.findByText("Agent Cost Analyzer")).toBeInTheDocument();
    expect(screen.getByLabelText("Retention threshold")).toHaveValue(200);
    expect(screen.getByRole("button", { name: "Connect an agent" })).toBeInTheDocument();
    expect(await screen.findByText("status: ok · v0.1.0")).toBeInTheDocument();
    expect(screen.getByText(/Config ✓/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Config" })).not.toBeInTheDocument();
  });

  it("offers a colour theme of Auto, Light and Dark, and follows the choice", async () => { // codespell:ignore colour
    const app = renderApp();
    await screen.findByText("Agent Cost Analyzer");

    const theme = screen.getByRole("radiogroup", { name: "Colour theme" }); // codespell:ignore colour
    expect(within(theme).getByLabelText("Auto")).toBeChecked();
    await app.user.click(within(theme).getByLabelText("Dark"));

    expect(within(theme).getByLabelText("Dark")).toBeChecked();
    expect(within(theme).getByLabelText("Auto")).not.toBeChecked();
  });

  it("turns Config into a button when a setting needs fixing, and shows the warning with its steps; the standalone app has no Fix buttons", async () => {
    const app = renderApp({ warnings: [loggingWarning] });

    await app.user.click(await screen.findByRole("button", { name: "Config" }));

    const banner = screen.getByRole("alert");
    expect(banner).toHaveTextContent("GitHub Copilot Chat debug logging is disabled.");
    expect(banner).toHaveTextContent("github.copilot.chat.agentDebugLog.fileLogging.enabled: current false, recommended true");
    expect(within(banner).getAllByRole("listitem").map((step) => step.textContent)).toEqual(["Open VS Code settings.", "Turn it on."]);
    expect(within(banner).queryByRole("button", { name: /^Enable / })).not.toBeInTheDocument();
    await app.user.click(within(banner).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the allowance gauge in Analyze mode only, with used, limit, level and days left", async () => {
    const app = renderApp();
    await screen.findByLabelText("Analyze");
    expect(screen.queryByRole("button", { name: /AI Credits this month/ })).not.toBeInTheDocument();

    await openAnalyze(app);

    const gauge = await screen.findByRole("button", { name: /AI Credits this month/ });
    expect(gauge).toHaveAccessibleName("812.40 of 1,000 AI Credits · near limit. Near limit. AI Credits this month: 812.40 of 1,000 allowance, 81 percent, 12 days left, 20 of 20 sessions this month have cost data.");
  });

  it("opens the allowance details: figures, period, coverage, source and what is not counted", async () => {
    const app = renderApp();
    await openAnalyze(app);

    await app.user.click(await screen.findByRole("button", { name: /AI Credits this month/ }));

    const dialog = await screen.findByRole("dialog", { name: /Monthly allowance/ });
    expect(dialog).toHaveTextContent("81 % of the allowance used");
    expect(dialog).toHaveTextContent("Up to 187.60 AI Credits remain");
    expect(dialog).toHaveTextContent("Period2026-11-01 to 2026-11-30 (Europe/Tallinn)");
    expect(dialog).toHaveTextContent("Coverage20 of 20 sessions this month have cost data");
    expect(dialog).toHaveTextContent("Copilot Chat14 of 14568.68");
    expect(dialog).toHaveTextContent("Spend made elsewhere: github.com chat, the cloud agent, other machines.");
    expect(within(dialog).getAllByRole("button").map((button) => button.textContent)).toEqual(["Close", "Recount", "Change allowance"]);
  });

  it("says 'at least' when some sessions have no cost data, and 'unknown' when none has, never 0", async () => {
    const partial = renderApp({ allowance: atLeastNearAnswer() });
    await openAnalyze(partial);
    expect(await screen.findByRole("button", { name: /at least 812.40 of 1,000/ })).toHaveTextContent("at least 812.40 of 1,000 AI Credits · near limit");
    await partial.user.click(screen.getByRole("button", { name: /AI Credits this month/ }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("The total may be higher: sessions without cost data are not counted.");
  });

  it("shows an unknown total as unknown, with the reason", async () => {
    const app = renderApp({ allowance: unknownAnswer() });
    await openAnalyze(app);

    await app.user.click(await screen.findByRole("button", { name: /AI Credits this month: unknown/ }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("No session this month has cost data, so no total is shown. Unknown is not 0.");
    expect(dialog).toHaveTextContent("Copilot Chat0 of 6unknown");
  });

  it("says no Copilot logs were found, rather than 0 credits used", async () => {
    const app = renderApp({ allowance: noSourceAnswer() });
    await openAnalyze(app);

    expect(await screen.findByRole("button", { name: /no Copilot logs/ })).toHaveTextContent("AI Credits this month: no Copilot logs");
  });

  it("asks to set an allowance when none is set, with its three fields and Cancel", async () => {
    const app = renderApp({ allowance: notSetAnswer() });
    await openAnalyze(app);

    await app.user.click(await screen.findByRole("button", { name: "Set monthly allowance" }));

    const dialog = await screen.findByRole("dialog", { name: /Monthly allowance/ });
    for (const field of ["Monthly allowance (AI Credits)", "Reset day (1 to 28)", "Warn at (percent of allowance)"]) {
      expect(within(dialog).getByRole("textbox", { name: field })).toBeInTheDocument();
    }
    expect(within(dialog).getByRole("textbox", { name: "Reset day (1 to 28)" })).toHaveValue("1");
    expect(within(dialog).getByRole("textbox", { name: "Warn at (percent of allowance)" })).toHaveValue("80");
    expect(within(dialog).getAllByRole("button").map((button) => button.textContent)).toEqual(["Remove allowance", "Cancel", "Save"]);
  });

  it("opens Connect an agent on the Claude Code tab with its one-command install", async () => {
    stubSetupDetails("ok");
    const app = renderApp();

    await app.user.click(await screen.findByRole("button", { name: "Connect an agent" }));

    const dialog = await screen.findByRole("dialog", { name: "Connect an agent" });
    expect(within(dialog).getAllByRole("tab").map((tab) => [tab.textContent, tab.getAttribute("aria-selected")])).toEqual([
      ["Claude Code", "true"], ["Claude Desktop", "false"], ["Cursor", "false"], ["VS Code", "false"], ["VS Code Insiders", "false"], ["Codex CLI", "false"], ["Gemini CLI", "false"],
    ]);
    expect(dialog).toHaveTextContent("npx agent-cost-analyzer mcp install --client claude-code");
    expect(await within(dialog).findByText("claude mcp add --scope user agent-cost-analyzer -- npx -y --prefer-offline agent-cost-analyzer mcp")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Version 1.1.0 · runs the latest release through npx");
    await app.user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the install command and says the setup details could not load, when they cannot", async () => {
    stubSetupDetails("fails");
    const app = renderApp();

    await app.user.click(await screen.findByRole("button", { name: "Connect an agent" }));

    const dialog = await screen.findByRole("dialog", { name: "Connect an agent" });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Could not load the setup details. The command above does not need them. Try again");
    expect(dialog).toHaveTextContent("npx agent-cost-analyzer mcp install --client claude-code");
  });
});
