// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { CostEstimate } from "@agent-cost-analyzer/domain";
import { UnknownLogProviderIdError } from "../../../data-sources/log-providers/registry.js";
import type { EstimateRequest } from "../../billing/estimate-service.js";
import { BadRequestError, InternalError, NotFoundError } from "../api-errors.js";
import { ESTIMATES_UNAVAILABLE_MESSAGE, EstimatesRouter } from "./estimates-router.js";

// Ledger v2 task 6.1b: the estimates router against a fake estimator only. The
// 404 for a product without estimates is ApiService's requireFeature.

const estimate = { p50: 1 } as unknown as CostEstimate;

describe("EstimatesRouter", () => {
  it("passes the parsed request on and returns the estimate", async () => {
    const seen: EstimateRequest[] = [];
    const router = new EstimatesRouter({ estimate: async (request) => (seen.push(request), estimate) });
    expect(await router.getCostEstimate({ projectId: "p1", sessions: "3" })).toBe(estimate);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ projectId: "p1", unit: "sessions", planned: 3 });
  });

  it("answers 400 for a bad query without estimating", async () => {
    let calls = 0;
    const router = new EstimatesRouter({ estimate: async () => (calls++, estimate) });
    await expect(router.getCostEstimate({})).rejects.toBeInstanceOf(BadRequestError);
    expect(calls).toBe(0);
  });

  it("answers 404 naming the project when the estimator does not know it", async () => {
    const router = new EstimatesRouter({ estimate: async () => null });
    const error = await router.getCostEstimate({ projectId: "ghost", sessions: "3" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NotFoundError);
    expect((error as Error).message).toBe('Unknown project id "ghost"');
  });

  it("words a source failure as a 500 and an unknown provider as a 400", async () => {
    const failing = new EstimatesRouter({
      estimate: async () => {
        throw new Error("disk");
      },
    });
    const error = await failing.getCostEstimate({ projectId: "p1", sessions: "3" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InternalError);
    expect((error as Error).message).toBe("Failed to load estimate: disk");

    const unknown = new EstimatesRouter({
      estimate: async () => {
        throw new UnknownLogProviderIdError("nope");
      },
    });
    await expect(unknown.getCostEstimate({ projectId: "p1", sessions: "3" })).rejects.toBeInstanceOf(BadRequestError);
  });

  it("words the unavailable message", () => {
    expect(ESTIMATES_UNAVAILABLE_MESSAGE).toBe("Estimates are not available in this product.");
  });
});
