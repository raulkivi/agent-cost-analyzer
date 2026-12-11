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
