// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { SessionReplay, SessionReplayComparison } from "@agent-cost-analyzer/domain";
import { parseCompareQuery, parseReplayQuery } from "../../session-replay/replay-query-params.js";
import { TooManyComparedModelsError, type ReplayResult, type SessionReplayQueries } from "../../session-replay/session-replay-service.js";
import { BadRequestError, NotFoundError } from "../api-errors.js";
import { providerFailure } from "../api-failures.js";
import type { ApiQuery } from "../api-query.js";

// Phase 14 step 14.5: session replay. Optional like the price book: a
// product without a price book can't price a replay and answers 404.
export const SESSION_REPLAY_UNAVAILABLE_MESSAGE = "Session replay is not available in this product.";

// The replay feature (Ledger v2 task 6.1b). ApiService builds this router
// only when it has a replay service, and answers 404 otherwise.
export class ReplayRouter {
  constructor(private readonly replays: SessionReplayQueries) {}

  // Phase 14 step 14.5 (plan §9): GET /api/sessions/:id/replay?model&pricing&provider,
  // the session as it would have run on another model (always simulated).
  async getSessionReplay(sessionId: string, query: ApiQuery = {}): Promise<SessionReplay> {
    const parsed = parseReplayQuery(query);
    if (!parsed.ok) throw new BadRequestError(parsed.error);
    return replayAnswer(sessionId, () => this.replays.replay({ sessionId, ...parsed.value }));
  }

  // GET /api/sessions/:id/replay/compare?models&pricing&provider: the
  // session's total on each model (its own included), with coverage.
  async compareSessionReplay(sessionId: string, query: ApiQuery = {}): Promise<SessionReplayComparison> {
    const parsed = parseCompareQuery(query);
    if (!parsed.ok) throw new BadRequestError(parsed.error);
    return replayAnswer(sessionId, () => this.replays.compare({ sessionId, ...parsed.value }));
  }
}

// Phase 14 step 14.5: the replay service's statuses as the API's errors.
// A model no vendor profile lists, or too many models, is the caller's
// mistake (400). A session that exists but can't be replayed (a provider
// without request traces, an empty trace, one over the 20,000-request
// limit) answers 404 with the reason, as a session without a captured
// system prompt does: the replay asked for doesn't exist, and the error set
// both transports share has no 422.
async function replayAnswer<T>(sessionId: string, call: () => Promise<ReplayResult<T>>): Promise<T> {
  let result: ReplayResult<T>;
  try {
    result = await call();
  } catch (error) {
    if (error instanceof TooManyComparedModelsError) throw new BadRequestError(error.message);
    throw providerFailure(`replay of session "${sessionId}"`, error);
  }
  switch (result.status) {
    case "ok":
      return result.value;
    case "unknown-session":
      throw new NotFoundError(`Unknown session id "${sessionId}"`);
    case "unknown-model":
      throw new BadRequestError(result.reason);
    case "not-replayable":
      throw new NotFoundError(result.reason);
  }
}
