// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { monthlyAllowanceAnswerSchema, projectsFileSchema, sessionSchema, type Session } from "@agent-cost-analyzer/domain";
import type { AgentHostSessionRow } from "../../data-sources/agent-host/agent-host-catalog.js";
import type { AgentHostTurnRow, AgentHostTurnUsage } from "../../data-sources/agent-host/agent-session-store.js";
import { buildRepositoryList } from "../cost-attribution/repository-list-builder.js";
import { MonthlyAllowanceService } from "../monthly-allowance/monthly-allowance-service.js";
import {
  AGENT_HOST_BETWEEN_TURNS_REASON,
  AGENT_HOST_NO_TURNS_REASON,
  AGENT_HOST_SESSION_COST_UNAVAILABLE_REASON,
  AGENT_HOST_SESSION_DB_MISSING_REASON,
  buildAgentHostSession,
  buildAgentHostSessionSummary,
  type AgentHostSessionStoreContents,
} from "./agent-host-session-builder.js";

// The session bill (owner's decisions, 2026-12-16): the last valid running
// total when it exceeds the sum of the turns, else the sum; the difference
// is the spend between turns. Turns of 1e9 and 2e9 nanoAiu (1 and 2 AI Credits).

const catalogRow: AgentHostSessionRow = {
  id: "5b1e0c2d-2222-4b2c-9d02-bbbbbbbbbbb2",
  sessionUri: "copilotcli:/5b1e0c2d-2222-4b2c-9d02-bbbbbbbbbbb2",
  title: "Background runs",
  startedAtMs: Date.UTC(2026, 10, 3, 9, 0, 0),
  modifiedAtMs: Date.UTC(2026, 10, 3, 10, 0, 0),
};

function usage(nanoAiu: number | null, sessionNanoAiu: number | null = null): AgentHostTurnUsage {
  return { tokens: { input: 1000, cached: 800, output: 50 }, model: "gpt-6-luna", nanoAiu, sessionNanoAiu };
}

function store(...usages: (AgentHostTurnUsage | null)[]): AgentHostSessionStoreContents {
  const turns: AgentHostTurnRow[] = usages.map((value, index) => ({ turnId: `request_${index + 1}`, usage: value }));
  return { turns, model: "gpt-6-luna", title: null };
}

const bill = (contents: AgentHostSessionStoreContents | null) => buildAgentHostSession({ catalogRow, store: contents });

function turnSum(session: Session): number {
  return session.turns.reduce((sum, turn) => sum + (turn.usage.costAiCredits.known ? turn.usage.costAiCredits.value : Number.NaN), 0);
}

describe("the Agent Host session bill", () => {
  it("has the owner's reason text", () => {
    expect(AGENT_HOST_BETWEEN_TURNS_REASON).toBe(
      "Background subagent runs kept working between turns; the session's running total counts their AI Credits, but no turn does.",
    );
  });

  it("is the sum of the turns when no turn records a running total", () => {
    const session = bill(store(usage(1e9), usage(2e9)));
    expect(session.costAiCredits).toEqual({ known: true, value: 3 });
    expect(session.betweenTurnsSpend).toBeUndefined();
  });

  it.each([
    ["equal to the sum", 3e9],
    ["below the sum (it lags)", 2_999_999_000],
  ])("is the sum of the turns when the running total is %s", (_case, running) => {
    const session = bill(store(usage(1e9), usage(2e9, running)));
    expect(session.costAiCredits).toEqual({ known: true, value: 3 });
    expect(session.betweenTurnsSpend).toBeUndefined();
  });

  it("is the running total when it exceeds the sum, and the difference is spent between turns", () => {
    const session = bill(store(usage(1e9, 1e9), usage(2e9, 5e9)));
    expect(session.costAiCredits).toEqual({ known: true, value: 5 });
    expect(session.betweenTurnsSpend).toEqual({ aiCredits: 2, sessionTotalAiCredits: 5, reason: AGENT_HOST_BETWEEN_TURNS_REASON });
    expect(() => sessionSchema.parse(session)).not.toThrow();
  });

  it("counts any positive difference, down to one nanoAiu", () => {
    const session = bill(store(usage(1e9), usage(2e9, 3_000_000_001)));
    expect(session.costAiCredits).toEqual({ known: true, value: 3_000_000_001 / 1e9 });
    expect(session.betweenTurnsSpend).toEqual({ aiCredits: 1 / 1e9, sessionTotalAiCredits: 3_000_000_001 / 1e9, reason: AGENT_HOST_BETWEEN_TURNS_REASON });
  });

  it("takes the last valid running total in rowid order, not the largest", () => {
    const session = bill(store(usage(1e9, 9e9), usage(2e9, 4e9)));
    expect(session.costAiCredits).toEqual({ known: true, value: 4 });
    expect(session.betweenTurnsSpend?.aiCredits).toBe(1);
  });

  it("uses an earlier turn's running total when a later turn has none", () => {
    const session = bill(store(usage(1e9, 5e9), usage(2e9, null)));
    expect(session.costAiCredits).toEqual({ known: true, value: 5 });
    expect(session.betweenTurnsSpend?.aiCredits).toBe(2);
  });

  it("is unknown with the existing reason when any turn's cost is unknown, whatever the running total", () => {
    const session = bill(store(usage(1e9), usage(null, 1e10)));
    expect(session.costAiCredits).toEqual({ known: false, reason: AGENT_HOST_SESSION_COST_UNAVAILABLE_REASON });
    expect(session.betweenTurnsSpend).toBeUndefined();
    const noRow = bill(store(usage(1e9, 1e10), null));
    expect(noRow.costAiCredits).toEqual({ known: false, reason: AGENT_HOST_SESSION_COST_UNAVAILABLE_REASON });
    expect(noRow.betweenTurnsSpend).toBeUndefined();
  });

  it("keeps the existing reasons for zero turns and a missing session.db", () => {
    expect(bill(store()).costAiCredits).toEqual({ known: false, reason: AGENT_HOST_NO_TURNS_REASON });
    expect(bill(store()).betweenTurnsSpend).toBeUndefined();
    expect(bill(null).costAiCredits).toEqual({ known: false, reason: AGENT_HOST_SESSION_DB_MISSING_REASON });
    expect(bill(null).betweenTurnsSpend).toBeUndefined();
  });

  it("leaves every turn's own figures as they are", () => {
    const session = bill(store(usage(1e9, 1e9), usage(2e9, 5e9)));
    expect(session.turns.map((turn) => turn.usage.costAiCredits)).toEqual([
      { known: true, value: 1 },
      { known: true, value: 2 },
    ]);
    expect(session.turnCount).toBe(2);
  });

  it("gives the list summary the same bill as the detail", () => {
    const contents = store(usage(1e9, 1e9), usage(2e9, 5e9));
    const summary = buildAgentHostSessionSummary({ catalogRow, store: contents });
    const detail = bill(contents);
    expect(summary.costAiCredits).toEqual(detail.costAiCredits);
    expect(summary.betweenTurnsSpend).toEqual(detail.betweenTurnsSpend);
    expect(summary).toEqual({ ...detail, turns: [] });
  });

  it("keeps costAiCredits equal to the turns plus the spend between turns (invariant)", () => {
    const nano = fc.integer({ min: 0, max: 1e12 });
    fc.assert(
      fc.property(fc.array(fc.tuple(nano, fc.option(nano, { nil: null })), { minLength: 1, maxLength: 8 }), (turns) => {
        const session = bill(store(...turns.map(([own, running]) => usage(own, running))));
        expect(session.costAiCredits.known).toBe(true);
        const cost = session.costAiCredits.known ? session.costAiCredits.value : Number.NaN;
        const between = session.betweenTurnsSpend?.aiCredits ?? 0;
        expect(cost).toBeCloseTo(turnSum(session) + between, 9);
        if (session.betweenTurnsSpend) expect(session.betweenTurnsSpend.sessionTotalAiCredits).toBe(cost);
      }),
    );
    const exact = bill(store(usage(1e9, 1e9), usage(2e9, 5e9)));
    expect(exact.costAiCredits.known && exact.costAiCredits.value).toBe(turnSum(exact) + exact.betweenTurnsSpend!.aiCredits);
  });
});

describe("readers of Session.costAiCredits see the bill", () => {
  const gap = buildAgentHostSessionSummary({ catalogRow, store: store(usage(1e9, 1e9), usage(2e9, 5e9)) });

  it("the monthly allowance counts the running total", async () => {
    const service = new MonthlyAllowanceService({
      settings: { read: () => ({ aiCredits: 1000, resetDay: 1, warnAtPercent: 80 }), write: () => undefined },
      copilot: { checkAvailability: async () => ({ available: true }), listSessions: async () => [{ ...gap, providerId: "vscode" }] },
      now: () => new Date("2026-11-12T12:00:00Z"),
      timeZone: "UTC",
      variant: "VS Code",
    });
    const answer = monthlyAllowanceAnswerSchema.parse(await service.get());
    expect(answer.state).toBe("known");
    expect(answer.figures).toMatchObject({ used: 5 });
  });

  it("list_repositories counts the running total", () => {
    const list = buildRepositoryList({
      providers: [{ id: "vscode", label: "VS Code", available: true }],
      sessions: [{ providerId: "vscode", sessions: [gap] }],
      repositoryOf: () => ({ attributed: true, repository: { key: "github.com/org/app", source: "git-remote" } }),
      projects: projectsFileSchema.parse({ version: 1, projects: [] }),
    });
    expect(list.repositories[0]!.aiCredits).toEqual({ value: 5, knownSessions: 1, sessions: 1 });
    expect(list.repositories[0]!.turnCount).toBe(2);
  });
});
