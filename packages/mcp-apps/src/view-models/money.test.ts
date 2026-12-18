// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { costTotal, usdTotal } from "./cost-analysis-fixtures.js";
import { basisText, formatMoney, formatSignedMoney, formatUnitPrice, moneyViews, perCurrencyViews } from "./money.js";

describe("formatMoney", () => {
  it("writes the unit with every figure", () => {
    expect(formatMoney(142.6, "AI_CREDITS")).toBe("142.60 AI Credits");
    expect(formatMoney(1234.5, "USD")).toBe("$1,234.50");
    expect(formatMoney(0.0123, "USD")).toBe("$0.0123");
    expect(formatMoney(0, "USD")).toBe("$0.00");
  });

  it("signs a change with a typographic minus", () => {
    expect(formatSignedMoney(12.5, "AI_CREDITS")).toBe("+12.50 AI Credits");
    expect(formatSignedMoney(-3, "USD")).toBe("−$3.00");
    expect(formatSignedMoney(0, "USD")).toBe("$0.00");
  });

  it("writes a unit price per 1M tokens, or none", () => {
    expect(formatUnitPrice(3, "USD")).toBe("$3.00 / 1M");
    expect(formatUnitPrice(null, "USD")).toBe("none");
  });
});

describe("basisText", () => {
  it("names each basis; preferred says how it chooses", () => {
    expect(basisText("billed")).toBe("billed");
    expect(basisText("reported")).toBe("reported");
    expect(basisText("priced")).toBe("priced");
    expect(basisText("preferred")).toBe("preferred (billed, else reported, else priced)");
  });
});

describe("moneyViews", () => {
  it("gives one view per currency, each with basis and unit", () => {
    const total = { ...costTotal(10, 4, 5), amounts: [{ currency: "AI_CREDITS" as const, amount: 10, knownTurns: 4 }, { currency: "USD" as const, amount: 2.5, knownTurns: 5 }] };
    const views = moneyViews(total, "billed", "native");
    expect(views.map((view) => view.text)).toEqual(["10.00 AI Credits", "$2.50"]);
    expect(views.every((view) => view.basis === "billed" && view.basisText === "billed")).toBe(true);
    expect(views[0]).toMatchObject({ currency: "AI_CREDITS", amount: 10, known: true, coverageNote: "known for 4 of 5 turns" });
    expect(views[1]?.coverageNote).toBeUndefined();
  });

  it("converts to one USD amount only when the view asks for usd", () => {
    const views = moneyViews(costTotal(100, 10, 10), "priced", "usd");
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({ currency: "USD", amount: 1, text: "$1.00" });
  });

  it("reads Unknown for a total with nothing known, never 0", () => {
    const [view] = moneyViews(costTotal(null, 0, 7), "reported", "native");
    expect(view).toMatchObject({ text: "Unknown", amount: null, currency: null, known: false, estimate: false, basis: "reported" });
    expect(view?.unknownNote).toBe("no reported figure for any of 7 turns");
  });

  it("keeps the USD unit on an unknown total in a usd view", () => {
    expect(moneyViews(usdTotal(null, 0, 3), "billed", "usd")[0]).toMatchObject({ currency: "USD", known: false });
  });

  it("carries the estimate tag", () => {
    expect(moneyViews(costTotal(5, 5, 5, { estimated: true }), "priced", "native")[0]?.estimate).toBe(true);
  });
});

describe("perCurrencyViews", () => {
  it("writes per-currency measures with the basis, or Unknown when empty", () => {
    expect(perCurrencyViews([{ currency: "USD", amount: 2 }], "priced", "native")[0]).toMatchObject({ text: "$2.00", basis: "priced", known: true });
    expect(perCurrencyViews([], "priced", "native")[0]).toMatchObject({ text: "Unknown", known: false, amount: null });
  });
});

describe("userPriceVersionIds on a money view", () => {
  const priced = { ...costTotal(10, 4, 5), userPriceVersionIds: ["mine-1"] };

  it("carries the total's user price versions on a known view", () => {
    expect(moneyViews(priced, "priced", "native")[0]?.userPriceVersionIds).toEqual(["mine-1"]);
  });

  it("never carries them on a billed or reported total, which has none", () => {
    expect(moneyViews(costTotal(10, 4, 5), "billed", "native")[0]).not.toHaveProperty("userPriceVersionIds");
    expect(moneyViews(costTotal(10, 4, 5), "reported", "native")[0]).not.toHaveProperty("userPriceVersionIds");
  });

  it("never carries them on an unknown view", () => {
    expect(moneyViews({ ...costTotal(null, 0, 3), userPriceVersionIds: ["mine-1"] }, "priced", "native")[0]).not.toHaveProperty("userPriceVersionIds");
  });

  it("per-currency measures take the ids of the total they derive from", () => {
    expect(perCurrencyViews([{ currency: "USD", amount: 1 }], "priced", "native", ["mine-1"])[0]?.userPriceVersionIds).toEqual(["mine-1"]);
    expect(perCurrencyViews([{ currency: "USD", amount: 1 }], "priced", "native")[0]).not.toHaveProperty("userPriceVersionIds");
  });
});

// Spend between turns (owner's decisions, 2026-12-16): a total of no turn
// with a known amount reads as that amount, never Unknown or "no turns".
describe("moneyViews over a total that holds only spend between turns", () => {
  it("is the known amount, with no coverage note", () => {
    const betweenOnly = { turns: 0, knownTurns: 0, betweenTurnsSessions: 1, amounts: [{ currency: "AI_CREDITS" as const, amount: 2, knownTurns: 0, betweenTurnsSessions: 1 }], usd: 0.02, estimated: false, apiEquivalentTurns: 0 };
    const [view, ...rest] = moneyViews(betweenOnly, "billed", "native");
    expect(rest).toEqual([]);
    expect(view).toMatchObject({ text: "2.00 AI Credits", amount: 2, known: true });
    expect(view).not.toHaveProperty("coverageNote");
    expect(moneyViews(betweenOnly, "billed", "usd")[0]).toMatchObject({ amount: 0.02, known: true });
  });
});
