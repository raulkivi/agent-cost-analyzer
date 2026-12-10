// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { CostEstimate, ProjectsFile, ProjectsState, RepositoryList, StatementAnswer } from "@agent-cost-analyzer/domain";
import { getApiTransport } from "./current-transport.js";
import type { ApiTransport } from "./transport.js";

// Phase 15 step 15.11: the Billing tab (GET /api/statements, the issue
// POST) and the Projects editor (GET/PUT /api/projects, GET /api/repositories).
// Over the installed transport unless a client passes its own (api-client.ts).

export interface StatementQuery {
  projectId: string;
  period: string; // "YYYY-MM" or "YYYY-MM-DD..YYYY-MM-DD"
  provider?: string;
}

export function fetchStatement(query: StatementQuery, signal?: AbortSignal, transport: ApiTransport = getApiTransport()): Promise<StatementAnswer> {
  return transport.call<StatementAnswer>("getStatement", query, signal);
}

export function issueStatement(projectId: string, period: string, transport: ApiTransport = getApiTransport()): Promise<StatementAnswer> {
  return transport.call<StatementAnswer>("issueStatement", { projectId, period });
}

export function fetchProjects(signal?: AbortSignal, transport: ApiTransport = getApiTransport()): Promise<ProjectsState> {
  return transport.call<ProjectsState>("getProjects", undefined, signal);
}

export function saveProjects(file: ProjectsFile, transport: ApiTransport = getApiTransport()): Promise<ProjectsState> {
  return transport.call<ProjectsState>("saveProjects", { file });
}

export function fetchRepositoryList(signal?: AbortSignal, transport: ApiTransport = getApiTransport()): Promise<RepositoryList> {
  return transport.call<RepositoryList>("getRepositoryList", undefined, signal);
}

// Step 15.12: GET /api/estimates, the Billing tab's estimate panel.
export interface EstimateQuery {
  projectId: string;
  activeDays: number;
  historyWeeks: 4 | 12;
}

export function fetchCostEstimate(query: EstimateQuery, signal?: AbortSignal, transport: ApiTransport = getApiTransport()): Promise<CostEstimate> {
  return transport.call<CostEstimate>("getCostEstimate", query, signal);
}
