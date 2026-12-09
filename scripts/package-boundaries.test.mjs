// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 dependency test (docs/plans/ledger-v2/architecture-plan.md, "Interface segregation").
// It judges each package's src folder and package.json; imports from e2e, test and configuration files are not judged.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkEdges, declaredEdges, packageEdges, readRepository } from "./package-dependencies.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const ALLOWED = [
  { from: "cli", to: "server" },
  { from: "cli-alias", to: "cli" },
  { from: "mcp-apps", to: "domain" },
  { from: "server", to: "domain" },
  { from: "vscode-extension", to: "domain" },
  { from: "vscode-extension", to: "server" },
  { from: "web", to: "domain" },
  // The pairs below name ui-kit and charts-core, which phases 1 and 4 of the target architecture create.
  { from: "ui-kit", to: "domain" },
  { from: "charts-core", to: "domain" },
  { from: "web", to: "ui-kit" },
  { from: "web", to: "charts-core" },
  { from: "mcp-apps", to: "ui-kit" },
  { from: "mcp-apps", to: "charts-core" },
];

const KNOWN_FAILURES = [
  // chat views import web's UI, formatters and the Waterfall chart; phase 1 moves all but Waterfall to ui-kit, phase 4 removes the rest
  { rule: "forbidden", from: "mcp-apps", to: "web" },
  // cli imports server by relative path with no declared dependency; fixed in its own pull request
  { rule: "undeclared", from: "cli", to: "server" },
];

const { packages, files } = readRepository(root);
const edges = [...packageEdges(packages, files), ...declaredEdges(packages)];
const result = checkEdges({ edges, allowed: ALLOWED, known: KNOWN_FAILURES });

const describe = (violation) => `${violation.rule}: ${violation.from} -> ${violation.to} (${violation.file}: ${violation.specifier})`;
const pair = (violation) => `${violation.rule}: ${violation.from} -> ${violation.to}`;

test("finds the workspace packages", () => {
  // A new package must be added here and to ALLOWED on purpose, so its boundaries are judged from the start.
  assert.deepEqual(
    packages.map((pkg) => pkg.id).sort(),
    ["cli", "cli-alias", "domain", "mcp-apps", "pi-system-prompt-logger", "server", "ui-kit", "vscode-extension", "web"],
  );
});

test("no package imports or declares a package outside the allowed edges", () => {
  assert.deepEqual(result.violations.map(describe), []);
});

test("every known failure still fails", () => {
  assert.deepEqual(result.stale, [], "a fixed known failure must be removed from KNOWN_FAILURES");
});

test("the known failures are the ones listed", () => {
  assert.deepEqual(
    [...new Set(result.knownViolations.map(pair))].sort(),
    ["forbidden: mcp-apps -> web", "undeclared: cli -> server"],
  );
});

test("mcp-apps src imports web only through package subpaths", () => {
  const relativeReach = edges.filter(
    (edge) => edge.from === "mcp-apps" && edge.to === "web" && edge.scope === "src" && edge.kind !== "package",
  );
  assert.deepEqual(relativeReach.map((edge) => `${edge.file}: ${edge.specifier}`), []);
});
