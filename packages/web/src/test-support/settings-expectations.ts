// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The settings baseline's fixture and expectations, shared by its two mounts:
// the whole App (baselines/settings.baseline.test.tsx, phase 0) and the
// feature folder alone (features/settings/settings.baseline.test.tsx, phase
// 3). Both must show the same header controls, banner, gauge and dialogs. No
// mounting here.
import { screen, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import type { ConfigWarning } from "@agent-cost-analyzer/domain";

type User = ReturnType<typeof userEvent.setup>;

export const loggingWarning: ConfigWarning = {
  code: "logging-disabled",
  severity: "required",
  settingId: "github.copilot.chat.agentDebugLog.fileLogging.enabled",
  currentValue: false,
  recommendedValue: true,
  message: "GitHub Copilot Chat debug logging is disabled.",
  helpSteps: ["Open VS Code settings.", "Turn it on."],
};

// GET /api/config/status for the given warnings.
export const configStatus = (warnings: ConfigWarning[] = []) => ({
  checkedAt: "2026-08-08T00:00:00.000Z",
  vscodeUserSettingsPath: "/x",
  loggingEnabled: warnings.length === 0,
  maxRetainedSessionLogs: 200,
  minRetainedSessionLogsThreshold: 200,
  warnings,
});

export async function expectHeaderControls(): Promise<void> {
  expect(await screen.findByText("Agent Cost Analyzer")).toBeInTheDocument();
  expect(screen.getByLabelText("Retention threshold")).toHaveValue(200);
  expect(screen.getByRole("button", { name: "Connect an agent" })).toBeInTheDocument();
  expect(await screen.findByText("status: ok · v0.1.0")).toBeInTheDocument();
  expect(screen.getByText(/Config ✓/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Config" })).not.toBeInTheDocument();
}

export async function expectColourThemeFollowsChoice(user: User): Promise<void> {
  await user.click(screen.getByRole("button", { name: "Display" }));
  const theme = screen.getByRole("combobox", { name: "Color theme" }); // codespell:ignore colour
  expect(within(theme).getByRole("option", { name: "Auto" })).toHaveProperty("selected", true);
  await user.selectOptions(theme, "dark");

  expect(within(theme).getByRole("option", { name: "Dark" })).toHaveProperty("selected", true);
  expect(within(theme).getByRole("option", { name: "Auto" })).toHaveProperty("selected", false);
}

export async function expectConfigBannerFlow(user: User): Promise<void> {
  await user.click(await screen.findByRole("button", { name: "Config" }));

  const banner = screen.getByRole("alert");
  expect(banner).toHaveTextContent("GitHub Copilot Chat debug logging is disabled.");
  expect(banner).toHaveTextContent("github.copilot.chat.agentDebugLog.fileLogging.enabled: current false, recommended true");
  expect(within(banner).getAllByRole("listitem").map((step) => step.textContent)).toEqual(["Open VS Code settings.", "Turn it on."]);
  expect(within(banner).queryByRole("button", { name: /^Enable / })).not.toBeInTheDocument();
  await user.click(within(banner).getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
}

export function expectNoGaugeYet(): void {
  expect(screen.queryByRole("button", { name: /AI Credits this month/ })).not.toBeInTheDocument();
}

export async function expectAllowanceGauge(): Promise<void> {
  const gauge = await screen.findByRole("button", { name: /AI Credits this month/ });
  expect(gauge).toHaveAccessibleName("812.40 of 1,000 AI Credits · near limit. Near limit. AI Credits this month: 812.40 of 1,000 allowance, 81 percent, 12 days left, 20 of 20 sessions this month have cost data.");
}

export async function expectAllowanceDetails(user: User): Promise<void> {
  await user.click(await screen.findByRole("button", { name: /AI Credits this month/ }));

  const dialog = await screen.findByRole("dialog", { name: /Monthly allowance/ });
  expect(dialog).toHaveTextContent("81 % of the allowance used");
  expect(dialog).toHaveTextContent("Up to 187.60 AI Credits remain");
  expect(dialog).toHaveTextContent("Period2026-11-01 to 2026-11-30 (Europe/Tallinn)");
  expect(dialog).toHaveTextContent("Coverage20 of 20 sessions this month have cost data");
  expect(dialog).toHaveTextContent("Copilot Chat14 of 14568.68");
  expect(dialog).toHaveTextContent("Spend made elsewhere: github.com chat, the cloud agent, other machines.");
  expect(within(dialog).getAllByRole("button").map((button) => button.textContent)).toEqual(["Close", "Recount", "Change allowance"]);
}

export async function expectAtLeastTotal(user: User): Promise<void> {
  expect(await screen.findByRole("button", { name: /at least 812.40 of 1,000/ })).toHaveTextContent("at least 812.40 of 1,000 AI Credits · near limit");
  await user.click(screen.getByRole("button", { name: /AI Credits this month/ }));
  expect(await screen.findByRole("dialog")).toHaveTextContent("The total may be higher: sessions without cost data are not counted.");
}

export async function expectUnknownTotal(user: User): Promise<void> {
  await user.click(await screen.findByRole("button", { name: /AI Credits this month: unknown/ }));

  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("No session this month has cost data, so no total is shown. Unknown is not 0.");
  expect(dialog).toHaveTextContent("Copilot Chat0 of 6unknown");
}

export async function expectNoCopilotLogs(): Promise<void> {
  expect(await screen.findByRole("button", { name: /no Copilot logs/ })).toHaveTextContent("AI Credits this month: no Copilot logs");
}

export async function expectSetAllowanceForm(user: User): Promise<void> {
  await user.click(await screen.findByRole("button", { name: "Set monthly allowance" }));

  const dialog = await screen.findByRole("dialog", { name: /Monthly allowance/ });
  for (const field of ["Monthly allowance (AI Credits)", "Reset day (1 to 28)", "Warn at (percent of allowance)"]) {
    expect(within(dialog).getByRole("textbox", { name: field })).toBeInTheDocument();
  }
  expect(within(dialog).getByRole("textbox", { name: "Reset day (1 to 28)" })).toHaveValue("1");
  expect(within(dialog).getByRole("textbox", { name: "Warn at (percent of allowance)" })).toHaveValue("80");
  expect(within(dialog).getAllByRole("button").map((button) => button.textContent)).toEqual(["Remove allowance", "Cancel", "Save"]);
}

export async function expectConnectAgentDialog(user: User): Promise<void> {
  await user.click(await screen.findByRole("button", { name: "Connect an agent" }));

  const dialog = await screen.findByRole("dialog", { name: "Connect an agent" });
  expect(within(dialog).getAllByRole("tab").map((tab) => [tab.textContent, tab.getAttribute("aria-selected")])).toEqual([
    ["Claude Code", "true"], ["Claude Desktop", "false"], ["Cursor", "false"], ["VS Code", "false"], ["VS Code Insiders", "false"], ["Codex CLI", "false"], ["Gemini CLI", "false"],
  ]);
  expect(dialog).toHaveTextContent("npx agent-cost-analyzer mcp install --client claude-code");
  expect(await within(dialog).findByText("claude mcp add --scope user agent-cost-analyzer -- npx -y --prefer-offline agent-cost-analyzer mcp")).toBeInTheDocument();
  expect(dialog).toHaveTextContent("Version 1.1.0 · runs the latest release through npx");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
}

export async function expectSetupDetailsFailure(user: User): Promise<void> {
  await user.click(await screen.findByRole("button", { name: "Connect an agent" }));

  const dialog = await screen.findByRole("dialog", { name: "Connect an agent" });
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Could not load the setup details. The command above does not need them. Try again");
  expect(dialog).toHaveTextContent("npx agent-cost-analyzer mcp install --client claude-code");
}
