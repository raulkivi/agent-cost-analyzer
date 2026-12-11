// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 5, migration step 11: the extension icon is drawn in color-accent-fill (light), #4b607c.
// icon.png is rendered from icon.svg, so pinning the SVG pins the PNG's source.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const iconPath = path.join(root, "packages", "vscode-extension", "icon.svg");
const ACCENT_FILL = "#4b607c";

// Every fill that paints, from a fill attribute or a fill declaration; "none" paints nothing.
export function paintingFills(svg) {
  // Repeat until nothing changes: one pass can leave a new "<!--" behind where two pieces join.
  let visible = svg;
  for (let previous = ""; previous !== visible;) {
    previous = visible;
    visible = visible.replace(/<!--[\s\S]*?-->/g, "");
  }
  const values = [];
  for (const match of visible.matchAll(/\bfill\s*=\s*"([^"]*)"/g))
    values.push(match[1].trim());
  for (const match of visible.matchAll(/\bfill\s*:\s*([^;"}]+)/g))
    values.push(match[1].trim());
  return values.filter((value) => value.toLowerCase() !== "none");
}

test("icon.svg paints every filled shape in the accent fill", () => {
  const fills = paintingFills(fs.readFileSync(iconPath, "utf8"));
  assert.ok(fills.length > 0, "icon.svg has no painting fill to check");
  for (const fill of fills) {
    assert.equal(
      fill.toLowerCase(),
      ACCENT_FILL,
      `icon.svg fill ${fill} must be ${ACCENT_FILL}`,
    );
  }
});
