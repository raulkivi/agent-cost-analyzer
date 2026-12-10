// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type {
  AuditRollup,
  AuditedToolCall,
  ConfigStatus,
  CostComparison,
  CostVariance,
  CostEstimate,
  StatementAnswer,
  ProjectCost,
  PriceChangeList,
  CostSeries,
  InsightsDataset,
  LogProviderStatus,
  PriceBookListing,
  ProductProfile,
  ProjectsState,
  RepositoryList,
  Session,
  SessionAudit,
  SavingsReport,
  SessionReplay,
  SessionReplayComparison,
  TurnInspectorDetail,
  VendorComparison,
  VendorProfileSummary,
} from "@agent-cost-analyzer/domain";
import type { MonthlyAllowanceAnswer } from "@agent-cost-analyzer/domain";
import type { MonthlyAllowanceQueries } from "../monthly-allowance/monthly-allowance-service.js";
import type { AppSettingsStore } from "../../data-sources/log-providers/app-settings.js";
import type { LearnScenarioCatalog } from "../learn-simulation/learn-scenario-catalog.js";
import type { LogProvider } from "../../data-sources/log-providers/log-provider.js";
import { requireFeature } from "./api-failures.js";
import type { ApiQuery } from "./api-query.js";
import { AllowanceRouter, MONTHLY_ALLOWANCE_UNAVAILABLE_MESSAGE } from "./allowance/allowance-router.js";
import { AuditRouter, type ApiAuditQueries } from "./audit/audit-router.js";
import { InsightsRouter, type ApiInsights } from "./insights/insights-router.js";
import { LearnRouter, type ApiLearnSimulation } from "./learn/learn-router.js";
import { PROJECTS_UNAVAILABLE_MESSAGE, ProjectsRouter, type ApiProjects } from "./projects/projects-router.js";
import { LogProvidersRouter } from "./log-providers/log-providers-router.js";
import { PRICE_BOOK_UNAVAILABLE_MESSAGE, PriceBookRouter } from "./price-book/price-book-router.js";
import { ProductRouter, type HealthStatus } from "./product/product-router.js";
import { ESTIMATES_UNAVAILABLE_MESSAGE, EstimatesRouter } from "./estimates/estimates-router.js";
import { STATEMENTS_UNAVAILABLE_MESSAGE, StatementsRouter } from "./statements/statements-router.js";
import { ReplayRouter, SESSION_REPLAY_UNAVAILABLE_MESSAGE } from "./replay/replay-router.js";
import { SAVINGS_REPORT_UNAVAILABLE_MESSAGE, SavingsRouter } from "./savings/savings-router.js";
import { COST_ANALYSIS_UNAVAILABLE_MESSAGE, CostAnalysisRouter, type ApiCostAnalysis } from "./cost-analysis/cost-analysis-router.js";
import { SettingsRouter, type ConfigStatusCheck } from "./settings/settings-router.js";
import { SessionsRouter } from "./sessions/sessions-router.js";
import type { StatementQueries } from "../billing/statement-service.js";
import type { EstimateQueries } from "../billing/estimate-service.js";
import type { PriceBookReader } from "../pricing/price-book.js";
import type { SessionCostSources } from "../analysis/analysis-query-service.js";
import type { SavingsQueries } from "../savings/savings-service.js";
import type { SessionReplayQueries } from "../session-replay/session-replay-service.js";

// The narrow slices of the registry and query services ApiService needs
// (DIP) — each product's composition root passes its own registry, so
// ApiService never knows which product, or which providers, it runs with.
export interface ApiProviderRegistry {
  getActiveProvider(): LogProvider;
  setActive(providerId: string): void;
  getStatus(): Promise<LogProviderStatus>;
}

export interface ApiServiceDeps {
  registry: ApiProviderRegistry;
  projects?: ApiProjects;
  priceBook?: PriceBookReader;
  costAnalysis?: ApiCostAnalysis;
  // Phase 15 step 15.11: billing statements (the standalone app; the
  // extension gets them with step 15.14).
  statements?: StatementQueries;
  monthlyAllowance?: MonthlyAllowanceQueries;
  // Phase 15 step 15.12: estimates (the standalone app; the extension with 15.14).
  estimates?: EstimateQueries;
  // Phase 14 step 14.5: a session replayed on another model (both products, D5).
  sessionReplay?: SessionReplayQueries;
  // Phase 16 step SR12: the savings report (both products, D10).
  savingsReport?: SavingsQueries;
  // Step CS13: prices a Claude Code session's usage (no AI Credits) for the UI.
  sessionPricing?: SessionCostSources;
  auditQueries: ApiAuditQueries;
  insights: ApiInsights;
  settings: Pick<AppSettingsStore, "readMinRetainedSessionLogsThreshold" | "writeMinRetainedSessionLogsThreshold">;
  checkConfig: ConfigStatusCheck;
  learnScenarios: LearnScenarioCatalog;
  learnSimulation: ApiLearnSimulation;
  appVersion: string;
  productProfile: ProductProfile;
}

// Kept here too, so the transports and tests that import it from this file
// keep working.
export type { ApiQuery } from "./api-query.js";
export { MONTHLY_ALLOWANCE_UNAVAILABLE_MESSAGE } from "./allowance/allowance-router.js";
export { PRICE_BOOK_UNAVAILABLE_MESSAGE } from "./price-book/price-book-router.js";
export { PROJECTS_UNAVAILABLE_MESSAGE } from "./projects/projects-router.js";
export { ESTIMATES_UNAVAILABLE_MESSAGE } from "./estimates/estimates-router.js";
export { STATEMENTS_UNAVAILABLE_MESSAGE } from "./statements/statements-router.js";
export { SESSION_REPLAY_UNAVAILABLE_MESSAGE } from "./replay/replay-router.js";
export { SAVINGS_REPORT_UNAVAILABLE_MESSAGE } from "./savings/savings-router.js";
export { COST_ANALYSIS_UNAVAILABLE_MESSAGE } from "./cost-analysis/cost-analysis-router.js";
export type { ApiCostAnalysis } from "./cost-analysis/cost-analysis-router.js";
export type { ConfigStatusCheck } from "./settings/settings-router.js";
export type { ApiProjects } from "./projects/projects-router.js";
export type { ApiAuditQueries } from "./audit/audit-router.js";
export type { ApiInsights } from "./insights/insights-router.js";
export type { ApiLearnSimulation } from "./learn/learn-router.js";

export type { HealthStatus } from "./product/product-router.js";

// Transport-neutral implementation of the REST surface (vscode-extension.md
// D2, G1): the Express routes in app.ts and the extension's message
// dispatcher are thin adapters over this, so request validation, not-found
// handling and error wording live in exactly one place. Methods throw the
// typed errors in api-errors.ts; any other error is internal.
//
// Ledger v2 phase 6 split it into one router per feature, each in its own
// folder under services/api/. ApiService builds each
// router from the slice of ApiServiceDeps it needs, and its method only
// delegates; api-structure.test.ts guards that.
export class ApiService {
  private readonly sessions: SessionsRouter;
  private readonly learn: LearnRouter;
  private readonly logProviders: LogProvidersRouter;
  private readonly product: ProductRouter;
  private readonly audit: AuditRouter;
  private readonly insights: InsightsRouter;
  private readonly allowance?: AllowanceRouter;
  private readonly priceBook?: PriceBookRouter;
  private readonly projects?: ProjectsRouter;
  private readonly settings: SettingsRouter;
  private readonly estimates?: EstimatesRouter;
  private readonly costAnalysis?: CostAnalysisRouter;
  private readonly savings?: SavingsRouter;
  private readonly replay?: ReplayRouter;
  private readonly statements?: StatementsRouter;

  constructor(deps: ApiServiceDeps) {
    this.sessions = new SessionsRouter({ registry: deps.registry, sessionPricing: deps.sessionPricing });
    this.learn = new LearnRouter({ learnScenarios: deps.learnScenarios, learnSimulation: deps.learnSimulation });
    this.logProviders = new LogProvidersRouter(deps.registry);
    this.product = new ProductRouter({ appVersion: deps.appVersion, productProfile: deps.productProfile });
    this.audit = new AuditRouter(deps.auditQueries);
    this.insights = new InsightsRouter(deps.insights);
    this.allowance = deps.monthlyAllowance ? new AllowanceRouter(deps.monthlyAllowance) : undefined;
    this.priceBook = deps.priceBook ? new PriceBookRouter(deps.priceBook) : undefined;
    this.projects = deps.projects ? new ProjectsRouter(deps.projects) : undefined;
    this.estimates = deps.estimates ? new EstimatesRouter(deps.estimates) : undefined;
    this.statements = deps.statements ? new StatementsRouter(deps.statements) : undefined;
    this.replay = deps.sessionReplay ? new ReplayRouter(deps.sessionReplay) : undefined;
    this.savings = deps.savingsReport ? new SavingsRouter(deps.savingsReport) : undefined;
    this.costAnalysis = deps.costAnalysis ? new CostAnalysisRouter(deps.costAnalysis) : undefined;
    this.settings = new SettingsRouter({ settings: deps.settings, checkConfig: deps.checkConfig, projects: deps.projects?.catalog });
  }

  async getHealth(): Promise<HealthStatus> {
    return this.product.getHealth();
  }

  async getProductProfile(): Promise<ProductProfile> {
    return this.product.getProductProfile();
  }

  // Settings (settings/settings-router.ts).
  async getConfigStatus(): Promise<ConfigStatus> {
    return this.settings.getConfigStatus();
  }

  // Projects (projects/projects-router.ts).
  async getProjects(): Promise<ProjectsState> {
    return requireFeature(this.projects, PROJECTS_UNAVAILABLE_MESSAGE).getProjects();
  }

  async saveProjects(candidate: unknown): Promise<ProjectsState> {
    return requireFeature(this.projects, PROJECTS_UNAVAILABLE_MESSAGE).saveProjects(candidate);
  }

  async getRepositoryList(): Promise<RepositoryList> {
    return requireFeature(this.projects, PROJECTS_UNAVAILABLE_MESSAGE).getRepositoryList();
  }

  // Price book (price-book/price-book-router.ts).
  async getPriceBook(query: ApiQuery): Promise<PriceBookListing> {
    return requireFeature(this.priceBook, PRICE_BOOK_UNAVAILABLE_MESSAGE).getPriceBook(query);
  }

  async setRetentionThreshold(value: unknown): Promise<ConfigStatus> {
    return this.settings.setRetentionThreshold(value);
  }

  // Learn (learn/learn-router.ts).
  async listLearnScenarios(): Promise<Session[]> {
    return this.learn.listLearnScenarios();
  }

  async getLearnScenario(id: string): Promise<Session> {
    return this.learn.getLearnScenario(id);
  }

  async getScenario(id: string, modelId?: unknown): Promise<Session> {
    return this.learn.getScenario(id, modelId);
  }

  async compareScenario(id: string, modelIds?: unknown): Promise<VendorComparison> {
    return this.learn.compareScenario(id, modelIds);
  }

  async listVendorProfiles(): Promise<VendorProfileSummary[]> {
    return this.learn.listVendorProfiles();
  }

  getLogProviderStatus(): Promise<LogProviderStatus> {
    return this.logProviders.getLogProviderStatus();
  }

  setActiveLogProvider(id: unknown): Promise<LogProviderStatus> {
    return this.logProviders.setActiveLogProvider(id);
  }

  // Sessions (sessions/sessions-router.ts).
  listSessions(): Promise<Session[]> {
    return this.sessions.listSessions();
  }

  getSession(sessionId: string): Promise<Session> {
    return this.sessions.getSession(sessionId);
  }

  getTurnDetail(sessionId: string, turnIndex: unknown): Promise<TurnInspectorDetail> {
    return this.sessions.getTurnDetail(sessionId, turnIndex);
  }

  getSystemPromptText(sessionId: string): Promise<string> {
    return this.sessions.getSystemPromptText(sessionId);
  }

  // Tool-call audit (audit/audit-router.ts).
  async getSessionAudit(sessionId: string, query: ApiQuery = {}): Promise<SessionAudit> {
    return this.audit.getSessionAudit(sessionId, query);
  }

  async listToolCalls(
    sessionId: string,
    query: ApiQuery = {},
  ): Promise<{ total: number; calls: AuditedToolCall[] }> {
    return this.audit.listToolCalls(sessionId, query);
  }

  async getAuditRollup(query: ApiQuery = {}): Promise<AuditRollup> {
    return this.audit.getAuditRollup(query);
  }

  // Insights dashboard (insights/insights-router.ts).
  async getInsights(query: ApiQuery = {}): Promise<InsightsDataset> {
    return this.insights.getInsights(query);
  }

  // Cost analysis (cost-analysis/cost-analysis-router.ts).
  async getCostTimeSeries(query: ApiQuery = {}): Promise<CostSeries> {
    return requireFeature(this.costAnalysis, COST_ANALYSIS_UNAVAILABLE_MESSAGE).getCostTimeSeries(query);
  }

  async getCostComparison(query: ApiQuery = {}): Promise<CostComparison> {
    return requireFeature(this.costAnalysis, COST_ANALYSIS_UNAVAILABLE_MESSAGE).getCostComparison(query);
  }

  // Monthly allowance (allowance/allowance-router.ts).
  async getMonthlyAllowance(): Promise<MonthlyAllowanceAnswer> {
    return requireFeature(this.allowance, MONTHLY_ALLOWANCE_UNAVAILABLE_MESSAGE).getMonthlyAllowance();
  }

  async setMonthlyAllowance(body: unknown): Promise<MonthlyAllowanceAnswer> {
    return requireFeature(this.allowance, MONTHLY_ALLOWANCE_UNAVAILABLE_MESSAGE).setMonthlyAllowance(body);
  }

  // Statements (statements/statements-router.ts).
  async getStatement(query: ApiQuery = {}): Promise<StatementAnswer> {
    return requireFeature(this.statements, STATEMENTS_UNAVAILABLE_MESSAGE).getStatement(query);
  }

  async issueStatement(projectId: unknown, period: unknown): Promise<StatementAnswer> {
    return requireFeature(this.statements, STATEMENTS_UNAVAILABLE_MESSAGE).issueStatement(projectId, period);
  }

  // Estimates (estimates/estimates-router.ts).
  async getCostEstimate(query: ApiQuery = {}): Promise<CostEstimate> {
    return requireFeature(this.estimates, ESTIMATES_UNAVAILABLE_MESSAGE).getCostEstimate(query);
  }

  // Session replay (replay/replay-router.ts).
  async getSessionReplay(sessionId: string, query: ApiQuery = {}): Promise<SessionReplay> {
    return requireFeature(this.replay, SESSION_REPLAY_UNAVAILABLE_MESSAGE).getSessionReplay(sessionId, query);
  }

  async compareSessionReplay(sessionId: string, query: ApiQuery = {}): Promise<SessionReplayComparison> {
    return requireFeature(this.replay, SESSION_REPLAY_UNAVAILABLE_MESSAGE).compareSessionReplay(sessionId, query);
  }

  // Savings report (savings/savings-router.ts).
  async getSavingsReport(query: ApiQuery = {}, signal?: AbortSignal): Promise<SavingsReport> {
    return requireFeature(this.savings, SAVINGS_REPORT_UNAVAILABLE_MESSAGE).getSavingsReport(query, signal);
  }

  async getProjectCost(query: ApiQuery = {}): Promise<ProjectCost> {
    return requireFeature(this.costAnalysis, COST_ANALYSIS_UNAVAILABLE_MESSAGE).getProjectCost(query);
  }

  async getCostVariance(query: ApiQuery = {}): Promise<CostVariance> {
    return requireFeature(this.costAnalysis, COST_ANALYSIS_UNAVAILABLE_MESSAGE).getCostVariance(query);
  }

  async getPriceChanges(query: ApiQuery = {}): Promise<PriceChangeList> {
    return requireFeature(this.costAnalysis, COST_ANALYSIS_UNAVAILABLE_MESSAGE).getPriceChanges(query);
  }
}
