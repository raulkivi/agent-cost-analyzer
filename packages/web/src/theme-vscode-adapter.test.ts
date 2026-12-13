// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listRoles, unmappedRoles } from "@agent-cost-analyzer/ui-kit/tokens/adapter-roles";
import tokens from "@agent-cost-analyzer/ui-kit/tokens.json";
import { describe, expect, it } from "vitest";
import { declaredCustomProperties, declaredValues } from "./test-support/css-rules";

// Ledger v2 phase 5, step 5 (docs/plans/ledger-v2/design-system/migration.md):
// the VS Code webview never gets html[data-color-mode], so a role resolves only
// if theme-vscode.css declares it on the body theme class. Each class is
// checked on its own because a rule may cover one kind and not another.

const srcDir = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(srcDir, "theme-vscode.css"), "utf-8");
const tokensCss = readFileSync(path.join(srcDir, "../../ui-kit/src/tokens/tokens.css"), "utf-8");
const roles = listRoles(tokens);

// Each body theme class takes the Ledger palette of its kind wherever it does
// not read the editor's own colors.
type Palette = "light" | "dark" | "contrast";
const BODY_CLASSES: [string, Palette][] = [
  ["vscode-light", "light"],
  ["vscode-dark", "dark"],
  ["vscode-high-contrast", "contrast"],
];
// A light High Contrast theme carries vscode-high-contrast too, so it inherits
// that block and must take back the light value of every fixed role.
const HIGH_CONTRAST_LIGHT = "body.vscode-high-contrast.vscode-high-contrast-light";

const ledger = (palette: Palette) => declaredValues(tokensCss, `html[data-color-mode="${palette}"]`);
const readsEditor = (value: string) => value.includes("var(--vscode-");

describe("theme-vscode.css role completeness", () => {
  it.each(BODY_CLASSES)("body.%s declares every role", (bodyClass) => {
    expect(unmappedRoles(roles, declaredCustomProperties(css, `body.${bodyClass}`))).toEqual([]);
  });

  it.each(BODY_CLASSES)("body.%s maps each role to a --vscode-* color or to the Ledger %s value", (bodyClass, palette) => {
    const declared = declaredValues(css, `body.${bodyClass}`);
    const expected = ledger(palette);
    const fixed = roles.filter((role) => !readsEditor(declared.get(role) ?? ""));
    expect(fixed.length).toBeGreaterThan(0);
    for (const role of fixed) expect(declared.get(role), role).toBe(expected.get(role));
  });

  it("takes the Ledger light value back for every fixed role in a light High Contrast theme", () => {
    const highContrast = declaredValues(css, "body.vscode-high-contrast");
    const highContrastLight = declaredValues(css, HIGH_CONTRAST_LIGHT);
    const light = ledger("light");
    const fixed = roles.filter((role) => !readsEditor(highContrast.get(role) ?? ""));
    expect(fixed.length).toBeGreaterThan(0);
    for (const role of fixed) expect(highContrastLight.get(role), role).toBe(light.get(role));
  });
});

// Step 12: five roles carry what the old ramp names computed to in the webview,
// which is not what their parent role computes to here (the old names read the
// editor's panel border, focus color, text and background directly). The
// fallbacks are those names' own; they hold in every theme kind.
const EDITOR_BACKGROUND = "var(--vscode-editor-background, #f2f2f3)";
const WEBVIEW_HOST_ROLES: [string, string][] = [
  ["--color-border-hairline", "var(--vscode-panel-border, color-mix(in srgb, #1d1f20 16%, transparent))"],
  ["--color-border-frame", "var(--vscode-panel-border, color-mix(in srgb, #1d1f20 16%, transparent))"],
  ["--color-surface-detail", `color-mix(in srgb, var(--vscode-editor-foreground, #1d1f20) 8%, ${EDITOR_BACKGROUND})`],
  ["--color-surface-selected", `color-mix(in srgb, var(--vscode-focusBorder, #5980a6) 20%, ${EDITOR_BACKGROUND})`],
  ["--color-accent-ink", "var(--vscode-editor-foreground, #2c455d)"],
];

describe("theme-vscode.css host roles", () => {
  it.each(BODY_CLASSES)("body.%s gives each host role the value its old ramp name had", (bodyClass) => {
    const declared = declaredValues(css, `body.${bodyClass}`);
    for (const [role, value] of WEBVIEW_HOST_ROLES) expect(declared.get(role), role).toBe(value);
  });

  it("holds no old ramp name, not even as a fallback", () => {
    expect(css).not.toMatch(/--color-(?:divider|control-border|neutral-100|accent-100|accent-600|accent-800)(?![\w-])/);
  });
});
