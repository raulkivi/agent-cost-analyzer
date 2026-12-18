// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Session, Turn } from "@agent-cost-analyzer/domain";
import { describe, expect, it } from "vitest";
import { createTurnPricer } from "../../composition/create-turn-pricer.js";
import { buildCostCube } from "../../services/cost-analysis/cost-cube.js";
import { buildCostRollup } from "../../services/cost/cost-rollup-builder.js";
import { ProjectCatalog } from "../../services/cost-attribution/project-catalog.js";
import { RepositoryResolver } from "../../services/cost-attribution/repository-resolver.js";
import { SessionAttributor } from "../../services/cost-attribution/session-attributor.js";
import { ProfileVendorResolver } from "../../services/cost-attribution/vendor-resolver.js";
import { InsightsService } from "../../services/insights/insights-service.js";
import { BundledPriceBookSource } from "../../services/pricing/bundled-price-book-source.js";
import { PriceBook } from "../../services/pricing/price-book.js";
import { FakeProvider } from "../../test-support/audit-fakes.js";
import { countingSessionCache } from "../../test-support/counting-session-cache.js";
import { analyzeSession, bash, turn } from "../../test-support/insights-fakes.js";
import { InMemoryFileSystem } from "../../test-support/in-memory-file-system.js";
import { InMemoryProjectStore } from "../../test-support/in-memory-project-store.js";
import { FIXTURE_VENDOR_PROFILES_DIR } from "../../test-support/vendor-profiles-dir.js";
import { ClaudeCodeLogProvider } from "../claude-code/claude-code-log-provider.js";
import { PiAgentLogProvider } from "../pi-agent/pi-agent-log-provider.js";
import { loadVendorProfiles } from "../vendor-profiles/loader.js";
import { costSessionOf } from "./cost-session.js";
import { canReadCostSession, type CostSessionReader, type LogProvider } from "./log-provider.js";
import { NoSessionCache } from "./session-cache/session-cache.js";

// Session cache §13, the one-source-of-truth check: for every fixture session
// of every provider with a cost read, the cost read's cost fields equal the
// full read's, and the whole cost read equals the full read's cost shape
// (costSessionOf). Then, over the same fixtures, the cost answers built from
// the cost projection of the dataset equal those built from the full one.

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../fixtures");
const subagentCases = path.join(fixtures, "claude-code", "subagents");

// Every folder shaped like a Claude Code projects directory.
const claudeCodeRoots = [
  path.join(fixtures, "claude-code"),
  path.join(fixtures, "claude-code-audit"),
  ...readdirSync(subagentCases, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(subagentCases, entry.name)),
];

type CostReadingProvider = LogProvider & CostSessionReader;

const piRoots: { root: string; sidecar: string | null }[] = [
  { root: path.join(fixtures, "pi-agent"), sidecar: null },
  { root: path.join(fixtures, "pi-agent", "generated"), sidecar: path.join(fixtures, "pi-agent", "generated", "pi-linear.system-prompts.jsonl") },
];

const cacheOf = (cached: boolean) => (cached ? countingSessionCache({ salt: "eq" }) : new NoSessionCache());

// Each case builds its providers twice: with no cache (every read builds its
// own flavor) and with the cache (the listing seeds the cost tier).
const costReaders: { name: string; make: (cached: boolean) => CostReadingProvider }[] = [
  ...claudeCodeRoots.map((root) => ({
    name: `Claude Code ${path.relative(fixtures, root)}`,
    make: (cached: boolean) => new ClaudeCodeLogProvider({ projectsDirPath: root, sessionCache: cacheOf(cached) }),
  })),
  ...piRoots.map(({ root, sidecar }) => ({
    name: `pi ${path.relative(fixtures, root)}${sidecar ? " with a system-prompt log" : ""}`,
    make: (cached: boolean) => new PiAgentLogProvider({ sessionsDirPath: root, systemPromptLogPath: sidecar, sessionCache: cacheOf(cached) }),
  })),
];

// What a cost answer reads of a session and its turns (cost cube, rollup,
// statements, estimates, through attribution and pricing).
function costFieldsOf(session: Session) {
  const turnFields = (turn: Turn) => ({
    index: turn.index,
    usage: turn.usage,
    startedAt: turn.startedAt,
    workspace: turn.workspace,
    triggeredEvent: turn.triggeredEvent,
  });
  return {
    id: session.id,
    providerId: session.providerId,
    title: session.title,
    model: session.model,
    startedAt: session.startedAt,
    workspace: session.workspace,
    turnCount: session.turnCount,
    costAiCredits: session.costAiCredits,
    subagentSpend: session.subagentSpend,
    betweenTurnsSpend: session.betweenTurnsSpend,
    usageDataAvailable: session.usageDataAvailable,
    capture: session.capture,
    copilotHarness: session.copilotHarness,
    turns: session.turns.map(turnFields),
  };
}

describe("cost read equals the full read on every cost field", () => {
  it("covers fixture folders of every provider with a cost read", () => {
    expect(costReaders.length).toBeGreaterThan(4);
    for (const { make } of costReaders) expect(canReadCostSession(make(false))).toBe(true);
  });

  describe.each(costReaders)("$name", ({ make }) => {
    it.each([false, true])("with the session cache %s", async (cached) => {
      const full = make(cached);
      const cost = make(cached);
      const listed = await cost.listSessions();
      expect(listed.length).toBeGreaterThan(0);

      for (const { id } of listed) {
        const fullSession = await full.readSession(id);
        const costSession = await cost.readCostSession(id);
        expect(fullSession).not.toBeNull();
        expect(costFieldsOf(costSession!)).toEqual(costFieldsOf(fullSession!));
        expect(costSession).toEqual(costSessionOf(fullSession!));
      }
    });
  });
});

function attributor() {
  return new SessionAttributor({
    repositories: new RepositoryResolver(new InMemoryFileSystem({ "/home/dev/project/.git/config": '[remote "origin"]\n\turl = git@github.com:acme/project.git\n' })),
    projects: new ProjectCatalog(
      new InMemoryProjectStore(JSON.stringify({ version: 1, projects: [{ id: "demo", name: "Demo", members: [{ repository: "github.com/acme/project" }] }] })),
    ),
    vendors: new ProfileVendorResolver(loadVendorProfiles(FIXTURE_VENDOR_PROFILES_DIR)),
    homeDir: "/home/dev",
  });
}

describe("cost answers from the cost projection equal those from the full dataset", () => {
  const now = () => new Date("2026-12-18T12:00:00.000Z");
  const providers = (): LogProvider[] => [
    ...claudeCodeRoots.map((root, index) =>
      Object.assign(new ClaudeCodeLogProvider({ projectsDirPath: root, sessionCache: countingSessionCache({ salt: "eq" }) }), { id: `claude-code-${index}` }),
    ),
    new PiAgentLogProvider({ sessionsDirPath: path.join(fixtures, "pi-agent"), sessionCache: countingSessionCache({ salt: "eq" }) }),
    // No cost read of its own: the projection falls back to its full read.
    Object.assign(new FakeProvider("fake", [analyzeSession("f1", "2026-12-01T10:00:00.000Z", [turn(0, [bash("ls")])])]), { label: "Fake" }),
  ];
  const service = () =>
    new InsightsService({ listProviders: providers }, [], now, attributor(), createTurnPricer(new PriceBook(new BundledPriceBookSource()), now));

  it.each(["as-of-use", "today"] as const)("priced %s", async (pricing) => {
    const fullDataset = await service().getDataset({ limit: 500 }, { pricing });
    const costDataset = await service().getDataset({ limit: 500 }, { pricing, projection: "cost" });

    expect(costDataset.turns.length).toBeGreaterThan(20);
    expect(buildCostCube(costDataset).rows).toEqual(buildCostCube(fullDataset).rows);
    expect(buildCostRollup(costDataset, {}, { now: now() })).toEqual(buildCostRollup(fullDataset, {}, { now: now() }));
    expect(costDataset.sessions).toEqual(fullDataset.sessions);
    expect(costDataset.providers).toEqual(fullDataset.providers);
  });
});
