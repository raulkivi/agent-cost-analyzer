// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { CostFigure } from "@agent-cost-analyzer/domain";
import type { CostCubeRow } from "../services/cost-analysis/cost-cube.js";
import type { CostCubeSource } from "../services/cost-analysis/cost-analysis-service.js";
import type { SessionRangeFilter } from "../services/tool-audit/audit-query-service.js";
import { costs, cubeOf, cubeRow, unknownFigure } from "./cost-cube-fakes.js";

// A cube source that selects sessions by their start, as the Insights
// dataset does (`since`/`until` bound the session's start, not its turns),
// so a test can tell whether a tool reads sessions started before its range.

const sessionStarts = new Map<string, string>();

// One turn of 1M output tokens at 10 USD per 1M in `session` (started on `start`),
// dated `date`; `priced: false` leaves its cost unknown.
export function turnIn(session: string, start: string, date: string, priced = true, overrides: Partial<CostCubeRow> = {}): CostCubeRow {
  sessionStarts.set(session, start);
  const figure: CostFigure = priced
    ? { known: true, amount: 10, currency: "USD", basis: "priced", priceVersionIds: ["v1"], byTokenType: { uncachedInput: 0, cacheRead: 0, cacheWrite: 0, output: 10 } }
    : unknownFigure("no price");
  return cubeRow({ date, sessionKey: `p:${session}`, projectId: "app", model: "sonnet", uncachedInput: 0, cacheRead: 0, cacheWrite: 0, output: 1_000_000, cost: costs({ priced: figure }), ...overrides });
}

export function sessionStartCubeSource(rows: CostCubeRow[], undatedTurns = 0): { source: CostCubeSource; requests: SessionRangeFilter[] } {
  const requests: SessionRangeFilter[] = [];
  const started = (row: CostCubeRow) => sessionStarts.get(row.sessionId)!;
  const source: CostCubeSource = {
    getCube: async (range) => {
      requests.push(range);
      return cubeOf(
        rows.filter((row) => (range.since === undefined || started(row) >= range.since) && (range.until === undefined || started(row) <= range.until)),
        undatedTurns,
      );
    },
  };
  return { source, requests };
}
