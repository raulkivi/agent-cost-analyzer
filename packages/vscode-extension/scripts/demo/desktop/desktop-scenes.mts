// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Scene } from "../scene-timeline.mts";

// What a Desktop scene can do. `template` names a PNG in ./templates (without extension).
export type DesktopAction =
  // `inChat`: as for a click below; for a view Claude shows in the chat after the pane is open.
  | { kind: "waitFor"; template: string; inChat?: boolean }
  | { kind: "waitAnswerDone" }
  | { kind: "newChat" }
  | { kind: "prompt"; text: string }
  | { kind: "startRecording" }
  // `at` clicks at a fixed x and `dy` from the template's centre, for a target that repeats on screen (an
  // expand icon per view) but sits at a fixed offset from a unique one (that view's kicker).
  // `opensPane` marks the click that opens the side pane: later templates are searched in the pane only.
  // `inChat` searches the whole frame even then, for a target in the chat column such as the composer's send button.
  | { kind: "click"; template: string; at?: { x: number; dy: number }; opensPane?: boolean; inChat?: boolean }
  // A key press with nothing typed, e.g. Return to send what a view put in the composer.
  | { kind: "press"; key: string }
  // Wheel-down over the side pane; the views are taller than the pane, and the target is in the last screenful.
  | { kind: "scrollPane"; clicks: number }
  | { kind: "beat" };

export type DesktopScene = Scene<DesktopAction>;

const step = (label: string, action: DesktopAction, beatMs: number) => ({ label, action, beatMs });

// M1 (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/docs-refresh-and-demo-recordings.md §4.2, §4.3). The prompt goes in before the recording
// starts (D17: no typing or greeting on screen), and the take stops at the side pane (D18: no fullscreen).
const M1: DesktopScene = {
  id: "M1",
  slug: "cost-rollup",
  title: "Cost rollup in Claude Desktop",
  steps: [
    step("New chat", { kind: "newChat" }, 500),
    step("Wait for the composer", { kind: "waitFor", template: "new-chat-composer" }, 500),
    step("Send the question", { kind: "prompt", text: "What did my coding agents cost in October?" }, 0),
    step("Start recording", { kind: "startRecording" }, 500),
    step("Wait for the cost rollup view", { kind: "waitFor", template: "row-scratch" }, 1500),
    step("Wait for the answer", { kind: "waitAnswerDone" }, 2500),
    // The pane mounts a fresh view at the rollup, so the drill-down happens in the pane.
    step("Open the host side pane", { kind: "click", template: "expand", opensPane: true }, 2500),
    step("Open the top session", { kind: "click", template: "row-scratch" }, 2500),
    step("Open a turn", { kind: "click", template: "pane-turn-row" }, 3000),
    step("Back", { kind: "click", template: "back-link" }, 2500),
  ],
};

// The opening every scene shares: nothing typed or greeted on screen (D17).
const opening = (prompt: string): DesktopScene["steps"] => [
  step("New chat", { kind: "newChat" }, 500),
  step("Wait for the composer", { kind: "waitFor", template: "new-chat-composer" }, 500),
  step("Send the question", { kind: "prompt", text: prompt }, 0),
  step("Start recording", { kind: "startRecording" }, 500),
];

// Each view's expand icon sits 54 px above its kicker line, at the chat column's x (measured on the M1 and M6
// frames, before the pane opens). Claude may show several views, so a scene opens the pane of its own view by
// clicking at that offset from the view's kicker, not at the best match of the expand icon.
const PANE_FROM_KICKER = { x: 1086, dy: -54 };

// Enough notches to reach the bottom of any view; the pane stops there, so overshooting is harmless.
const TO_BOTTOM = 12;

// M2. The prompt names F2's periods (1-6 vs 7-31 October, ASCII only for xdotool, around the 7 October price change): September has no
// priced figure in the fixture, so "cost more in October" gave "no earlier figure". If Claude calls another tool
// first, its view is skipped (the pane opens from the cost change's kicker). F1 covers the drill-down chain.
const M2: DesktopScene = {
  id: "M2",
  slug: "cost-change",
  title: "Why a project cost more, in Claude Desktop",
  steps: [
    ...opening("How did the Customer portal project's cost change between 1-6 October and 7-31 October, and why?"),
    step("Wait for the cost change view", { kind: "waitFor", template: "cost-change-kicker" }, 1500),
    step("Wait for the answer", { kind: "waitAnswerDone" }, 1500),
    step("Open the host side pane", { kind: "click", template: "cost-change-kicker", at: PANE_FROM_KICKER, opensPane: true }, 3500),
    step("Scroll to Price changes", { kind: "scrollPane", clicks: TO_BOTTOM }, 1500),
    step("Open Price changes", { kind: "click", template: "price-changes-button" }, 4000),
    step("Back", { kind: "click", template: "back-to-cost-change" }, 2500),
  ],
};

// M3. The statement is read-only text and tables: the pane shows the per-currency tables after one scroll.
const M3: DesktopScene = {
  id: "M3",
  slug: "statement",
  title: "A draft statement in Claude Desktop",
  steps: [
    ...opening("Show me the Customer portal project's statement for October."),
    step("Wait for the statement view", { kind: "waitFor", template: "statement-kicker" }, 1500),
    step("Wait for the answer", { kind: "waitAnswerDone" }, 1500),
    step("Open the host side pane", { kind: "click", template: "statement-kicker", at: PANE_FROM_KICKER, opensPane: true }, 4000),
    step("Scroll to the tables", { kind: "scrollPane", clicks: TO_BOTTOM }, 4000),
  ],
};

// M4. The audit rollup of this fixture has no failed commands (its Claude Code sessions record no tool calls), so
// the scene starts at the session picker, which is the point: Analyse hands "Analyse session <id>" back to the
// chat, and Claude answers with the session audit. One day, so one row and one Analyse button. §4.2 named the
// rollup first; that needs a fixture with failures.
const M4: DesktopScene = {
  id: "M4",
  slug: "analyse-session",
  title: "Pick a session to audit in Claude Desktop",
  steps: [
    ...opening("Show my Claude Code sessions from 30 October so I can pick one to analyse."),
    step("Wait for the session picker", { kind: "waitFor", template: "sessions-kicker" }, 1500),
    step("Wait for the answer", { kind: "waitAnswerDone" }, 1500),
    step("Open the host side pane", { kind: "click", template: "sessions-kicker", at: PANE_FROM_KICKER, opensPane: true }, 3000),
    step("Analyse the session", { kind: "click", template: "analyse-button" }, 1500),
    // Desktop puts the view's "Analyse session <id>" in the composer under a caution note and waits; keyboard focus
    // stays in the view, so Return does nothing: click the composer's send button.
    step("Send it", { kind: "click", template: "composer-send", inChat: true }, 500),
    // The session cost view comes first; the audit after it can start below the visible chat.
    step("Wait for the answer's session cost view", { kind: "waitFor", template: "session-cost-chat-kicker", inChat: true }, 1500),
    step("Wait for the answer", { kind: "waitAnswerDone" }, 3500),
  ],
};

// M5. The demo home's findings are "first use" notes (behavior changes): none of its sessions is an outlier, so there
// is no anomaly to open. The scene filters to that kind and "Why flagged" opens one's evidence. The severity filter is
// a native select, which a screen click can't drive reliably.
const M5: DesktopScene = {
  id: "M5",
  slug: "findings",
  title: "Findings across providers in Claude Desktop",
  steps: [
    ...opening("List every finding in my October sessions, including informational ones."),
    step("Wait for the findings view", { kind: "waitFor", template: "findings-kicker" }, 1500),
    step("Wait for the answer", { kind: "waitAnswerDone" }, 1500),
    step("Open the host side pane", { kind: "click", template: "findings-kicker", at: PANE_FROM_KICKER, opensPane: true }, 3000),
    step("Filter to behavior changes", { kind: "click", template: "kind-behavior-change" }, 2500),
    step("Open the evidence", { kind: "click", template: "why-flagged" }, 4000),
  ],
};

// M6. The 4 November "scratch" session runs on one model, so its replay self-check passes; the 30 October one
// switches models (a cache-break fixture) and shows "Self-check failed". The model may call list_sessions first, which shows a second view (the picker) above the comparison; if two
// expand icons are on screen the click may pick the picker's. The first live take will show.
const M6: DesktopScene = {
  id: "M6",
  slug: "replay",
  title: "Replay a session on other models in Claude Desktop",
  steps: [
    ...opening('What would my Claude Code session "scratch" from 4 November have cost on Claude Haiku 5.5 or GPT-6 Luna?'),
    step("Wait for the model comparison", { kind: "waitFor", template: "replay-kicker" }, 1500),
    step("Wait for the answer", { kind: "waitAnswerDone" }, 1500),
    // Claude may show a session picker above the comparison, with its own expand icon.
    step("Open the host side pane", { kind: "click", template: "replay-kicker", at: PANE_FROM_KICKER, opensPane: true }, 3500),
    step("Replay on Haiku", { kind: "click", template: "model-haiku" }, 3500),
    step("Scroll to the chart and assumptions", { kind: "scrollPane", clicks: TO_BOTTOM }, 3500),
    step("Back", { kind: "click", template: "back-to-model-comparison" }, 2000),
  ],
};

// M7. estimate_cost reads a 12-week window to the real clock. Mobile app has six priced pi days (3 to 29 October),
// so the range holds until about 26 December 2026; after that the view says "Not enough history". (The Customer
// portal has 2 known days, so it always refuses.) A "Simulated" estimate on another model can't be shown: pi's
// logs can't be replayed.
const M7: DesktopScene = {
  id: "M7",
  slug: "estimate",
  title: "A cost estimate in Claude Desktop",
  steps: [
    ...opening("What would ten more active days on the Mobile app cost?"),
    step("Wait for the estimate view", { kind: "waitFor", template: "estimate-kicker" }, 1500),
    step("Wait for the answer", { kind: "waitAnswerDone" }, 1500),
    step("Open the host side pane", { kind: "click", template: "estimate-kicker", at: PANE_FROM_KICKER, opensPane: true }, 4000),
    step("Scroll to the end", { kind: "scrollPane", clicks: TO_BOTTOM }, 3500),
  ],
};

// M8 (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/demo-recordings-1.0.md §3.2). The row opens in place in the pane, so the take stays in one
// view: the unused-tools row, Open cost on one of its sessions (U1 in place), Back to savings. The two tools
// (get_savings_report, get_session_cost) are approved through the always-allow prompt like the other scenes' (D16).
// The beats after the recording starts add up to 20 s.
const M8: DesktopScene = {
  id: "M8",
  slug: "savings",
  title: "Possible savings in Claude Desktop",
  steps: [
    ...opening("What could I have saved on my coding agents in October? Show just the savings report."),
    // No wait for the answer: Claude writes on for about 15 s, which would push the take past 25 s.
    step("Wait for the savings view", { kind: "waitFor", template: "savings-kicker" }, 2500),
    step("Open the host side pane", { kind: "click", template: "savings-kicker", at: PANE_FROM_KICKER, opensPane: true }, 3500),
    step("Open the unused-tools row", { kind: "click", template: "unused-tools-row" }, 5000),
    step("Open the cost of a session", { kind: "click", template: "open-cost" }, 1500),
    step("Wait for the session cost", { kind: "waitFor", template: "session-cost-kicker" }, 4000),
    step("Back", { kind: "click", template: "back-to-savings" }, 2500),
  ],
};

export const DESKTOP_SCENES: Record<string, DesktopScene> = { M1, M2, M3, M4, M5, M6, M7, M8 };

export function sceneTemplates(scene: DesktopScene): string[] {
  const names = new Set<string>();
  for (const { action } of scene.steps) if ("template" in action) names.add(action.template);
  return [...names];
}
