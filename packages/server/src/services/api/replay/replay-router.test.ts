// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { SessionReplay, SessionReplayComparison } from "@agent-cost-analyzer/domain";
import { UnknownLogProviderIdError } from "../../../data-sources/log-providers/registry.js";
import { TooManyComparedModelsError, type ReplayResult, type SessionReplayQueries } from "../../session-replay/session-replay-service.js";
import { BadRequestError, InternalError, NotFoundError } from "../api-errors.js";
import { ReplayRouter, SESSION_REPLAY_UNAVAILABLE_MESSAGE } from "./replay-router.js";

// Ledger v2 task 6.1b: the replay router against a fake replay service only.
// The 404 for a product without replay is ApiService's requireFeature.

const replay = { turns: [] } as unknown as SessionReplay;
const comparison = { models: [] } as unknown as SessionReplayComparison;

function build(replayResult: () => Promise<ReplayResult<SessionReplay>>, compareResult: () => Promise<ReplayResult<SessionReplayComparison>> = async () => ({ status: "ok", value: comparison })) {
  const replays: unknown[] = [];
  const compares: unknown[] = [];
  const service: SessionReplayQueries = {
    replay: (request) => (replays.push(request), replayResult()),
    compare: (request) => (compares.push(request), compareResult()),
  };
  return { router: new ReplayRouter(service), replays, compares };
}

const ok = async () => ({ status: "ok", value: replay }) as ReplayResult<SessionReplay>;

describe("ReplayRouter", () => {
  it("replays a session on the parsed model and pricing", async () => {
    const { router, replays } = build(ok);
    expect(await router.getSessionReplay("s1", { model: "m", pricing: "api", provider: "p" })).toBe(replay);
    expect(replays).toEqual([{ sessionId: "s1", model: "m", pricing: "api", providerId: "p" }]);
  });

  it("compares a session across the parsed models", async () => {
    const { router, compares } = build(ok);
    expect(await router.compareSessionReplay("s1", { models: "a,b" })).toBe(comparison);
    expect(compares).toEqual([{ sessionId: "s1", models: ["a", "b"] }]);
  });

  it("answers 400 for a bad query without calling the service", async () => {
    const { router, replays, compares } = build(ok);
    await expect(router.getSessionReplay("s1", {})).rejects.toBeInstanceOf(BadRequestError);
    await expect(router.getSessionReplay("s1", { model: "m", pricing: "free" })).rejects.toBeInstanceOf(BadRequestError);
    await expect(router.compareSessionReplay("s1", {})).rejects.toBeInstanceOf(BadRequestError);
    expect(replays).toEqual([]);
    expect(compares).toEqual([]);
  });

  it.each([
    ["an unknown session", { status: "unknown-session" } as ReplayResult<SessionReplay>, NotFoundError, 'Unknown session id "s1"'],
    ["a model no vendor lists", { status: "unknown-model", reason: "no such model" } as ReplayResult<SessionReplay>, BadRequestError, "no such model"],
    ["a session that cannot be replayed", { status: "not-replayable", reason: "no trace" } as ReplayResult<SessionReplay>, NotFoundError, "no trace"],
  ])("maps %s to its error", async (_name, result, expected, message) => {
    const { router } = build(async () => result, async () => result as ReplayResult<never>);
    const replayError = await router.getSessionReplay("s1", { model: "m" }).catch((e: unknown) => e);
    expect(replayError).toBeInstanceOf(expected);
    expect((replayError as Error).message).toBe(message);
    const compareError = await router.compareSessionReplay("s1", { models: "a" }).catch((e: unknown) => e);
    expect(compareError).toBeInstanceOf(expected);
  });

  it("answers 400 when too many models are compared", async () => {
    const { router } = build(ok, async () => {
      throw new TooManyComparedModelsError(9);
    });
    await expect(router.compareSessionReplay("s1", { models: "a" })).rejects.toBeInstanceOf(BadRequestError);
  });

  it("words a source failure as a 500 naming the session, an unknown provider as a 400", async () => {
    const failing = build(async () => {
      throw new Error("disk");
    });
    const error = await failing.router.getSessionReplay("s1", { model: "m" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InternalError);
    expect((error as Error).message).toBe('Failed to load replay of session "s1": disk');

    const unknown = build(async () => {
      throw new UnknownLogProviderIdError("nope");
    });
    await expect(unknown.router.getSessionReplay("s1", { model: "m" })).rejects.toBeInstanceOf(BadRequestError);
  });

  it("words the unavailable message", () => {
    expect(SESSION_REPLAY_UNAVAILABLE_MESSAGE).toBe("Session replay is not available in this product.");
  });
});
