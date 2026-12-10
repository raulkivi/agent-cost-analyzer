// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { SavingsReport } from "@agent-cost-analyzer/domain";
import { UnknownLogProviderIdError } from "../../../data-sources/log-providers/registry.js";
import type { SavingsQueries } from "../../savings/savings-service.js";
import { InvalidSavingsWindowError } from "../../savings/savings-window.js";
import { BadRequestError, InternalError } from "../api-errors.js";
import { SAVINGS_REPORT_UNAVAILABLE_MESSAGE, SavingsRouter } from "./savings-router.js";

// Ledger v2 task 6.1b: the savings router against a fake report service only.
// The 404 for a product without savings is ApiService's requireFeature.

const report = { findings: [] } as unknown as SavingsReport;

type Call = { filter: unknown; options: unknown; signal: AbortSignal | undefined };

function build(report_: SavingsQueries["report"] = async () => report) {
  const calls: Call[] = [];
  const router = new SavingsRouter({
    report: (filter, options, signal) => (calls.push({ filter, options, signal }), report_(filter, options, signal)),
  });
  return { router, calls };
}

describe("SavingsRouter", () => {
  it("passes the parsed window, provider and pricing to the service and returns its report", async () => {
    const { router, calls } = build();
    expect(await router.getSavingsReport({ since: "2026-01-01", until: "2026-01-31", provider: "p", pricing: "today", includeSimulated: "true" })).toBe(report);
    expect(calls[0]!.filter).toEqual({ providerId: "p", since: "2026-01-01", until: "2026-01-31" });
    expect(calls[0]!.options).toEqual({ pricing: "today", includeSimulated: true });
  });

  it("leaves absent fields out and simulates nothing by default", async () => {
    const { router, calls } = build();
    await router.getSavingsReport();
    expect(calls[0]!.filter).toEqual({});
    expect(calls[0]!.options).toEqual({ includeSimulated: false });
  });

  it("passes the caller's abort signal through", async () => {
    const { router, calls } = build();
    const controller = new AbortController();
    await router.getSavingsReport({}, controller.signal);
    expect(calls[0]!.signal).toBe(controller.signal);
  });

  it("answers 400 for a bad query without calling the service", async () => {
    const { router, calls } = build();
    await expect(router.getSavingsReport({ since: "yesterday" })).rejects.toBeInstanceOf(BadRequestError);
    await expect(router.getSavingsReport({ includeSimulated: "maybe" })).rejects.toBeInstanceOf(BadRequestError);
    expect(calls).toEqual([]);
  });

  it("answers 400 when the service rejects the window", async () => {
    const { router } = build(async () => {
      throw new InvalidSavingsWindowError("since after until");
    });
    const error = await router.getSavingsReport({}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestError);
    expect((error as Error).message).toBe("since after until");
  });

  it("words a source failure as a 500 and an unknown provider as a 400", async () => {
    const failing = build(async () => {
      throw new Error("disk");
    });
    const error = await failing.router.getSavingsReport({}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InternalError);
    expect((error as Error).message).toBe("Failed to load savings report: disk");

    const unknown = build(async () => {
      throw new UnknownLogProviderIdError("nope");
    });
    await expect(unknown.router.getSavingsReport({})).rejects.toBeInstanceOf(BadRequestError);
  });

  it("rethrows the abort reason as it is, whatever it is", async () => {
    const controller = new AbortController();
    const reason = new Error("canceled by the webview");
    const { router } = build(async () => {
      controller.abort(reason);
      throw reason;
    });
    await expect(router.getSavingsReport({}, controller.signal)).rejects.toBe(reason);

    const windowed = new AbortController();
    const abortedWindow = new InvalidSavingsWindowError("bad");
    const second = build(async () => {
      windowed.abort(abortedWindow);
      throw abortedWindow;
    });
    await expect(second.router.getSavingsReport({}, windowed.signal)).rejects.toBe(abortedWindow);
  });

  it("words the unavailable message", () => {
    expect(SAVINGS_REPORT_UNAVAILABLE_MESSAGE).toBe("The savings report is not available in this product.");
  });
});
