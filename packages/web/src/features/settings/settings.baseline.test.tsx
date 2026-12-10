// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 3: the settings baseline run against the feature folder
// alone, in the shell's header and banner, over an in-memory transport and
// route (no App, no fetch). The expectations are the phase 0 baseline's own.
// The Connect an agent dialog is the shell's: it reads a standalone-only
// route past the API client, so its two cases stay in the App baseline.
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import type { ConfigWarning, MonthlyAllowanceAnswer } from "@agent-cost-analyzer/domain";
import { atLeastNearAnswer, nearAnswer, noSourceAnswer, notSetAnswer, unknownAnswer } from "../../test-support/allowance-fixture.js";
import { renderFeature } from "../../test-support/feature-harness.js";
import {
  configStatus,
  expectAllowanceDetails,
  expectAllowanceGauge,
  expectAtLeastTotal,
  expectColourThemeFollowsChoice,
  expectConfigBannerFlow,
  expectHeaderControls,
  expectNoCopilotLogs,
  expectNoGaugeYet,
  expectSetAllowanceForm,
  expectUnknownTotal,
  loggingWarning,
} from "../../test-support/settings-expectations.js";
import { SettingsInShell } from "../../test-support/settings-shell.js";

function mount(options: { allowance?: MonthlyAllowanceAnswer; warnings?: ConfigWarning[] } = {}) {
  return renderFeature(() => <SettingsInShell />, {
    hash: "#/learn",
    answers: { getConfigStatus: configStatus(options.warnings), getMonthlyAllowance: options.allowance ?? nearAnswer() },
  });
}

async function openAnalyze(feature: ReturnType<typeof mount>) {
  await feature.user.click(await screen.findByLabelText("Analyze"));
}

describe("feature baseline: settings, alone over an in-memory transport and route", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("shows the header controls: retention threshold, connect button, server status and a clean config tag", async () => {
    mount();

    await expectHeaderControls();
  });

  it("offers a colour theme of Auto, Light and Dark, and follows the choice", async () => { // codespell:ignore colour
    const feature = mount();
    await screen.findByText("Agent Cost Analyzer");

    await expectColourThemeFollowsChoice(feature.user);
  });

  it("turns Config into a button when a setting needs fixing, and shows the warning with its steps; without a host there are no Fix buttons", async () => {
    const feature = mount({ warnings: [loggingWarning] });

    await expectConfigBannerFlow(feature.user);
  });

  it("shows the allowance gauge in Analyze mode only, with used, limit, level and days left", async () => {
    const feature = mount();
    await screen.findByLabelText("Analyze");
    expectNoGaugeYet();

    await openAnalyze(feature);

    await expectAllowanceGauge();
  });

  it("opens the allowance details: figures, period, coverage, source and what is not counted", async () => {
    const feature = mount();
    await openAnalyze(feature);

    await expectAllowanceDetails(feature.user);
  });

  it("says 'at least' when some sessions have no cost data, and 'unknown' when none has, never 0", async () => {
    const feature = mount({ allowance: atLeastNearAnswer() });
    await openAnalyze(feature);

    await expectAtLeastTotal(feature.user);
  });

  it("shows an unknown total as unknown, with the reason", async () => {
    const feature = mount({ allowance: unknownAnswer() });
    await openAnalyze(feature);

    await expectUnknownTotal(feature.user);
  });

  it("says no Copilot logs were found, rather than 0 credits used", async () => {
    const feature = mount({ allowance: noSourceAnswer() });
    await openAnalyze(feature);

    await expectNoCopilotLogs();
  });

  it("asks to set an allowance when none is set, with its three fields and Cancel", async () => {
    const feature = mount({ allowance: notSetAnswer() });
    await openAnalyze(feature);

    await expectSetAllowanceForm(feature.user);
  });
});
