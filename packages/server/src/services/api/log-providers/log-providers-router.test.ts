// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { LogProviderStatus } from "@agent-cost-analyzer/domain";
import { UnknownLogProviderIdError } from "../../../data-sources/log-providers/registry.js";
import { BadRequestError } from "../api-errors.js";
import { LogProvidersRouter, type LogProviderSwitch } from "./log-providers-router.js";

// Ledger v2 task 6.1b: the log-providers router against a fake switch only.
// No registry, no ApiService, no transport.

function statusOf(activeProviderId: string): LogProviderStatus {
  return { activeProviderId, providers: [] } as unknown as LogProviderStatus;
}

function fakeSwitch(known: string[]): LogProviderSwitch & { active: string; setCalls: string[] } {
  const fake = {
    active: known[0]!,
    setCalls: [] as string[],
    getStatus: async () => statusOf(fake.active),
    setActive(id: string) {
      fake.setCalls.push(id);
      if (!known.includes(id)) throw new UnknownLogProviderIdError(id);
      fake.active = id;
    },
  };
  return fake;
}

describe("LogProvidersRouter", () => {
  it("reports the status of the switch", async () => {
    const router = new LogProvidersRouter(fakeSwitch(["vscode", "pi"]));
    expect(await router.getLogProviderStatus()).toEqual(statusOf("vscode"));
  });

  it("switches the active provider and answers the new status", async () => {
    const source = fakeSwitch(["vscode", "pi"]);
    const router = new LogProvidersRouter(source);
    expect(await router.setActiveLogProvider("pi")).toEqual(statusOf("pi"));
    expect(source.setCalls).toEqual(["pi"]);
  });

  it.each([undefined, null, 5, "", {}])("rejects the non-string or empty id %j with 400 before switching", async (id) => {
    const source = fakeSwitch(["vscode"]);
    const router = new LogProvidersRouter(source);
    await expect(router.setActiveLogProvider(id)).rejects.toBeInstanceOf(BadRequestError);
    expect(source.setCalls).toEqual([]);
  });

  it("maps an unknown provider id to 400 with the registry's message", async () => {
    const router = new LogProvidersRouter(fakeSwitch(["vscode"]));
    const error = await router.setActiveLogProvider("nope").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestError);
    expect((error as Error).message).toBe(new UnknownLogProviderIdError("nope").message);
  });

  it("rethrows any other switch failure unchanged", async () => {
    const boom = new Error("disk full");
    const router = new LogProvidersRouter({
      getStatus: async () => statusOf("vscode"),
      setActive: () => {
        throw boom;
      },
    });
    await expect(router.setActiveLogProvider("pi")).rejects.toBe(boom);
  });
});
