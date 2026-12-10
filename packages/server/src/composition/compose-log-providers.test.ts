// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LogProvider } from "../data-sources/log-providers/log-provider.js";
import { FileAppSettingsStore } from "../data-sources/log-providers/app-settings.js";
import { NoSessionCache, type SessionCache } from "../data-sources/log-providers/session-cache/session-cache.js";
import { composeLogProviders } from "./compose-log-providers.js";

// Every path is injected so the test never reads this machine's real logs.
function isolatedOptions(dir: string) {
  return {
    sessionStoreDbPath: path.join(dir, "missing.db"),
    debugLogsDirPaths: [],
    vscodeSettingsPath: path.join(dir, "settings.json"),
    agentTracesDbPath: null,
    agentHostUserDataDir: null,
    appSettingsDir: dir,
    mitmproxyCapturesDirPath: null,
    piAgentSessionsDirPath: null,
    systemPromptLogPath: null,
    claudeCodeProjectsDirPath: null,
  };
}

describe("composeLogProviders (standalone composition root)", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "compose-log-providers-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("registers every provider, in the order the provider select lists them", () => {
    const { registry } = composeLogProviders(isolatedOptions(dir));

    expect(registry.listProviders().map((provider) => provider.id)).toEqual([
      "vscode",
      "mitmproxy",
      "pi-agent",
      "claude-code",
    ]);
  });

  it("appends additional providers after the built-in ones", () => {
    const extra = { id: "extra", label: "Extra" } as LogProvider;
    const { registry } = composeLogProviders({ ...isolatedOptions(dir), additionalLogProviders: [extra] });

    expect(registry.listProviders().map((provider) => provider.id)).toEqual([
      "vscode",
      "mitmproxy",
      "pi-agent",
      "claude-code",
      "extra",
    ]);
  });

  it("keeps the app settings in the injected directory and passes the settings path through", () => {
    const { appSettings, resolvedAppSettingsDir, resolvedVscodeSettingsPath } = composeLogProviders(
      isolatedOptions(dir),
    );

    expect(appSettings).toBeInstanceOf(FileAppSettingsStore);
    expect((appSettings as FileAppSettingsStore).settingsDir).toBe(dir);
    expect(resolvedAppSettingsDir).toBe(dir);
    expect(resolvedVscodeSettingsPath).toBe(path.join(dir, "settings.json"));
  });

  // Task 6.2b: the composition root picks the session cache; owner decision 3
  // "meanwhile" turns it off with an environment variable or this option.
  describe("session cache", () => {
    const recordingFactory = (salts: string[]) => (salt: string): SessionCache => {
      salts.push(salt);
      return new NoSessionCache();
    };

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("builds one cache for each cached provider by default, with its salt", () => {
      vi.stubEnv("AGENT_COST_ANALYZER_SESSION_CACHE", "");
      const salts: string[] = [];

      composeLogProviders({ ...isolatedOptions(dir), sessionCacheFactory: recordingFactory(salts) });

      expect(salts).toEqual(["vsc1", "mitm1", "pi1", "cc1"]);
    });

    it("builds none when the composition option turns it off", () => {
      const salts: string[] = [];

      composeLogProviders({ ...isolatedOptions(dir), sessionCache: false, sessionCacheFactory: recordingFactory(salts) });

      expect(salts).toEqual([]);
    });

    it("builds none when AGENT_COST_ANALYZER_SESSION_CACHE is off", () => {
      vi.stubEnv("AGENT_COST_ANALYZER_SESSION_CACHE", "off");
      const salts: string[] = [];

      composeLogProviders({ ...isolatedOptions(dir), sessionCacheFactory: recordingFactory(salts) });

      expect(salts).toEqual([]);
    });

    it("lets the composition option win over the environment", () => {
      vi.stubEnv("AGENT_COST_ANALYZER_SESSION_CACHE", "off");
      const salts: string[] = [];

      composeLogProviders({ ...isolatedOptions(dir), sessionCache: true, sessionCacheFactory: recordingFactory(salts) });

      expect(salts).toEqual(["vsc1", "mitm1", "pi1", "cc1"]);
    });
  });
});
