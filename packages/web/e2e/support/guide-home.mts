// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// What the guide screenshots add to the demo fixture home: Copilot's settings
// in the state a shot needs, and one session with a system prompt that has
// parts to show. Sample text only; the shared fixture and its asserted figures
// stay as they are.
import { appendFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEMO_UNUSED_TOOLS_SESSIONS } from "./demo-fixture-home.mts";

export const GUIDE_SESSION = DEMO_UNUSED_TOOLS_SESSIONS[0];

const RETENTION_KEY = "github.copilot.chat.agentDebugLog.fileLogging.maxRetainedSessionLogs";

// "ready" passes the config check; "retention-warning" keeps 50 session logs
// where 200 is recommended, which is what the warning banner shows.
export type CopilotSettingsState = "ready" | "retention-warning";

export function copilotSettings(state: CopilotSettingsState): Record<string, unknown> {
  return {
    "github.copilot.chat.agentDebugLog.fileLogging.enabled": true,
    [RETENTION_KEY]: state === "ready" ? 200 : 50,
    "github.copilot.chat.otel.dbSpanExporter.enabled": true,
  };
}

export function writeCopilotSettings(home: string, state: CopilotSettingsState): void {
  writeFileSync(path.join(home, ".config", "Code", "User", "settings.json"), `${JSON.stringify(copilotSettings(state), null, 2)}\n`);
}

// Tagged like Copilot Chat's own prompt, so the inspector has a tree to show.
export const GUIDE_SYSTEM_PROMPT = [
  "You are an expert AI programming assistant, working with a user in the VS Code editor.",
  "Follow the team's content policies and keep answers short and concrete.",
  "",
  "<coding_agent_instructions>",
  "  You are a coding agent running in VS Code. You and the user share one workspace, and your job is to collaborate with them until their goal is genuinely handled.",
  "</coding_agent_instructions>",
  "",
  "<instructions>",
  "Keep going until the request is completely resolved. Prefer small, reviewable changes and run the tests after each one.",
  "Do not guess file names: use the search tools, then read the file before you edit it.",
  "When a command fails, read its output, name the cause and fix that before you try again.",
  "</instructions>",
  "",
  "<toolUseInstructions>",
  "Call independent tools in parallel. Use the terminal for builds and tests, and the editor tools for reading and changing files.",
  "Never print a tool's input in your answer; say in one sentence what you are about to do instead.",
  "</toolUseInstructions>",
  "",
  "<editFileInstructions>",
  "Make the smallest edit that works. Keep the file's existing style, imports and naming.",
  "After an edit, check the problems panel and fix what you introduced.",
  "</editFileInstructions>",
  "",
  "<outputFormatting>",
  "Use Markdown. Wrap file names, symbols and commands in backticks. Give code blocks a language tag.",
  "</outputFormatting>",
  "",
  "<skills>",
  '<skill><name>release-notes</name><description>Draft release notes from merged pull requests.</description></skill>',
  '<skill><name>docs-links</name><description>Check that links in the docs resolve.</description></skill>',
  "</skills>",
].join("\n");

// Rewrites the session's system prompt and adds the two log events the System prompt tab reads
// its repository-instruction and skill rows from.
export function writeGuideSystemPrompt(home: string): void {
  const sessionDir = path.join(home, ".config", "Code", "User", "workspaceStorage", "e2e-workspace", "GitHub.copilot-chat", "debug-logs", GUIDE_SESSION.id);
  writeFileSync(path.join(sessionDir, "system_prompt_0.json"), JSON.stringify({ content: JSON.stringify([{ type: "text", content: GUIDE_SYSTEM_PROMPT }]) }));
  const at = Date.parse(GUIDE_SESSION.startedAt) + 100;
  const event = (type: string, name: string, details: string) => `${JSON.stringify({ ts: at, dur: 0, sid: GUIDE_SESSION.id, type, name, spanId: `${type}-guide`, status: "ok", attrs: { details } })}\n`;
  appendFileSync(path.join(sessionDir, "main.jsonl"), event("generic", "Custom Instructions", "context included: [2] copilot-instructions.md, AGENTS.md"));
  appendFileSync(path.join(sessionDir, "main.jsonl"), event("discovery", "Skill Discovery", "Resolved 2 skills in 4.1ms | loaded: [release-notes, docs-links] | folders: []"));
}
