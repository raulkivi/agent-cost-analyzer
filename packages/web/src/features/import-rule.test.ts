// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The feature folders' import rule (architecture-plan.md, design rules:
// single responsibility and dependency inversion). Every folder under
// features/ is checked, so each phase 3 extraction is covered on arrival.
//
// A feature's source files may import the shared code (components, charts,
// lib, ui-kit, domain), the route model (routes/route-context, shell-view,
// route) and the API client's interface (api-client/api-context, types).
// They may not import another feature, the shell (App.tsx and shell/), the
// browser's route source, a concrete transport or the module-level seams
// behind them, and they never touch fetch, window, the address bar or
// storage. The shell imports a feature only through its index.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const featuresDir = join(src, "features");
const shellDir = join(src, "shell");

// Modules only the shell may reach: the concrete route source and host
// routing, the transports and the module-level seams that hold them.
const SHELL_ONLY = [
  "routes/browser-route-source",
  "routes/host-routing",
  "api-client/current-transport",
  "api-client/http-transport",
  "api-client/webview-transport",
  "api-client/select-transport",
  "host/current-host-capabilities",
];
// The api-client modules a feature may import values from; any other is a
// call over the module-level transport, past the provided client.
const API_VALUES_ALLOWED = ["api-client/api-context", "api-client/api-request-error", "api-client/abort"];
const BROWSER_GLOBALS = /\b(fetch\s*\(|window\b|globalThis\b|localStorage\b|sessionStorage\b|location\.|history\.)/;

interface Import {
  specifier: string;
  typeOnly: boolean;
}

function importsOf(source: string): Import[] {
  const found: Import[] = [];
  for (const match of source.matchAll(/^\s*(import|export)\s+(type\s+)?[^"';]*?\bfrom\s+["']([^"']+)["']/gm)) {
    found.push({ specifier: match[3]!, typeOnly: match[2] !== undefined });
  }
  for (const match of source.matchAll(/^\s*import\s+["']([^"']+)["']/gm)) found.push({ specifier: match[1]!, typeOnly: false });
  for (const match of source.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)) found.push({ specifier: match[1]!, typeOnly: false });
  return found;
}

// Code without its comments and strings, for the globals check.
function codeOnly(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
}

// What one feature file breaks, as messages. `file` is relative to src.
function featureViolations(file: string, source: string): string[] {
  const feature = file.split("/")[1];
  const problems: string[] = [];
  for (const { specifier, typeOnly } of importsOf(source)) {
    if (!specifier.startsWith(".")) continue;
    const target = join(dirname(file), specifier).split(sep).join("/").replace(/\.(js|ts|tsx)$/, "");
    const targetFeature = target.startsWith("features/") ? target.split("/")[1] : undefined;
    if (targetFeature !== undefined && targetFeature !== feature) problems.push(`${file} imports another feature: ${specifier}`);
    if (target === "App" || target.startsWith("shell/")) problems.push(`${file} imports the shell: ${specifier}`);
    if (SHELL_ONLY.includes(target)) problems.push(`${file} imports a shell-only module: ${specifier}`);
    else if (target.startsWith("api-client/") && !typeOnly && !API_VALUES_ALLOWED.includes(target)) {
      problems.push(`${file} calls the API past the provided client: ${specifier}`);
    }
  }
  const global = BROWSER_GLOBALS.exec(codeOnly(source));
  if (global) problems.push(`${file} touches a browser global: ${global[1]!.trim()}`);
  return problems;
}

// What the shell breaks: a feature import other than its index.
function shellViolations(file: string, source: string): string[] {
  return importsOf(source)
    .map(({ specifier }) => specifier)
    .filter((specifier) => /(^|\/)features\//.test(specifier) && !/(^|\/)features\/[^/]+\/index(\.js)?$/.test(specifier))
    .map((specifier) => `${file} imports a feature's internals: ${specifier}`);
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const featureFolders = readdirSync(featuresDir).filter((name) => statSync(join(featuresDir, name)).isDirectory());

describe("the import rule's checks", () => {
  const at = "features/session-turns/SessionTurns.tsx";

  it("flags another feature, a shell-only module, a call past the client and a browser global", () => {
    expect(featureViolations(at, 'import { X } from "../replay/ReplayStrip.js";')).toHaveLength(1);
    expect(featureViolations(at, 'import { X } from "../replay/index.js";')).toHaveLength(1);
    expect(featureViolations(at, 'import { browserRouteSource } from "../../routes/browser-route-source.js";')).toHaveLength(1);
    expect(featureViolations(at, 'import { getApiTransport } from "../../api-client/current-transport.js";')).toHaveLength(1);
    expect(featureViolations(at, 'import { fetchSession } from "../../api-client/sessions.js";')).toHaveLength(1);
    expect(featureViolations(at, "const answer = fetch(url);")).toHaveLength(1);
    expect(featureViolations(at, "const hash = window.location.hash;")).toHaveLength(1);
    expect(featureViolations(at, 'localStorage.setItem("a", "b");')).toHaveLength(1);
    expect(featureViolations(at, 'export { x } from "../savings/x.js";')).toHaveLength(1);
  });

  it("flags a feature that imports the shell", () => {
    expect(featureViolations(at, 'import { useShellLists } from "../../shell/use-shell-lists.js";')).toEqual([
      `${at} imports the shell: ../../shell/use-shell-lists.js`,
    ]);
    expect(featureViolations(at, 'import { App } from "../../App.js";')).toEqual([`${at} imports the shell: ../../App.js`]);
  });

  it("allows its own folder, shared code, the route model, the client's interface and types", () => {
    const allowed = [
      'import { SessionHead } from "./SessionHead.js";',
      'import { TurnsTable } from "../../components/TurnsTable.js";',
      'import { useRouteControl } from "../../routes/route-context.js";',
      'import { withTurn } from "../../routes/shell-view.js";',
      'import { useApiClient } from "../../api-client/api-context.js";',
      'import type { SessionApi } from "../../api-client/api-client.js";',
      'import type { ReplayPricingRequest } from "../../api-client/replay.js";',
      'import { Tag } from "@agent-cost-analyzer/ui-kit/ui/Tag";',
      "// The address bar's window and fetch() are the shell's.",
      'const label = "window";',
    ];
    for (const line of allowed) expect(featureViolations(at, line), line).toEqual([]);
  });

  it("lets the shell import a feature through its index only", () => {
    expect(shellViolations("App.tsx", 'import { SessionTurns } from "./features/session-turns/index.js";')).toEqual([]);
    expect(shellViolations("App.tsx", 'import { SessionHead } from "./features/session-turns/SessionHead.js";')).toHaveLength(1);
  });
});

describe("feature folders obey the import rule", () => {
  it("finds the feature folders", () => {
    expect(featureFolders).toContain("session-turns");
  });

  describe.each(featureFolders)("features/%s", (feature) => {
    it("has an index, its public entry", () => {
      expect(existsSync(join(featuresDir, feature, "index.ts"))).toBe(true);
    });

    it("imports no other feature, no shell-only module, no API call past the client and no browser global", () => {
      const problems = sourceFiles(join(featuresDir, feature)).flatMap((path) =>
        featureViolations(relative(src, path).split(sep).join("/"), readFileSync(path, "utf8")),
      );
      expect(problems).toEqual([]);
    });
  });

  it("the shell imports each feature through its index only", () => {
    const shellFiles = [join(src, "App.tsx"), ...(existsSync(shellDir) ? sourceFiles(shellDir) : [])];
    const problems = shellFiles.flatMap((path) => shellViolations(relative(src, path).split(sep).join("/"), readFileSync(path, "utf8")));
    expect(problems).toEqual([]);
  });
});
