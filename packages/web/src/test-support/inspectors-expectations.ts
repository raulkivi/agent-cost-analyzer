// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The inspectors baseline's fixture and expectations, shared by its two
// mounts: the whole App (baselines/inspectors.baseline.test.tsx, phase 0)
// and the feature folder alone (features/inspectors/inspectors.baseline.test.tsx,
// phase 3). Both must show the same headings, rounds and prompt structure.
// No mounting here.
import { screen } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import type { Session, TurnInspectorDetail } from "@agent-cost-analyzer/domain";
import { makeTurn } from "./turn-fixture.js";

type User = ReturnType<typeof userEvent.setup>;

export const PROMPT_TEXT = "Intro text.\n<securityRequirements>Follow OWASP.</securityRequirements>\n<skills><skill><name>graphify</name><description>Graph things.</description></skill></skills>";

export const detail: TurnInspectorDetail = {
  turnIndex: 0,
  userMessage: [{ kind: "text", text: "Fix the flaky test." }],
  rounds: [
    {
      request: {
        index: 0,
        addedMessages: [{ kind: "text", text: "system: you are an agent" }, { placeholder: true, kind: "file", sizeBytes: 7168 }],
        toolCalls: [{ name: "read_file", args: [{ kind: "text", text: "src/foo.ts" }], result: [{ placeholder: true, kind: "file", path: "src/foo.ts", sizeBytes: 14540 }] }],
      },
      response: { index: 0, response: [{ kind: "text", text: "I read the file." }], reasoning: [{ kind: "text", text: "Let me check the file first." }] },
    },
    {
      request: { index: 1, addedMessages: [{ kind: "text", text: "tool result" }], toolCalls: [] },
      response: { index: 1, response: [{ kind: "text", text: "Done." }], reasoning: [{ kind: "text", text: "[encrypted]" }] },
    },
  ],
};

export const summary: Session = { id: "s1", mode: "analyze", title: "Fix the flaky test", model: "example-model", providerId: "vscode", usageDataAvailable: true, turns: [], turnCount: 1, costAiCredits: { known: true, value: 1 } };
export const full: Session = {
  ...summary,
  turns: [makeTurn({ index: 0, explanation: "Reads the file before editing." })],
  systemPrompt: [
    { kind: "built-in", label: "Built-in instructions", tokenCount: { known: true, value: 4000, estimated: true } },
    { kind: "repo-instructions", label: "AGENTS.md", tokenCount: { known: true, value: 1000 } },
    { kind: "skill-manifest", label: "Skills", tokenCount: { known: false, reason: "not captured" } },
  ],
  toolInventory: [
    { name: "read_file", loaded: true, invokedInTurns: [0] },
    { name: "run_in_terminal", loaded: true, invokedInTurns: [] },
    { name: "browser_click", loaded: false, invokedInTurns: [] },
  ],
};

export const NO_PROMPT_CAPTURED = "No system prompt captured for this session — enable agentDebugLog.fileLogging.enabled and reload VS Code.";

// The inspector is open on round 0 of the two-round turn.
export async function expectTurnInspectorRoundZero(): Promise<void> {
  expect(await screen.findByRole("heading", { name: "Turn 1 inspector" })).toBeInTheDocument();
  expect(await screen.findByText("Fix the flaky test.")).toBeInTheDocument();
  expect(screen.getByText("2 rounds in this turn")).toBeInTheDocument();
  expect(screen.getByLabelText("Round 0")).toBeChecked();
  expect(screen.getByText("Request · round 0")).toBeInTheDocument();
  expect(screen.getByText("read_file")).toBeInTheDocument();
  expect(screen.getByText("src/foo.ts")).toBeInTheDocument();
  expect(screen.getByText("src/foo.ts · 14.2 KB")).toBeInTheDocument();
  expect(screen.getByText("system: you are an agent")).toBeInTheDocument();
  expect(screen.getByText("7.0 KB")).toBeInTheDocument();
  expect(screen.getByText("Response · round 0")).toBeInTheDocument();
  expect(screen.getByText("I read the file.")).toBeInTheDocument();
  expect(screen.getByText("Let me check the file first.")).toBeInTheDocument();
}

// Round 1, whose withheld reasoning is said to be encrypted and not shown.
export async function expectOtherRoundWithEncryptedReasoning(user: User): Promise<void> {
  await screen.findByText("Request · round 0");

  await user.click(screen.getByLabelText("Round 1"));

  expect(screen.getByText("Request · round 1")).toBeInTheDocument();
  expect(screen.getByText("tool result")).toBeInTheDocument();
  expect(screen.getByText("Done.")).toBeInTheDocument();
  expect(screen.getByText("encrypted")).toBeInTheDocument();
  expect(screen.getByText("withheld by the provider")).toBeInTheDocument();
  expect(screen.queryByText("[encrypted]")).not.toBeInTheDocument();
}

export async function expectPrettyAndRawFormats(user: User): Promise<void> {
  await screen.findByText("Request · round 0");

  expect(screen.getByLabelText("Pretty")).toBeChecked();
  await user.click(screen.getByLabelText("Raw"));
  expect(screen.getByLabelText("Raw")).toBeChecked();
}

// A session that logged no usage data: nothing was captured, not an empty turn.
export async function expectNothingCaptured(): Promise<void> {
  expect(await screen.findByText("No request or response captured")).toBeInTheDocument();
  expect(screen.getByText("No request/response data captured for this session — enable agentDebugLog.fileLogging.enabled and reload VS Code.")).toBeInTheDocument();
}

export async function expectPromptStructureInReadableFormat(): Promise<void> {
  expect(await screen.findByRole("heading", { name: "System prompt inspector" })).toBeInTheDocument();
  expect(await screen.findByText("System prompt loaded.")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /^(Preamble|Security Requirements|Skills|graphify|Name|Description)$/ }).map((button) => button.textContent)).toEqual(["Preamble", "Security Requirements", "Skills", "graphify", "Name", "Description"]);
  expect(screen.getByLabelText("Readable")).toBeChecked();
  expect(screen.getByLabelText("Raw")).not.toBeChecked();
  expect(screen.getByLabelText("Icicle")).not.toBeChecked();
  expect(screen.getByText("Select a section on the left to see what it does.")).toBeInTheDocument();
}

export async function expectSectionDescribedWhenPicked(user: User): Promise<void> {
  await user.click(await screen.findByRole("button", { name: "Security Requirements" }));

  expect(screen.queryByText("Select a section on the left to see what it does.")).not.toBeInTheDocument();
  const description = screen.getByText("Component description").parentElement!;
  expect(description).toHaveTextContent("Security Requirements");
  expect(description).toHaveTextContent("Vigilance rules layered on top of the core instructions: watch for OWASP Top 10 issues in generated code");
  expect(description).toHaveTextContent("Sourced");
  expect(description).toHaveTextContent("https://github.com/microsoft/vscode-copilot-chat — anthropicPrompts.tsx");
}

export async function expectPromptLoadFailure(): Promise<void> {
  expect(await screen.findByText("Couldn't load the system prompt")).toBeInTheDocument();
  expect(screen.getByText(NO_PROMPT_CAPTURED)).toBeInTheDocument();
}
