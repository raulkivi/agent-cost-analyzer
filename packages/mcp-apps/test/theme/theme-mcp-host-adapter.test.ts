// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import {
  listRoles,
  unmappedRoles,
} from "@agent-cost-analyzer/ui-kit/tokens/adapter-roles";
import tokens from "@agent-cost-analyzer/ui-kit/tokens.json";
import { describe, expect, it } from "vitest";
import { parseRules } from "./css-vars.js";
import { HOST_CSS } from "./host-sets.js";

// Ledger v2 phase 5, step 5 (docs/plans/ledger-v2/design-system/migration.md):
// the MCP Apps views never get html[data-color-mode], so a role resolves only
// if theme-mcp-host.css declares it on html[data-host="mcp-app"]. The
// [data-theme="light"] rule there sets only the view-* names, so it adds no role.

const HOST_SELECTOR = 'html[data-host="mcp-app"]';
const roles = listRoles(tokens);
const declared = new Set(
  parseRules(HOST_CSS)
    .filter((rule) => rule.selectors.includes(HOST_SELECTOR))
    .flatMap((rule) => rule.declarations.map(([name]) => name))
    .filter((name) => name.startsWith("--")),
);

// Step 5-2 must drive this list to empty (map every role in
// theme-mcp-host.css), then replace the assertion with `toEqual([])` and delete
// the list. A role added to tokens.json without a mapping makes it fail.
// Sorted, so a diff shows exactly which role changed.
const UNMAPPED_TODAY = [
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

describe("theme-mcp-host.css role completeness", () => {
  it("pins only roles, sorted and without duplicates", () => {
    expect(UNMAPPED_TODAY).toEqual([...new Set(UNMAPPED_TODAY)].sort());
    expect(unmappedRoles(UNMAPPED_TODAY, roles)).toEqual([]);
  });

  it('pins the roles html[data-host="mcp-app"] does not declare', () => {
    expect(unmappedRoles(roles, declared).sort()).toEqual(UNMAPPED_TODAY);
  });
});
