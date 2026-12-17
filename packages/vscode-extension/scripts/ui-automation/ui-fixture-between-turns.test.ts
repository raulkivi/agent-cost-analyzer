// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createExtensionApiService } from "@agent-cost-analyzer/server/src/composition/create-extension-api-service";
import { InMemoryAppSettingsStore } from "@agent-cost-analyzer/server/src/test-support/in-memory-app-settings-store";
import { copilotLogPathsFromUserDataDir } from "../../src/platform/copilot-log-paths.js";
import { BETWEEN_TURNS_SESSION, createUiFixture } from "./ui-fixture.mts";

// The Agent Host session with spend between turns, which only the Sessions
// tooltip spec (subagent-credits.e2e.ts) seeds, read back as the Sessions view reads it.
describe("the UI fixture's between-turns session", () => {
  let rootDir: string;

  afterEach(() => rmSync(rootDir, { recursive: true, force: true }));

  function seeded(betweenTurnsSession: boolean) {
    rootDir = mkdtempSync(path.join(tmpdir(), "aica-between-"));
    const fixture = createUiFixture(rootDir, { sessionCount: 3, betweenTurnsSession });
    const here = path.dirname(fileURLToPath(import.meta.url));
    const api = createExtensionApiService({
      ...copilotLogPathsFromUserDataDir(fixture.userDataDir),
      copilotHome: null,
      appSettings: new InMemoryAppSettingsStore(),
      learnScriptsDir: path.resolve(here, "../../../server/fixtures/learn-scripts"),
      vendorProfilesDir: path.resolve(here, "../../../server/fixtures/vendor-profiles"),
      appVersion: "0.0.0-test",
    });
    return { fixture, api };
  }

  it("lists the session with its 5.00 total, 2.00 of it between turns, and counts it", async () => {
    const { fixture, api } = seeded(true);

    const sessions = await api.listSessions();
    const session = sessions.find((candidate) => candidate.id === BETWEEN_TURNS_SESSION.id)!;

    expect(session.title).toBe(BETWEEN_TURNS_SESSION.title);
    expect(session.costAiCredits).toEqual({ known: true, value: BETWEEN_TURNS_SESSION.expectedCredits });
    expect(session.betweenTurnsSpend?.aiCredits).toBe(BETWEEN_TURNS_SESSION.expectedBetweenTurns);
    expect(sessions).toHaveLength(fixture.listedSessionCount);
  });

  it("adds nothing unless asked: the other sessions keep their count", async () => {
    const { fixture, api } = seeded(false);

    const sessions = await api.listSessions();

    expect(sessions.some((session) => session.id === BETWEEN_TURNS_SESSION.id)).toBe(false);
    expect(sessions).toHaveLength(fixture.listedSessionCount);
  });
});
