// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Session } from "@agent-cost-analyzer/domain";
import { describe, expect, it } from "vitest";
import { costSessionOf } from "../../data-sources/log-providers/cost-session.js";
import type { CostSessionReader } from "../../data-sources/log-providers/log-provider.js";
import { FakeProvider } from "../../test-support/audit-fakes.js";
import { analyzeSession, bash, turn } from "../../test-support/insights-fakes.js";
import type { FindingDetector } from "./finding-detector.js";
import { InsightsService } from "./insights-service.js";

// Session cache §13: the cost projection of the Insights dataset, for the cost
// answers (cost cube, cost rollup). It reads each provider's cost session where
// it has one, builds no tool-call rows and runs no finding detector.

const NOW = new Date("2026-12-18T08:00:00.000Z");
const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}T10:00:00.000Z`;

class CostReadingProvider extends FakeProvider implements CostSessionReader {
  costReads = 0;
  constructor(id: string, private readonly own: Session[]) {
    super(id, own);
  }
  async readCostSession(id: string): Promise<Session | null> {
    this.costReads += 1;
    const found = this.own.find((session) => session.id === id);
    return found ? costSessionOf(found) : null;
  }
}

class CountingDetector implements FindingDetector {
  calls = 0;
  detect() {
    this.calls += 1;
    return [];
  }
}

const sessions = () => [analyzeSession("s1", day(1), [turn(0, [bash("ls")]), turn(1, [bash("pwd"), bash("cd x")])])];

describe("InsightsService cost projection", () => {
  it("reads the cost session where the provider has one, else the full session", async () => {
    const withCost = new CostReadingProvider("a", sessions());
    const without = new FakeProvider("b", sessions());
    const service = new InsightsService({ listProviders: () => [withCost, without] }, [], () => NOW);

    const dataset = await service.getDataset({}, { projection: "cost" });

    expect([withCost.costReads, withCost.reads, without.reads]).toEqual([1, 0, 1]);
    expect(dataset.sessions.map((session) => session.key)).toEqual(["a:s1", "b:s1"]);
    expect(dataset.turns).toHaveLength(4);
  });

  it("builds no tool-call rows and runs no detector", async () => {
    const detector = new CountingDetector();
    const service = new InsightsService({ listProviders: () => [new FakeProvider("b", sessions())] }, [detector], () => NOW);

    const dataset = await service.getDataset({}, { projection: "cost" });

    expect(dataset.toolCalls).toEqual([]);
    expect(dataset.findings).toEqual([]);
    expect(detector.calls).toBe(0);
  });

  it("keeps the full dataset by default", async () => {
    const detector = new CountingDetector();
    const provider = new CostReadingProvider("a", sessions());
    const service = new InsightsService({ listProviders: () => [provider] }, [detector], () => NOW);

    const dataset = await service.getDataset({});

    expect([provider.costReads, provider.reads, detector.calls]).toEqual([0, 1, 1]);
    expect(dataset.toolCalls).toHaveLength(3);
  });
});
