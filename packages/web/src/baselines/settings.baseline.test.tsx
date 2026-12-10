// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the settings surfaces of the standalone
// app (header, config banner, colour theme, monthly allowance, Connect an // codespell:ignore colour
// agent). Must stay green through phases 2 and 3 (routes, feature split), so
// it asserts visible content only and reaches each surface by user actions.
import { screen } from "@testing-library/react";
import { afterEach, describe, it, vi } from "vitest";
import type { ConfigWarning, MonthlyAllowanceAnswer } from "@agent-cost-analyzer/domain";
import { atLeastNearAnswer, nearAnswer, noSourceAnswer, notSetAnswer, unknownAnswer } from "../test-support/allowance-fixture.js";
import { mcpSetupResponse } from "../test-support/mcp-setup-fixture.js";
import {
  configStatus,
  expectAllowanceDetails,
  expectAllowanceGauge,
  expectAtLeastTotal,
  expectColourThemeFollowsChoice,
  expectConfigBannerFlow,
  expectConnectAgentDialog,
  expectHeaderControls,
  expectNoCopilotLogs,
  expectNoGaugeYet,
  expectSetAllowanceForm,
  expectSetupDetailsFailure,
  expectUnknownTotal,
  loggingWarning,
} from "../test-support/settings-expectations.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";
import { dashboardProfile } from "./dashboard-profile.js";

const profile = { ...dashboardProfile, features: { ...dashboardProfile.features, monthlyAllowance: true } };

// The allowance's period and figures come in the server's answer, so nothing
// here reads the clock; the setup details are the one request that bypasses
// the transport, which is why those tests stub the global fetch.
function renderApp(options: { allowance?: MonthlyAllowanceAnswer; warnings?: ConfigWarning[] } = {}) {
  return renderBaselineApp({
    profile,
    routes: standaloneBaselineRoutes({
      "/api/sessions": [],
      "/api/monthly-allowance": options.allowance ?? nearAnswer(),
      "/api/config/status": configStatus(options.warnings),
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

    await expectHeaderControls();
  });

  it("offers a colour theme of Auto, Light and Dark, and follows the choice", async () => { // codespell:ignore colour
    const app = renderApp();
    await screen.findByText("Agent Cost Analyzer");

    await expectColourThemeFollowsChoice(app.user);
  });

  it("turns Config into a button when a setting needs fixing, and shows the warning with its steps; the standalone app has no Fix buttons", async () => {
    const app = renderApp({ warnings: [loggingWarning] });

    await expectConfigBannerFlow(app.user);
  });

  it("shows the allowance gauge in Analyze mode only, with used, limit, level and days left", async () => {
    const app = renderApp();
    await screen.findByLabelText("Analyze");
    expectNoGaugeYet();

    await openAnalyze(app);

    await expectAllowanceGauge();
  });

  it("opens the allowance details: figures, period, coverage, source and what is not counted", async () => {
    const app = renderApp();
    await openAnalyze(app);

    await expectAllowanceDetails(app.user);
  });

  it("says 'at least' when some sessions have no cost data, and 'unknown' when none has, never 0", async () => {
    const partial = renderApp({ allowance: atLeastNearAnswer() });
    await openAnalyze(partial);

    await expectAtLeastTotal(partial.user);
  });

  it("shows an unknown total as unknown, with the reason", async () => {
    const app = renderApp({ allowance: unknownAnswer() });
    await openAnalyze(app);

    await expectUnknownTotal(app.user);
  });

  it("says no Copilot logs were found, rather than 0 credits used", async () => {
    const app = renderApp({ allowance: noSourceAnswer() });
    await openAnalyze(app);

    await expectNoCopilotLogs();
  });

  it("asks to set an allowance when none is set, with its three fields and Cancel", async () => {
    const app = renderApp({ allowance: notSetAnswer() });
    await openAnalyze(app);

    await expectSetAllowanceForm(app.user);
  });

  it("opens Connect an agent on the Claude Code tab with its one-command install", async () => {
    stubSetupDetails("ok");
    const app = renderApp();

    await expectConnectAgentDialog(app.user);
  });

  it("keeps the install command and says the setup details could not load, when they cannot", async () => {
    stubSetupDetails("fails");
    const app = renderApp();

    await expectSetupDetailsFailure(app.user);
  });
});
