// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { InsightsDataset } from "@agent-cost-analyzer/domain";
import { FakeProvider, sampleSessions, lookup } from "../../test-support/audit-fakes.js";
import { AnalysisQueryService } from "../analysis/analysis-query-service.js";
import type { DatasetOptions } from "../insights/insights-service.js";
import type { SessionRangeFilter } from "../tool-audit/audit-query-service.js";
import { costCubeSourceOf } from "./cost-analysis-service.js";

// Session cache §13: every cost answer (cost cube: cost tools, Dashboard cost
// API, statements, estimates; and the cost rollup) reads the cost projection
// of the Insights dataset; the findings keep reading the full one.

const EMPTY: InsightsDataset = { generatedAt: "t", providers: [], sessions: [], turns: [], toolCalls: [], findings: [] };

function recordingReader() {
  const calls: [SessionRangeFilter, DatasetOptions | undefined][] = [];
  return {
    calls,
    async getDataset(filter: SessionRangeFilter, options?: DatasetOptions) {
      calls.push([filter, options]);
      return EMPTY;
    },
  };
}

describe("cost projection wiring", () => {
  it("builds the cost cube from the cost projection, priced in the asked mode", async () => {
    const reader = recordingReader();

    await costCubeSourceOf(reader).getCube({ since: "2026-10-01" }, "today");

    expect(reader.calls).toEqual([[{ since: "2026-10-01" }, { pricing: "today", projection: "cost" }]]);
  });

  it("builds the cost rollup from the cost projection and the findings from the full dataset", async () => {
    const reader = recordingReader();
    const analysis = new AnalysisQueryService(lookup(new FakeProvider("fake", sampleSessions)), reader);

    await analysis.getCostRollup({ limit: 5 });
    await analysis.listFindings({ limit: 5 }, {});

    expect(reader.calls.map(([, options]) => options?.projection ?? "full")).toEqual(["cost", "full"]);
  });
});
