// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { countingSessionCache } from "../../test-support/counting-session-cache.js";
import { costSessionOf } from "../log-providers/cost-session.js";
import { canReadCostSession } from "../log-providers/log-provider.js";
import { PiAgentLogProvider } from "./pi-agent-log-provider.js";

// Session cache §13: the pi cost read. The listing builds each file's full
// sessions (its summaries keep the system prompt and tool inventory), so it
// hands their cost shape to the cache and the cost reads after it build nothing.

const fixturesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../fixtures/pi-agent");

describe("PiAgentLogProvider cost read", () => {
  it("is a cost session reader", () => {
    expect(canReadCostSession(new PiAgentLogProvider({ sessionsDirPath: fixturesDir }))).toBe(true);
  });

  it("serves every listed session's cost read from what the listing built", async () => {
    const cache = countingSessionCache({ salt: "pi-test" });
    const provider = new PiAgentLogProvider({ sessionsDirPath: fixturesDir, sessionCache: cache });
    const listed = await provider.listSessions();

    for (const { id } of listed) expect(await provider.readCostSession(id)).not.toBeNull();

    expect(listed.length).toBeGreaterThan(3);
    expect([cache.count("cost"), cache.count("detail")]).toEqual([0, 0]);
  });

  it("builds the full session after a cost read, and serves later cost reads from it", async () => {
    const cache = countingSessionCache({ salt: "pi-test" });
    const provider = new PiAgentLogProvider({ sessionsDirPath: fixturesDir, sessionCache: cache });
    const listed = await provider.listSessions();
    const id = listed.find((session) => session.turnCount > 0)!.id;

    const cost = await provider.readCostSession(id);
    const full = await provider.readSession(id);

    expect(cost).toEqual(costSessionOf(full!));
    expect(await provider.readCostSession(id)).toEqual(cost);
    expect(cache.count("detail")).toBe(1);
  });

  it("answers null for an unknown id, as the full read does", async () => {
    const provider = new PiAgentLogProvider({ sessionsDirPath: fixturesDir });

    await expect(provider.readCostSession("no-such-session")).resolves.toBeNull();
  });
});
