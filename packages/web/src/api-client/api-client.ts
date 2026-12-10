// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type {
  AllowanceSettingsWrite,
  AuditRollup,
  ConfigStatus,
  CostComparison,
  CostEstimate,
  CostSeries,
  CostVariance,
  InsightsDataset,
  MonthlyAllowanceAnswer,
  ProjectCost,
  ProjectsFile,
  ProjectsState,
  RepositoryList,
  SavingsReport,
  Session,
  SessionAudit,
  SessionReplay,
  SessionReplayComparison,
  StatementAnswer,
  TurnInspectorDetail,
  VendorComparison,
} from "@agent-cost-analyzer/domain";
import { fetchAuditRollup, fetchSessionAudit, type RollupQuery } from "./audit.js";
import { fetchConfigStatus, updateRetentionThreshold } from "./config-status.js";
import {
  fetchCostComparison,
  fetchCostTimeSeries,
  fetchCostVariance,
  fetchProjectCost,
  type CostCompareQuery,
  type CostSeriesQuery,
  type CostVarianceQuery,
  type ProjectCostQuery,
} from "./cost-analysis.js";
import { getApiTransport } from "./current-transport.js";
import { getMonthlyAllowance, setMonthlyAllowance } from "./monthly-allowance.js";
import { fetchInsights, type InsightsQuery } from "./insights.js";
import { compareSessionReplay, fetchSessionReplay, type SessionReplayComparisonQuery, type SessionReplayQuery } from "./replay.js";
import { fetchSavingsReport, type SavingsQuery } from "./savings.js";
import { fetchSession, fetchSystemPromptText, fetchTurnInspectorDetail } from "./sessions.js";
import { fetchCostEstimate, fetchProjects, fetchRepositoryList, fetchStatement, issueStatement, saveProjects, type EstimateQuery, type StatementQuery } from "./statements.js";
import type { ApiTransport } from "./transport.js";
import { compareScenario, fetchScenario } from "./vendor-simulation.js";

// The typed calls that features and shared hooks depend on, instead of the
// api-client functions' module-level transport (architecture-plan.md,
// dependency inversion). Each concern names its own small interface, so a
// hook asks only for the calls it makes (interface segregation). Each
// phase 3 extraction adds its feature's interface and widens ApiClient.

// The open session or scenario that a route names (state/use-route-session.ts).
export interface SessionApi {
  getSession(id: string): Promise<Session>;
  // A Learn scenario replayed on a vendor's model; without one, the server's default.
  getScenario(id: string, modelId?: string): Promise<Session>;
}

// The monthly allowance and its settings (features/settings).
export interface AllowanceApi {
  getMonthlyAllowance(signal?: AbortSignal): Promise<MonthlyAllowanceAnswer>;
  setMonthlyAllowance(settings: AllowanceSettingsWrite, signal?: AbortSignal): Promise<MonthlyAllowanceAnswer>;
}

// The tool-call audit of one session (features/session-tool-audit).
export interface AuditApi {
  getSessionAudit(sessionId: string, signal?: AbortSignal): Promise<SessionAudit>;
}

// The cross-session audit rollup (features/all-sessions-rollup).
export interface AuditRollupApi {
  getAuditRollup(query: RollupQuery, signal?: AbortSignal): Promise<AuditRollup>;
}

// A session replayed on another model, and on several (features/replay).
export interface ReplayApi {
  getSessionReplay(sessionId: string, query: SessionReplayQuery, signal?: AbortSignal): Promise<SessionReplay>;
  compareSessionReplay(sessionId: string, query: SessionReplayComparisonQuery, signal?: AbortSignal): Promise<SessionReplayComparison>;
}

// The insights dataset across providers: the dashboard's rows
// (features/dashboard) and the session titles of a savings detail
// (features/savings). One declaration, so neither feature names the other's.
export interface InsightsApi {
  getInsights(query: InsightsQuery, signal?: AbortSignal): Promise<InsightsDataset>;
}

// The savings report, and the insights dataset whose session titles its
// details show (features/savings).
export interface SavingsApi extends InsightsApi {
  getSavingsReport(query: SavingsQuery, signal?: AbortSignal): Promise<SavingsReport>;
}

// The Copilot logging settings' status, the retention threshold, and the host's
// "settings changed" event (features/settings). The event is a no-op on a
// transport that pushes none, as the standalone app's HTTP one does.
export interface ConfigStatusApi {
  getConfigStatus(): Promise<ConfigStatus>;
  setRetentionThreshold(value: number): Promise<ConfigStatus>;
  onConfigChanged(handler: () => void): () => void;
}

// A Learn scenario replayed on several vendors' models (features/learn-simulation);
// without model ids, each vendor's default.
export interface ScenarioComparisonApi {
  compareScenario(id: string, modelIds?: string[]): Promise<VendorComparison>;
}

// The turn and system prompt inspectors' two lookups (features/inspectors).
export interface InspectorApi {
  getTurnDetail(sessionId: string, turnIndex: number, signal?: AbortSignal): Promise<TurnInspectorDetail>;
  getSystemPromptText(id: string): Promise<string>;
}

// The dashboard's cost tabs: Cost over time, Compare and Project (features/dashboard).
export interface CostAnalysisApi {
  getCostTimeSeries(query: CostSeriesQuery, signal?: AbortSignal): Promise<CostSeries>;
  getCostComparison(query: CostCompareQuery, signal?: AbortSignal): Promise<CostComparison>;
  getProjectCost(query: ProjectCostQuery, signal?: AbortSignal): Promise<ProjectCost>;
  getCostVariance(query: CostVarianceQuery, signal?: AbortSignal): Promise<CostVariance>;
}

// The dashboard's Billing tab: a statement, issuing it, and the estimate beside it.
export interface BillingApi {
  getStatement(query: StatementQuery, signal?: AbortSignal): Promise<StatementAnswer>;
  issueStatement(projectId: string, period: string): Promise<StatementAnswer>;
  getCostEstimate(query: EstimateQuery, signal?: AbortSignal): Promise<CostEstimate>;
}

// The Projects editor the Billing tab opens: the projects file and the repositories to assign.
export interface ProjectsApi {
  getProjects(signal?: AbortSignal): Promise<ProjectsState>;
  saveProjects(file: ProjectsFile): Promise<ProjectsState>;
  getRepositoryList(signal?: AbortSignal): Promise<RepositoryList>;
}

export type ApiClient = SessionApi &
  AllowanceApi &
  AuditApi &
  AuditRollupApi &
  BillingApi &
  ConfigStatusApi &
  CostAnalysisApi &
  InspectorApi &
  InsightsApi &
  ProjectsApi &
  ReplayApi &
  SavingsApi &
  ScenarioComparisonApi;

// The client over one transport: the in-memory one in feature tests.
export function createApiClient(transport: ApiTransport): ApiClient {
  return clientOver(() => transport);
}

// The client over whichever transport main.tsx (or a test) installed with
// setApiTransport, read at the time of each call. It is the default the
// shell provides (api-context.tsx), so the app and the tests that fake
// fetch run on the same transport as the api-client functions.
export const currentApiClient: ApiClient = clientOver(getApiTransport);

function clientOver(transport: () => ApiTransport): ApiClient {
  return {
    getSession: (id) => fetchSession(id, transport()),
    getScenario: (id, modelId) => fetchScenario(id, modelId, transport()),
    getSessionAudit: (sessionId, signal) => fetchSessionAudit(sessionId, signal, transport()),
    getMonthlyAllowance: (signal) => getMonthlyAllowance(signal, transport()),
    setMonthlyAllowance: (settings, signal) => setMonthlyAllowance(settings, signal, transport()),
    getConfigStatus: () => fetchConfigStatus(transport()),
    setRetentionThreshold: (value) => updateRetentionThreshold(value, transport()),
    onConfigChanged: (handler) => transport().onEvent?.("configChanged", handler) ?? (() => undefined),
    compareScenario: (id, modelIds) => compareScenario(id, modelIds, transport()),
    getAuditRollup: (query, signal) => fetchAuditRollup(query, signal, transport()),
    getSessionReplay: (sessionId, query, signal) => fetchSessionReplay(sessionId, query, signal, transport()),
    compareSessionReplay: (sessionId, query, signal) => compareSessionReplay(sessionId, query, signal, transport()),
    getSavingsReport: (query, signal) => fetchSavingsReport(query, signal, transport()),
    getInsights: (query, signal) => fetchInsights(query, signal, transport()),
    getTurnDetail: (sessionId, turnIndex, signal) => fetchTurnInspectorDetail(sessionId, turnIndex, signal, transport()),
    getSystemPromptText: (id) => fetchSystemPromptText(id, transport()),
    getCostTimeSeries: (query, signal) => fetchCostTimeSeries(query, signal, transport()),
    getCostComparison: (query, signal) => fetchCostComparison(query, signal, transport()),
    getProjectCost: (query, signal) => fetchProjectCost(query, signal, transport()),
    getCostVariance: (query, signal) => fetchCostVariance(query, signal, transport()),
    getStatement: (query, signal) => fetchStatement(query, signal, transport()),
    issueStatement: (projectId, period) => issueStatement(projectId, period, transport()),
    getCostEstimate: (query, signal) => fetchCostEstimate(query, signal, transport()),
    getProjects: (signal) => fetchProjects(signal, transport()),
    saveProjects: (file) => saveProjects(file, transport()),
    getRepositoryList: (signal) => fetchRepositoryList(signal, transport()),
  };
}
