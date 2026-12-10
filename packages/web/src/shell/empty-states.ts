// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// What the shell shows in place of the grid when a mode's list is empty.
export const EMPTY_STATES = {
  learn: {
    title: "No bundled Learn scenarios found",
    body: "Scenario fixtures ship with the app — if this list is empty, the bundled fixtures failed to load. Check packages/server/fixtures.",
  },
  analyze: {
    title: "No Copilot Chat sessions found yet",
    body: "This reads your local Copilot Chat session store. Run a chat session in VS Code, then reload this page.",
  },
} as const;
