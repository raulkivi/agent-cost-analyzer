// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { AllowanceSettingsWrite, MonthlyAllowanceAnswer } from "@agent-cost-analyzer/domain";
import { BadRequestError } from "../api-errors.js";
import { AllowanceRouter, MONTHLY_ALLOWANCE_UNAVAILABLE_MESSAGE } from "./allowance-router.js";

// Ledger v2 task 6.1b: the allowance router against a fake allowance service
// only. The 404 for a product without one is ApiService's requireFeature.

const answer = { state: "ok" } as unknown as MonthlyAllowanceAnswer;

describe("AllowanceRouter", () => {
  it("returns the current allowance", async () => {
    const router = new AllowanceRouter({ get: async () => answer, save: async () => answer });
    expect(await router.getMonthlyAllowance()).toBe(answer);
  });

  it("saves a valid body and passes the parsed settings on", async () => {
    const saved: AllowanceSettingsWrite[] = [];
    const router = new AllowanceRouter({ get: async () => answer, save: async (s) => (saved.push(s), answer) });
    expect(await router.setMonthlyAllowance({ aiCredits: 1000, resetDay: 5, warnAtPercent: 90 })).toBe(answer);
    expect(saved).toEqual([{ aiCredits: 1000, resetDay: 5, warnAtPercent: 90 }]);
  });

  it("answers 400 naming the fields for an invalid body and writes nothing", async () => {
    let saves = 0;
    const router = new AllowanceRouter({ get: async () => answer, save: async () => (saves++, answer) });
    const error = await router.setMonthlyAllowance("nope").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestError);
    expect((error as Error).message).toMatch(/^body: /);
    expect(saves).toBe(0);
  });

  it("words the unavailable message", () => {
    expect(MONTHLY_ALLOWANCE_UNAVAILABLE_MESSAGE).toBe("The monthly allowance is not available in this product.");
  });
});
