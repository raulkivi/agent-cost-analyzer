// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 5, migration step 11: public docs call the design "Ledger", and "Industry" survives
// only in a sentence that says Ledger v2 replaces the former Industry look.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// The public documents the rename covers. The guides are the user guide and the extension guide.
const PUBLIC_DOCS = [
  "README.md",
  "docs/vision.md",
  "docs/architecture.md",
  "docs/architecture-reference.md",
  "docs/UserGuide.md",
  "docs/vscode-extension-guide.md",
];

// The one allowed form: a sentence that names the former look. Any other line with "Industry" fails.
const HISTORY_NOTE = "former Industry";

export function industryViolations(markdown) {
  const found = [];
  markdown.split("\n").forEach((line, index) => {
    if (line.includes("Industry") && !line.includes(HISTORY_NOTE)) {
      found.push({ line: index + 1, text: line.trim() });
    }
  });
  return found;
}

test("public docs do not call the design Industry outside a history note", () => {
  const failures = [];
  for (const file of PUBLIC_DOCS) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    for (const hit of industryViolations(text)) {
      failures.push(`${file}:${hit.line}: ${hit.text}`);
    }
  }
  assert.deepEqual(failures, [], `Rename "Industry" to "Ledger" in these lines:\n${failures.join("\n")}`);
});

test("the history note is the only sentence that may name Industry", () => {
  const sample = [
    "The design is called Ledger.",
    "Ledger v2 replaces the former Industry look.",
    "The Industry tokens are the fallback.",
  ].join("\n");
  assert.deepEqual(
    industryViolations(sample).map((hit) => hit.line),
    [3],
  );
});
