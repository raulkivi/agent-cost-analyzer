// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { apiMethodSchema } from "@agent-cost-analyzer/domain";
import { ApiRequestError } from "./api-request-error.js";
import { InMemoryTransport, type InMemoryAnswers } from "./in-memory-transport.js";
import { describeApiTransportContract, type ContractHarness } from "./transport-contract.js";

// Every method answers with the harness's current outcome.
function harness(): ContractHarness {
  let outcome: () => unknown = () => ({});
  const answers = Object.fromEntries(apiMethodSchema.options.map((method) => [method, () => outcome()])) as InMemoryAnswers;
  return {
    transport: new InMemoryTransport(answers),
    succeedWith: (value) => {
      outcome = () => value;
    },
    failWith: (status, message) => {
      outcome = () => {
        throw new ApiRequestError("in-memory", status, message);
      };
    },
    hang: () => {
      outcome = () => new Promise(() => undefined);
    },
  };
}

describeApiTransportContract("InMemoryTransport", harness);

describe("InMemoryTransport", () => {
  it("answers from the fixture, by method and params", async () => {
    const transport = new InMemoryTransport({ getSession: (params: unknown) => ({ id: (params as { id: string }).id }) });

    await expect(transport.call("getSession", { id: "s1" })).resolves.toEqual({ id: "s1" });
  });

  it("answers a plain value as it is", async () => {
    const transport = new InMemoryTransport({ listSessions: [] });

    await expect(transport.call("listSessions")).resolves.toEqual([]);
  });

  it("logs every call in order, with its params", async () => {
    const transport = new InMemoryTransport({ getSession: {}, listSessions: [] });

    await transport.call("listSessions");
    await transport.call("getSession", { id: "s1" });

    expect(transport.calls).toEqual([
      { method: "listSessions", params: undefined },
      { method: "getSession", params: { id: "s1" } },
    ]);
  });

  it("rejects a method the fixture does not answer, naming it", async () => {
    const transport = new InMemoryTransport({});

    await expect(transport.call("getInsights", {})).rejects.toThrow("InMemoryTransport has no answer for getInsights");
  });

  it("hands out a copy, so a caller cannot change the fixture", async () => {
    const fixture = { id: "s1", turns: [] as unknown[] };
    const transport = new InMemoryTransport({ getSession: fixture });

    const first = await transport.call<{ turns: unknown[] }>("getSession", { id: "s1" });
    first.turns.push("changed");

    expect(fixture.turns).toEqual([]);
    await expect(transport.call("getSession", { id: "s1" })).resolves.toEqual({ id: "s1", turns: [] });
  });

  it("answers asynchronously, as a backend does", async () => {
    const transport = new InMemoryTransport({ listSessions: [] });
    let settled = false;

    const pending = transport.call("listSessions").then(() => {
      settled = true;
    });

    expect(settled).toBe(false);
    await pending;
    expect(settled).toBe(true);
  });
});
