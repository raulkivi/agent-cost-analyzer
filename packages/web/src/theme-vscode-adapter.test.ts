// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listRoles, unmappedRoles } from "@agent-cost-analyzer/ui-kit/tokens/adapter-roles";
import tokens from "@agent-cost-analyzer/ui-kit/tokens.json";
import { describe, expect, it } from "vitest";
import { declaredCustomProperties } from "./test-support/css-rules";

// Ledger v2 phase 5, step 5 (docs/plans/ledger-v2/design-system/migration.md):
// the VS Code webview never gets html[data-color-mode], so a role resolves only
// if theme-vscode.css declares it on the body theme class. Each class is
// checked on its own because a rule may cover one kind and not another.

const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "theme-vscode.css"), "utf-8");
const BODY_CLASSES = ["vscode-light", "vscode-dark", "vscode-high-contrast"];
const roles = listRoles(tokens);

// Step 5-2 must drive each list to empty (map every role in theme-vscode.css),
// then replace the assertion with `toEqual([])` and delete the lists. A role
// added to tokens.json without a mapping makes these fail. Sorted, so a diff
// shows exactly which role changed. Dark and High Contrast already map the
// series roles; Light maps none.
const UNMAPPED_LIGHT = [
  "--color-accent-fill-active",
  "--color-accent-fill-hover",
  "--color-accent-tint",
  "--color-border",
  "--color-border-strong",
  "--color-cost-down",
  "--color-cost-down-text",
  "--color-cost-unknown",
  "--color-cost-up",
  "--color-cost-up-text",
  "--color-danger-text",
  "--color-danger-tint",
  "--color-focus",
  "--color-json-key",
  "--color-json-literal",
  "--color-json-punct",
  "--color-on-accent",
  "--color-prompt-agents",
  "--color-prompt-identity",
  "--color-prompt-memory",
  "--color-prompt-other",
  "--color-prompt-skills",
  "--color-prompt-style",
  "--color-prompt-tools",
  "--color-prompt-work",
  "--color-prompt-workspace",
  "--color-prompt-yours",
  "--color-rust",
  "--color-rust-text",
  "--color-rust-tint",
  "--color-scrim",
  "--color-series-1",
  "--color-series-2",
  "--color-series-3",
  "--color-series-4",
  "--color-series-5",
  "--color-series-6",
  "--color-series-7",
  "--color-series-8",
  "--color-status-denied",
  "--color-status-error",
  "--color-status-interrupted",
  "--color-status-success",
  "--color-status-unknown",
  "--color-surface-overlay",
  "--color-surface-sunken",
  "--shadow-overlay",
];
const UNMAPPED_DARK = [
  "--color-accent-fill-active",
  "--color-accent-fill-hover",
  "--color-accent-tint",
  "--color-border",
  "--color-border-strong",
  "--color-cost-down",
  "--color-cost-down-text",
  "--color-cost-unknown",
  "--color-cost-up",
  "--color-cost-up-text",
  "--color-danger-text",
  "--color-danger-tint",
  "--color-focus",
  "--color-json-key",
  "--color-json-literal",
  "--color-json-punct",
  "--color-on-accent",
  "--color-prompt-agents",
  "--color-prompt-identity",
  "--color-prompt-memory",
  "--color-prompt-other",
  "--color-prompt-skills",
  "--color-prompt-style",
  "--color-prompt-tools",
  "--color-prompt-work",
  "--color-prompt-workspace",
  "--color-prompt-yours",
  "--color-rust",
  "--color-rust-text",
  "--color-rust-tint",
  "--color-scrim",
  "--color-status-denied",
  "--color-status-error",
  "--color-status-interrupted",
  "--color-status-success",
  "--color-status-unknown",
  "--color-surface-overlay",
  "--color-surface-sunken",
  "--shadow-overlay",
];
const UNMAPPED_TODAY: Record<string, string[]> = {
  "vscode-light": UNMAPPED_LIGHT,
  "vscode-dark": UNMAPPED_DARK,
  "vscode-high-contrast": UNMAPPED_DARK,
};

describe("theme-vscode.css role completeness", () => {
  it("pins only roles, sorted and without duplicates", () => {
    for (const list of [UNMAPPED_LIGHT, UNMAPPED_DARK]) {
      expect(list).toEqual([...new Set(list)].sort());
      expect(unmappedRoles(list, roles)).toEqual([]);
    }
  });

  it.each(BODY_CLASSES)("pins the roles body.%s does not declare", (bodyClass) => {
    const declared = declaredCustomProperties(css, `body.${bodyClass}`);
    expect(unmappedRoles(roles, declared).sort()).toEqual(UNMAPPED_TODAY[bodyClass]);
  });
});
