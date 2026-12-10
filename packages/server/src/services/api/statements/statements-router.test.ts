// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { StatementAnswer } from "@agent-cost-analyzer/domain";
import { StatementAlreadyIssuedError } from "../../../data-sources/statements/file-statement-store.js";
import {
  AlreadyIssuedError,
  PeriodNotEndedError,
  UnknownStatementPeriodError,
  UnknownStatementProjectError,
  type StatementQueries,
  type StatementRequest,
} from "../../billing/statement-service.js";
import { BadRequestError, ConflictError, InternalError, NotFoundError } from "../api-errors.js";
import { STATEMENTS_UNAVAILABLE_MESSAGE, StatementsRouter } from "./statements-router.js";

// Ledger v2 task 6.1b: the statements router against a fake statement service
// only. The 404 for a product without statements is ApiService's requireFeature.

const answer = { kind: "draft" } as unknown as StatementAnswer;

function routerWith(overrides: Partial<StatementQueries> = {}) {
  const gets: StatementRequest[] = [];
  const issues: StatementRequest[] = [];
  const router = new StatementsRouter({
    get: async (request) => (gets.push(request), answer),
    issue: async (request) => (issues.push(request), answer),
    ...overrides,
  });
  return { router, gets, issues };
}

const failing = (error: unknown): Partial<StatementQueries> => ({
  get: async () => {
    throw error;
  },
  issue: async () => {
    throw error;
  },
});

describe("StatementsRouter", () => {
  it("reads a statement for the parsed request", async () => {
    const { router, gets } = routerWith();
    expect(await router.getStatement({ projectId: "p", period: "2026-01", provider: "x", limit: "5" })).toBe(answer);
    expect(gets).toEqual([{ projectId: "p", period: "2026-01", providerId: "x", limit: 5 }]);
  });

  it("leaves out the optional fields that are absent", async () => {
    const { router, gets } = routerWith();
    await router.getStatement({ projectId: "p", period: "2026-01" });
    expect(gets).toEqual([{ projectId: "p", period: "2026-01" }]);
  });

  it.each([
    [{ period: "2026-01" }, /^projectId is required\.$/],
    [{ projectId: "p" }, /^period is required/],
    [{ projectId: "p", period: "2026-01", limit: "1.5" }, /^limit must be a whole number\.$/],
    [{ projectId: "p", period: "2026-01", limit: "-1" }, /^limit must be a whole number\.$/],
    [{ projectId: "", period: "2026-01" }, /^projectId is required\.$/],
  ])("answers 400 for the query %j without calling the service", async (query, message) => {
    const { router, gets } = routerWith();
    const error = await router.getStatement(query).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestError);
    expect((error as Error).message).toMatch(message);
    expect(gets).toEqual([]);
  });

  it("answers 404 naming the project when a read finds none", async () => {
    const { router } = routerWith({ get: async () => null });
    const error = await router.getStatement({ projectId: "ghost", period: "2026-01" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NotFoundError);
    expect((error as Error).message).toBe('Unknown project id "ghost"');
  });

  it("issues a statement for the body's project and period", async () => {
    const { router, issues } = routerWith();
    expect(await router.issueStatement("p", "2026-01")).toBe(answer);
    expect(issues).toEqual([{ projectId: "p", period: "2026-01" }]);
  });

  it("answers 400 for an issue without a project or a string period", async () => {
    const { router, issues } = routerWith();
    await expect(router.issueStatement(undefined, "2026-01")).rejects.toBeInstanceOf(BadRequestError);
    await expect(router.issueStatement("p", 202601)).rejects.toBeInstanceOf(BadRequestError);
    expect(issues).toEqual([]);
  });

  it.each([
    ["an unknown period", new UnknownStatementPeriodError("zz"), BadRequestError],
    ["an unknown project", new UnknownStatementProjectError("ghost"), NotFoundError],
    ["a period not ended", new PeriodNotEndedError("later"), ConflictError],
    ["an already issued statement", new AlreadyIssuedError("done"), ConflictError],
    ["an already frozen file", new StatementAlreadyIssuedError("p", "2026-01"), ConflictError],
    ["any other failure", new Error("disk"), InternalError],
  ])("maps %s on a read and on an issue", async (_name, failure, expected) => {
    const { router } = routerWith(failing(failure));
    await expect(router.getStatement({ projectId: "p", period: "2026-01" })).rejects.toBeInstanceOf(expected);
    await expect(router.issueStatement("p", "2026-01")).rejects.toBeInstanceOf(expected);
  });

  it("words the unavailable message", () => {
    expect(STATEMENTS_UNAVAILABLE_MESSAGE).toBe("Billing statements are not available in this product.");
  });
});
