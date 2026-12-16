// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import {
  costRollupSchema,
  monthlyAllowanceAnswerSchema,
  repositoryListSchema,
  sessionCostSchema,
  statementAnswerSchema,
  type Session,
} from "@agent-cost-analyzer/domain";
import { FileAllowanceSettingsStore } from "../data-sources/log-providers/file-allowance-settings-store.js";
import { loadVendorProfiles } from "../data-sources/vendor-profiles/loader.js";
import { createMcpServer } from "../mcp/mcp-server.js";
import { GAP_SESSION_ID, writeAgentHostGapSession } from "../test-support/agent-host-gap-session.js";
import { InMemoryStatementStore } from "../test-support/in-memory-statement-store.js";
import { composeLogProviders } from "./compose-log-providers.js";
import { createMonthlyAllowance } from "./create-monthly-allowance.js";
import { createStandalonePriceBook } from "./create-price-book.js";
import { createStandaloneAttribution } from "./create-standalone-attribution.js";
import { createTurnPricer } from "./create-turn-pricer.js";
import { createMcpServices } from "./mcp-services.js";

// One answer across surfaces (owner's decisions, 2026-12-16): an Agent Host
// session whose turns cost 1 and 2 AI Credits and whose running total is 5
// costs 5 wherever a surface bills it, through the standalone composition.

const NOW = new Date("2026-11-12T12:00:00.000Z");
const STARTED = Date.UTC(2026, 10, 3, 9, 0, 0);

type ToolResult = Awaited<ReturnType<Client["callTool"]>>;
const structured = (result: ToolResult) => {
  if (result.isError) throw new Error(JSON.stringify(result.content));
  return result.structuredContent;
};
const aiCredits = (amounts: readonly { currency: string; amount: number }[]) => amounts.find((amount) => amount.currency === "AI_CREDITS")?.amount;

describe("an Agent Host session with spend between turns, across surfaces", () => {
  let dir: string;
  let mcp: Client;
  let session: Session | null;

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "agent-host-between-turns-"));
    const userDataDir = path.join(dir, "user-data");
    const appSettingsDir = path.join(dir, "app-settings");
    const workingFolder = path.join(dir, "work", "gap");
    mkdirSync(workingFolder, { recursive: true });
    mkdirSync(appSettingsDir, { recursive: true });
    writeAgentHostGapSession(userDataDir, {
      startTimeMs: STARTED,
      workingFolder,
      turns: [
        { nanoAiu: 1e9, sessionNanoAiu: 1e9 },
        { nanoAiu: 2e9, sessionNanoAiu: 5e9 },
      ],
    });
    writeFileSync(
      path.join(appSettingsDir, "projects.json"),
      JSON.stringify({ version: 1, projects: [{ id: "gap", name: "Gap", members: [{ repository: `path:${workingFolder}` }] }] }),
    );
    new FileAllowanceSettingsStore(appSettingsDir).write({ aiCredits: 1000, resetDay: 1, warnAtPercent: 80 });

    const { registry } = composeLogProviders({
      // The standalone composition takes no null here; a missing file is its "none".
      sessionStoreDbPath: path.join(dir, "no-session-store.db"),
      debugLogsDirPaths: [],
      agentTracesDbPath: null,
      agentHostUserDataDir: userDataDir,
      vscodeSettingsPath: null,
      appSettingsDir,
      mitmproxyCapturesDirPath: null,
      piAgentSessionsDirPath: null,
      systemPromptLogPath: null,
      claudeCodeProjectsDirPath: null,
    });
    session = await registry.getProvider("vscode").readSession(GAP_SESSION_ID);
    const now = () => NOW;
    const attribution = createStandaloneAttribution(registry, appSettingsDir);
    const priceBook = createStandalonePriceBook(appSettingsDir, attribution.catalog);
    const services = createMcpServices(
      registry,
      "0.1.0-test",
      undefined,
      attribution,
      createTurnPricer(priceBook, now),
      priceBook,
      { store: new InMemoryStatementStore(), projects: attribution.catalog, priceBookHash: () => "test", timeZone: "UTC" },
      { profiles: loadVendorProfiles(), priceBook },
      now,
    );
    const server = createMcpServer({
      ...services,
      priceBook,
      monthlyAllowance: createMonthlyAllowance(registry, appSettingsDir, { agentHostUserDataDir: userDataDir, now, timeZone: "UTC" }),
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    mcp = new Client({ name: "test-client", version: "1.0.0" });
    await Promise.all([server.connect(serverTransport), mcp.connect(clientTransport)]);
  });

  afterAll(async () => {
    await mcp?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("Session.costAiCredits is the running total, 5", () => {
    expect(session?.costAiCredits).toEqual({ known: true, value: 5 });
    expect(session?.betweenTurnsSpend?.aiCredits).toBe(2);
  });

  it("get_session_cost totals 5 over its 2 turns", async () => {
    const cost = sessionCostSchema.parse(structured(await mcp.callTool({ name: "get_session_cost", arguments: { sessionId: GAP_SESSION_ID, provider: "vscode" } })));
    expect(cost.totals.aiCredits).toMatchObject({ value: 5, knownTurns: 2, turns: 2 });
    expect(aiCredits(cost.cost.billed.amounts)).toBe(5);
    expect(cost.betweenTurns?.aiCredits).toBe(2);
  });

  it("get_cost_rollup totals 5", async () => {
    const rollup = costRollupSchema.parse(structured(await mcp.callTool({ name: "get_cost_rollup", arguments: {} })));
    expect(rollup.totals.aiCredits.value).toBe(5);
    expect(rollup.turnCount).toBe(2);
    expect(rollup.betweenTurns).toEqual({ aiCredits: 2, sessions: 1 });
  });

  it("the statement for its project and month totals 5, with coverage of its 2 turns", async () => {
    const answer = statementAnswerSchema.parse(structured(await mcp.callTool({ name: "get_statement", arguments: { projectId: "gap", period: "2026-11" } })));
    const { statement } = answer;
    expect(statement.totals).toEqual([{ currency: "AI_CREDITS", lines: 5, markup: 0, fixed: 0, total: 5 }]);
    expect(statement.coverage).toEqual({ turns: 2, knownTurns: 2 });
    expect(statement.lines.find((line) => line.betweenTurns)).toMatchObject({ amount: 2, turns: 0, sessions: 1 });
  });

  it("the statement for its project and day totals 5", async () => {
    const answer = statementAnswerSchema.parse(structured(await mcp.callTool({ name: "get_statement", arguments: { projectId: "gap", period: "2026-11-03..2026-11-03" } })));
    expect(answer.statement.totals).toEqual([{ currency: "AI_CREDITS", lines: 5, markup: 0, fixed: 0, total: 5 }]);
  });

  it("the monthly allowance has used 5", async () => {
    const answer = monthlyAllowanceAnswerSchema.parse(structured(await mcp.callTool({ name: "get_monthly_allowance", arguments: {} })));
    expect(answer.state).toBe("known");
    expect(answer.figures).toMatchObject({ used: 5 });
  });

  it("list_repositories counts 5 on its repository", async () => {
    const list = repositoryListSchema.parse(structured(await mcp.callTool({ name: "list_repositories", arguments: {} })));
    expect(list.repositories).toHaveLength(1);
    expect(list.repositories[0]!.aiCredits).toEqual({ value: 5, knownSessions: 1, sessions: 1 });
  });
});
