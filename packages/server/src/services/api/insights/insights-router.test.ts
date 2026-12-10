// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { InsightsDataset } from "@agent-cost-analyzer/domain";
import { UnknownLogProviderIdError } from "../../../data-sources/log-providers/registry.js";
import { BadRequestError, InternalError } from "../api-errors.js";
import { InsightsRouter, type ApiInsights } from "./insights-router.js";

// Ledger v2 task 6.1b: the insights router against a fake dataset source only.

const dataset = { sessions: [] } as unknown as InsightsDataset;

describe("InsightsRouter", () => {
  it("returns the dataset for the parsed range", async () => {
    const seen: unknown[] = [];
    const router = new InsightsRouter({ getDataset: async (filter) => (seen.push(filter), dataset) });
    expect(await router.getInsights()).toBe(dataset);
    expect(await router.getInsights({ since: "2026-01-01" })).toBe(dataset);
    expect(seen).toHaveLength(2);
    expect(seen[1]).not.toEqual(seen[0]);
  });

  it("answers 400 for a bad range without reading the source", async () => {
    let reads = 0;
    const router = new InsightsRouter({ getDataset: async () => (reads++, dataset) });
    await expect(router.getInsights({ since: "not-a-date" })).rejects.toBeInstanceOf(BadRequestError);
    expect(reads).toBe(0);
  });

  it("words a source failure as 500 and an unknown provider as 400", async () => {
    const broken: ApiInsights = { getDataset: async () => { throw new Error("disk"); } };
    await expect(new InsightsRouter(broken).getInsights()).rejects.toBeInstanceOf(InternalError);
    await expect(new InsightsRouter(broken).getInsights()).rejects.toThrow("Failed to load insights: disk");
    const unknown = new UnknownLogProviderIdError("zz");
    const bad: ApiInsights = { getDataset: async () => { throw unknown; } };
    await expect(new InsightsRouter(bad).getInsights()).rejects.toEqual(new BadRequestError(unknown.message));
  });
});
