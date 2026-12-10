// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { AuditRollup, AuditedToolCall, SessionAudit } from "@agent-cost-analyzer/domain";
import { UnknownLogProviderIdError } from "../../../data-sources/log-providers/registry.js";
import { BadRequestError, InternalError, NotFoundError } from "../api-errors.js";
import { AuditRouter, type ApiAuditQueries } from "./audit-router.js";

// Ledger v2 task 6.1b: the audit router against a fake audit query service
// only. No ApiService, no transport.

const audit = { sessionId: "s1" } as unknown as SessionAudit;
const rollup = { sessions: 1 } as unknown as AuditRollup;
const calls = { total: 1, calls: [{ id: "c" } as unknown as AuditedToolCall] };

function queries(overrides: Partial<ApiAuditQueries> = {}): ApiAuditQueries {
  return {
    getSessionAudit: async () => audit,
    listToolCalls: async () => calls,
    getRollup: async () => rollup,
    ...overrides,
  };
}

describe("AuditRouter", () => {
  it("returns a session's audit and passes the ?provider= through", async () => {
    const seen: unknown[] = [];
    const router = new AuditRouter(queries({ getSessionAudit: async (id, provider) => (seen.push([id, provider]), audit) }));
    expect(await router.getSessionAudit("s1", { provider: "p" })).toBe(audit);
    expect(await router.getSessionAudit("s1")).toBe(audit);
    expect(await router.getSessionAudit("s1", { provider: "" })).toBe(audit);
    expect(seen).toEqual([["s1", "p"], ["s1", undefined], ["s1", undefined]]);
  });

  it("answers 404 for an unknown session, 400 for an unknown provider, 500 for a source failure", async () => {
    const missing = new AuditRouter(queries({ getSessionAudit: async () => null, listToolCalls: async () => null }));
    await expect(missing.getSessionAudit("x")).rejects.toEqual(new NotFoundError('Unknown session id "x"'));
    await expect(missing.listToolCalls("x")).rejects.toEqual(new NotFoundError('Unknown session id "x"'));

    const unknown = new UnknownLogProviderIdError("zz");
    const badProvider = new AuditRouter(queries({ getSessionAudit: async () => { throw unknown; } }));
    await expect(badProvider.getSessionAudit("s1")).rejects.toEqual(new BadRequestError(unknown.message));

    const broken = new AuditRouter(queries({ getSessionAudit: async () => { throw new Error("disk"); }, listToolCalls: async () => { throw new Error("disk"); }, getRollup: async () => { throw new Error("disk"); } }));
    await expect(broken.getSessionAudit("s1")).rejects.toBeInstanceOf(InternalError);
    await expect(broken.getSessionAudit("s1")).rejects.toThrow('Failed to load audit for session "s1": disk');
    await expect(broken.listToolCalls("s1")).rejects.toThrow('Failed to load tool calls for session "s1": disk');
    await expect(broken.getAuditRollup()).rejects.toThrow("Failed to load audit rollup: disk");
  });

  it("lists tool calls with the parsed filter, 400 for a bad filter", async () => {
    const seen: unknown[] = [];
    const router = new AuditRouter(queries({ listToolCalls: async (id, filter, provider) => (seen.push([id, filter, provider]), calls) }));
    expect(await router.listToolCalls("s1", { provider: "p" })).toBe(calls);
    expect(seen).toHaveLength(1);
    expect((seen[0] as unknown[])[0]).toBe("s1");
    expect((seen[0] as unknown[])[2]).toBe("p");
    await expect(router.listToolCalls("s1", { limit: "-1" })).rejects.toBeInstanceOf(BadRequestError);
  });

  it("rolls up with the parsed range, 400 for a bad range", async () => {
    const seen: unknown[] = [];
    const router = new AuditRouter(queries({ getRollup: async (filter) => (seen.push(filter), rollup) }));
    expect(await router.getAuditRollup()).toBe(rollup);
    expect(seen).toHaveLength(1);
    await expect(router.getAuditRollup({ since: "not-a-date" })).rejects.toBeInstanceOf(BadRequestError);
  });
});
