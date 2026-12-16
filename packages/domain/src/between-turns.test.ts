// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import {
  BETWEEN_TURNS_MODEL_ID,
  BETWEEN_TURNS_MODEL_NAME,
  betweenTurnsSpendSchema,
  holdsBetweenTurns,
  isTurnRow,
  modelDisplayName,
} from "./between-turns.js";
import { costBasisTotals, sumCostFigures, type TurnCostFigures } from "./cost-figure.js";
import { addCostTotals, costInCurrency } from "./cost-analysis.js";
import { costTotalSchema } from "./cost-figure.js";
import { costRollupSchema, sessionCostSchema } from "./cost.js";
import { insightTurnRowSchema } from "./insights.js";
import { sessionSchema } from "./session.js";
import { statementLineSchema } from "./statement.js";

const reason = "Background subagent runs kept working between turns.";

describe("betweenTurnsSpendSchema", () => {
  it("accepts a positive amount with the session's running total and a reason", () => {
    const spend = { aiCredits: 2, sessionTotalAiCredits: 5, reason };
    expect(betweenTurnsSpendSchema.parse(spend)).toEqual(spend);
  });

  it.each([0, -1, Number.NaN])("rejects aiCredits %s", (aiCredits) => {
    expect(betweenTurnsSpendSchema.safeParse({ aiCredits, sessionTotalAiCredits: 5, reason }).success).toBe(false);
  });

  it("rejects a zero running total, an empty reason and unknown keys", () => {
    expect(betweenTurnsSpendSchema.safeParse({ aiCredits: 2, sessionTotalAiCredits: 0, reason }).success).toBe(false);
    expect(betweenTurnsSpendSchema.safeParse({ aiCredits: 2, sessionTotalAiCredits: 5, reason: "" }).success).toBe(false);
    expect(betweenTurnsSpendSchema.safeParse({ aiCredits: 2, sessionTotalAiCredits: 5, reason, extra: 1 }).success).toBe(false);
  });
});

describe("Session.betweenTurnsSpend", () => {
  const base = {
    id: "s",
    mode: "analyze",
    title: "t",
    model: "m",
    turns: [],
    turnCount: 0,
    costAiCredits: { known: true, value: 5 },
    usageDataAvailable: true,
  };

  it("is optional: absent means nothing was spent between turns", () => {
    expect(sessionSchema.parse(base).betweenTurnsSpend).toBeUndefined();
  });

  it("parses a valid spend and rejects an invalid one", () => {
    const spend = { aiCredits: 2, sessionTotalAiCredits: 5, reason };
    expect(sessionSchema.parse({ ...base, betweenTurnsSpend: spend }).betweenTurnsSpend).toEqual(spend);
    expect(sessionSchema.safeParse({ ...base, betweenTurnsSpend: { ...spend, aiCredits: 0 } }).success).toBe(false);
  });
});

describe("isTurnRow", () => {
  it("is true for a turn row and false for the between-turns row", () => {
    expect(isTurnRow({})).toBe(true);
    expect(isTurnRow({ betweenTurns: undefined })).toBe(true);
    expect(isTurnRow({ betweenTurns: true })).toBe(false);
  });
});

describe("holdsBetweenTurns", () => {
  it("is true only for a total or coverage that holds a session's spend between turns", () => {
    expect(holdsBetweenTurns({ betweenTurnsSessions: 1 })).toBe(true);
    expect(holdsBetweenTurns({})).toBe(false);
    expect(holdsBetweenTurns({ betweenTurnsSessions: undefined })).toBe(false);
    expect(holdsBetweenTurns({ betweenTurnsSessions: 0 })).toBe(false);
  });
});

describe("the between-turns placeholder model", () => {
  it("has its own id and is shown as Between turns", () => {
    expect(BETWEEN_TURNS_MODEL_ID).toBe("between-turns");
    expect(BETWEEN_TURNS_MODEL_NAME).toBe("Between turns");
    expect(modelDisplayName(BETWEEN_TURNS_MODEL_ID)).toBe("Between turns");
    expect(modelDisplayName("gpt-5")).toBe("gpt-5");
  });
});

describe("InsightTurnRow.betweenTurns", () => {
  const row = {
    key: "vscode:s:between",
    sessionKey: "vscode:s",
    turnIndex: 2,
    model: BETWEEN_TURNS_MODEL_ID,
    uncachedInput: null,
    cacheWrite: null,
    cacheRead: null,
    reasoning: null,
    output: null,
    aiCredits: 2,
    estimated: false,
    toolCallCount: null,
    repositoryKey: null,
    unattributedReason: "no folder",
    projectId: null,
    vendorId: null,
    vendorUnknownReason: "no model",
    channel: "github-copilot",
  };

  it("accepts the flag as true only, and absent", () => {
    expect(insightTurnRowSchema.parse({ ...row, betweenTurns: true }).betweenTurns).toBe(true);
    expect(insightTurnRowSchema.parse(row).betweenTurns).toBeUndefined();
    expect(insightTurnRowSchema.safeParse({ ...row, betweenTurns: false }).success).toBe(false);
  });
});

describe("SessionCost.betweenTurns and CostRollup.betweenTurns", () => {
  it("SessionCost accepts { aiCredits, reason } and rejects a zero amount", () => {
    const shape = sessionCostSchema.shape.betweenTurns;
    expect(shape.parse(undefined)).toBeUndefined();
    expect(shape.parse({ aiCredits: 2, reason })).toEqual({ aiCredits: 2, reason });
    expect(shape.safeParse({ aiCredits: 0, reason }).success).toBe(false);
  });

  it("CostRollup accepts { aiCredits, sessions } and rejects zero sessions", () => {
    const shape = costRollupSchema.shape.betweenTurns;
    expect(shape.parse(undefined)).toBeUndefined();
    expect(shape.parse({ aiCredits: 2, sessions: 1 })).toEqual({ aiCredits: 2, sessions: 1 });
    expect(shape.safeParse({ aiCredits: 2, sessions: 0 }).success).toBe(false);
  });
});

describe("StatementLine.betweenTurns", () => {
  it("marks the placeholder line; absent on every other line", () => {
    const line = {
      key: "billed|AI_CREDITS|github-copilot|between-turns|",
      basis: "billed",
      currency: "AI_CREDITS",
      channel: "github-copilot",
      model: BETWEEN_TURNS_MODEL_ID,
      priceVersionId: null,
      sessions: 1,
      turns: 0,
      tokens: { uncachedInput: null, cacheRead: null, cacheWrite: null, reasoning: null, output: null },
      unitPrices: null,
      amount: 2,
      apiEquivalent: false,
    };
    expect(statementLineSchema.parse({ ...line, betweenTurns: true }).betweenTurns).toBe(true);
    expect(statementLineSchema.parse(line).betweenTurns).toBeUndefined();
  });
});

describe("money between turns in cost totals", () => {
  const billed = (amount: number) => ({ known: true as const, amount, currency: "AI_CREDITS" as const, basis: "billed" as const });
  const unknown = { known: false as const, reason: "none" };
  const turn = (amount: number): TurnCostFigures => ({ billed: billed(amount), reported: unknown, priced: unknown });

  it("sumCostFigures adds uncounted figures to the amounts, not to the turns", () => {
    const total = sumCostFigures([billed(1), billed(2)], [billed(2)]);
    expect(total.amounts).toEqual([{ currency: "AI_CREDITS", amount: 5, knownTurns: 2, betweenTurnsSessions: 1 }]);
    expect(total.usd).toBeCloseTo(0.05, 12);
    expect(total.turns).toBe(2);
    expect(total.knownTurns).toBe(2);
  });

  it("sumCostFigures names how many between-turns amounts a total holds, in the total and in each amount", () => {
    const total = sumCostFigures([billed(1), billed(2)], [billed(2)]);
    expect(total.betweenTurnsSessions).toBe(1);
    expect(total.amounts[0]!.betweenTurnsSessions).toBe(1);
    expect(sumCostFigures([billed(1)]).betweenTurnsSessions).toBeUndefined();
    expect(sumCostFigures([billed(1)]).amounts[0]!.betweenTurnsSessions).toBeUndefined();
  });

  it("a total that holds only a between-turns amount says so: no turn, an amount, and its between-turns count", () => {
    const total = costTotalSchema.parse(sumCostFigures([], [billed(2)]));
    expect(total).toEqual({
      turns: 0,
      knownTurns: 0,
      betweenTurnsSessions: 1,
      amounts: [{ currency: "AI_CREDITS", amount: 2, knownTurns: 0, betweenTurnsSessions: 1 }],
      usd: 0.02,
      estimated: false,
      apiEquivalentTurns: 0,
    });
  });

  it("addCostTotals and costInCurrency carry the between-turns count", () => {
    const a = sumCostFigures([billed(1)], [billed(2)]);
    const b = sumCostFigures([billed(3)], [billed(4)]);
    const sum = addCostTotals(a, b);
    expect(sum.betweenTurnsSessions).toBe(2);
    expect(sum.amounts).toEqual([{ currency: "AI_CREDITS", amount: 10, knownTurns: 2, betweenTurnsSessions: 2 }]);
    expect(addCostTotals(sumCostFigures([billed(1)]), sumCostFigures([billed(1)])).betweenTurnsSessions).toBeUndefined();
    const usd = costInCurrency(a, "usd");
    expect(usd.amounts).toEqual([{ currency: "USD", amount: 0.03, knownTurns: 1, betweenTurnsSessions: 1 }]);
  });

  it("sumCostFigures leaves an unknown uncounted figure out and never counts it", () => {
    const total = sumCostFigures([billed(1)], [unknown]);
    expect(total.amounts).toEqual([{ currency: "AI_CREDITS", amount: 1, knownTurns: 1 }]);
    expect(total.turns).toBe(1);
    expect(total.betweenTurnsSessions).toBeUndefined();
  });

  it("costBasisTotals adds the between-turns figures to preferred and billed only, with turn coverage", () => {
    const totals = costBasisTotals([turn(1), turn(2)], [turn(2)]);
    expect(totals.preferred.amounts[0]!.amount).toBe(5);
    expect(totals.billed.amounts[0]!.amount).toBe(5);
    expect(totals.preferred.turns).toBe(2);
    expect(totals.preferred.knownTurns).toBe(2);
    expect(totals.reported.amounts).toEqual([]);
    expect(totals.priced.turns).toBe(2);
    expect(totals.preferredBasisTurns).toEqual({ billed: 2, reported: 0, priced: 0, unknown: 0 });
  });

  it("costBasisTotals without between-turns figures is unchanged", () => {
    expect(costBasisTotals([turn(1), turn(2)], [])).toEqual(costBasisTotals([turn(1), turn(2)]));
  });
});
