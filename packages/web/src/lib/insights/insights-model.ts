// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { channelLabel, costLinesOf, isLocalRepositoryKey, modelDisplayName, preferredCostFigure, repositoryFolderLabel } from "@agent-cost-analyzer/domain";
import type {
  FailureCategory,
  FindingKind,
  FindingSeverity,
  InsightFinding,
  InsightSessionRow,
  InsightsDataset,
  InsightToolCallRow,
  InsightTurnRow,
  ToolCallStatus,
  TriggeredEvent,
} from "@agent-cost-analyzer/domain";
import type { AssociativeModel, FieldDef } from "../associative/data-model.js";
import { CATEGORY_LABELS, STATUS_META } from "../audit-format.js";
import { TRIGGER_LABELS } from "../trigger-labels.js";

// The insights dashboard's associative model (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/insights-dashboard.md
// §3/§5): sessions ← turns ← toolCalls, sessions ← findings.

export const TABLE = { sessions: "sessions", turns: "turns", toolCalls: "toolCalls", findings: "findings" } as const;

export const FIELD = {
  project: "project",
  repository: "repository",
  vendor: "vendor",
  channel: "channel",
  costBasis: "costBasis",
  provider: "provider",
  date: "date",
  hour: "hour",
  session: "session",
  model: "model",
  trigger: "trigger",
  usage: "usage",
  tool: "tool",
  toolKind: "toolKind",
  program: "program",
  outcome: "outcome",
  failureCategory: "failureCategory",
  findingKind: "findingKind",
  severity: "severity",
  findingCategory: "findingCategory",
} as const;

export type FieldId = (typeof FIELD)[keyof typeof FIELD];

// Phase 15 step 15.4: the attribution list boxes come first, in the
// approved mock-up's order (docs/plans/mockups/cost-by-project/Main.dc.html).
export const LIST_BOX_GROUPS: { title: string; fields: FieldId[] }[] = [
  { title: "Project & source", fields: [FIELD.project, FIELD.repository, FIELD.vendor, FIELD.channel, FIELD.costBasis] },
  { title: "When & where", fields: [FIELD.provider, FIELD.date, FIELD.hour, FIELD.session] },
  { title: "Cost", fields: [FIELD.model, FIELD.trigger, FIELD.usage] },
  { title: "Tool calls", fields: [FIELD.tool, FIELD.toolKind, FIELD.program, FIELD.outcome, FIELD.failureCategory] },
  { title: "Signals", fields: [FIELD.findingKind, FIELD.severity, FIELD.findingCategory] },
];

export const SEVERITY_ORDER: FindingSeverity[] = ["critical", "high", "medium", "low", "info"];

export const SEVERITY_LABELS: Record<FindingSeverity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  info: "Info",
};

export const FINDING_KIND_LABELS: Record<FindingKind, string> = {
  security: "Security signal",
  anomaly: "Anomaly",
  "behavior-change": "Behavior change",
  "price-change": "Price change",
};

const FINDING_CATEGORY_LABELS: Record<string, string> = {
  "remote-code-execution": "Remote code execution",
  obfuscation: "Obfuscated execution",
  "destructive-command": "Destructive command",
  "history-rewrite": "History rewrite",
  "privilege-escalation": "Privilege escalation",
  "credential-access": "Credential access",
  persistence: "Persistence",
  "sensitive-file-write": "System file write",
  "data-exfiltration": "Data upload",
  "network-egress": "Network access",
  "package-install": "Package install",
  "permission-denied": "Denied action",
  "cost-outlier": "Cost outlier",
  "observed-price-change": "Observed price change",
  "output-outlier": "Output outlier",
  "tool-volume-outlier": "Tool-call volume outlier",
  "failure-rate-outlier": "Failure-rate outlier",
  "new-program": "New program",
  "new-tool": "New tool",
  "new-model": "New model",
};

export function findingCategoryLabel(category: string): string {
  return FINDING_CATEGORY_LABELS[category] ?? category.replace(/-/g, " ");
}

const USAGE_KNOWN = "known";
const USAGE_UNKNOWN = "unknown";
// The model an unread subagent run's cost line carries (its cost holds the reason).
const UNKNOWN_MODEL = "unknown";

// Step 15.4: a row with no repository, project, vendor or channel is still
// listed and selectable, under one of these values, so its cost is never
// dropped (constraint 6). None can collide with a real id: repository keys
// and channel ids hold no parentheses, project ids are [a-z0-9-].
export const UNATTRIBUTED = "(unattributed)";
export const NO_PROJECT = "(no-project)";
export const UNKNOWN_VENDOR = "(unknown-vendor)";
export const UNKNOWN_CHANNEL = "(unknown-channel)";
// Step 15.6: a turn with no billed, reported or priced figure.
export const NO_COST = "(no-cost)";

// Step 15.6 (plan §5): the basis of each turn's preferred figure, in trust
// order, as the approved mock-up's Cost basis list box shows it.
const COST_BASIS_ORDER = ["billed", "reported", "priced", NO_COST];
const COST_BASIS_LABELS: Record<string, string> = { billed: "Billed", reported: "Reported", priced: "Priced", [NO_COST]: "Cost unknown" };

function costBasisOf(row: InsightTurnRow): string {
  if (!row.cost) return NO_COST;
  const preferred = preferredCostFigure(row.cost);
  return preferred.known ? preferred.basis : NO_COST;
}

const PLACEHOLDER_LABELS: Record<string, string> = {
  [UNATTRIBUTED]: "Unattributed",
  [NO_PROJECT]: "No project",
  [UNKNOWN_VENDOR]: "Unknown vendor",
  [UNKNOWN_CHANNEL]: "Unknown channel",
};

// Placeholders last, the rest by label.
function placeholdersLast(label: (value: string) => string) {
  return (a: string, b: string) => {
    const rank = (value: string) => (value in PLACEHOLDER_LABELS ? 1 : 0);
    return rank(a) - rank(b) || label(a).localeCompare(label(b));
  };
}

function withPlaceholders(label: (value: string) => string): (value: string) => string {
  return (value) => PLACEHOLDER_LABELS[value] ?? label(value);
}

function modelsOf(row: InsightTurnRow): string[] {
  return costLinesOf(row)
    .map((line) => line.model)
    .filter((model) => model !== UNKNOWN_MODEL);
}

function field<Row>(
  id: FieldId,
  label: string,
  table: string,
  value: (row: Row) => string | undefined,
  extra: Pick<FieldDef, "display" | "compare"> = {},
): FieldDef {
  return { id, label, table, value: (row) => value(row as Row), ...extra };
}

export function createInsightsModel(dataset: InsightsDataset): AssociativeModel {
  const providerLabels = new Map(dataset.providers.map((provider) => [provider.id, provider.label]));
  const sessionTitles = new Map(dataset.sessions.map((session) => [session.key, session.title]));
  const projectNames = new Map((dataset.projects ?? []).map((project) => [project.id, project.name]));
  const vendorLabels = new Map((dataset.vendors ?? []).map((vendor) => [vendor.id, vendor.label]));
  const projectLabel = withPlaceholders((value) => projectNames.get(value) ?? value);
  // Step 15.9: a local: or path: key by its folder, as the cost tabs name it.
  const repositoryLabel = withPlaceholders((value) => (isLocalRepositoryKey(value) ? `${repositoryFolderLabel(value)} (local)` : value));
  const vendorLabel = withPlaceholders((value) => vendorLabels.get(value) ?? value);
  const channelDisplay = withPlaceholders(channelLabel);
  return {
    tables: [
      { id: TABLE.sessions, rows: dataset.sessions, key: (row) => (row as InsightSessionRow).key },
      {
        id: TABLE.turns,
        rows: dataset.turns,
        key: (row) => (row as InsightTurnRow).key,
        parent: { table: TABLE.sessions, key: (row) => (row as InsightTurnRow).sessionKey },
      },
      {
        id: TABLE.toolCalls,
        rows: dataset.toolCalls,
        key: (row) => (row as InsightToolCallRow).key,
        parent: { table: TABLE.turns, key: (row) => (row as InsightToolCallRow).turnKey },
      },
      {
        id: TABLE.findings,
        rows: dataset.findings,
        key: (row) => (row as InsightFinding).key,
        parent: { table: TABLE.sessions, key: (row) => (row as InsightFinding).sessionKey },
      },
    ],
    fields: [
      // Attribution is per turn (a session can move between repositories).
      field<InsightTurnRow>(FIELD.project, "Project", TABLE.turns, (row) => row.projectId ?? NO_PROJECT, {
        display: projectLabel,
        compare: placeholdersLast(projectLabel),
      }),
      field<InsightTurnRow>(FIELD.repository, "Repository", TABLE.turns, (row) => row.repositoryKey ?? UNATTRIBUTED, {
        display: repositoryLabel,
        compare: placeholdersLast(repositoryLabel),
      }),
      field<InsightTurnRow>(FIELD.vendor, "Vendor", TABLE.turns, (row) => row.vendorId ?? UNKNOWN_VENDOR, {
        display: vendorLabel,
        compare: placeholdersLast(vendorLabel),
      }),
      field<InsightTurnRow>(FIELD.channel, "Channel", TABLE.turns, (row) => row.channel ?? UNKNOWN_CHANNEL, {
        display: channelDisplay,
        compare: placeholdersLast(channelDisplay),
      }),
      field<InsightTurnRow>(FIELD.costBasis, "Cost basis", TABLE.turns, costBasisOf, {
        display: (value) => COST_BASIS_LABELS[value] ?? value,
        compare: (a, b) => COST_BASIS_ORDER.indexOf(a) - COST_BASIS_ORDER.indexOf(b),
      }),
      field<InsightSessionRow>(FIELD.provider, "Provider", TABLE.sessions, (row) => row.providerId, {
        display: (value) => providerLabels.get(value) ?? value,
      }),
      field<InsightSessionRow>(FIELD.date, "Date", TABLE.sessions, (row) => row.date, {
        compare: (a, b) => b.localeCompare(a),
      }),
      field<InsightSessionRow>(FIELD.hour, "Hour (UTC)", TABLE.sessions, (row) =>
        row.hour === undefined ? undefined : String(row.hour).padStart(2, "0"),
        { display: (value) => `${value}:00 UTC` },
      ),
      field<InsightSessionRow>(FIELD.session, "Session", TABLE.sessions, (row) => row.key, {
        display: (value) => sessionTitles.get(value) ?? value,
      }),
      {
        ...field<InsightTurnRow>(FIELD.model, "Model", TABLE.turns, (row) => row.model, { display: modelDisplayName }),
        // Step 10.19: a run's own model counts too; an unread run's line
        // carries "unknown", which is a reason, not a model.
        values: (row) => modelsOf(row as InsightTurnRow),
      },
      field<InsightTurnRow>(FIELD.trigger, "Trigger event", TABLE.turns, (row) => row.triggeredEvent, {
        display: (value) => TRIGGER_LABELS[value as TriggeredEvent] ?? value,
      }),
      field<InsightTurnRow>(FIELD.usage, "Usage data", TABLE.turns, (row) => (row.aiCredits === null ? USAGE_UNKNOWN : USAGE_KNOWN), {
        display: (value) => (value === USAGE_KNOWN ? "AI Credits known" : "AI Credits unknown"),
      }),
      field<InsightToolCallRow>(FIELD.tool, "Tool", TABLE.toolCalls, (row) => row.name),
      field<InsightToolCallRow>(FIELD.toolKind, "Tool kind", TABLE.toolCalls, (row) => row.kind),
      field<InsightToolCallRow>(FIELD.program, "Program", TABLE.toolCalls, (row) => row.program),
      field<InsightToolCallRow>(FIELD.outcome, "Outcome", TABLE.toolCalls, (row) => row.status, {
        display: (value) => STATUS_META[value as ToolCallStatus]?.label ?? value,
      }),
      field<InsightToolCallRow>(FIELD.failureCategory, "Failure category", TABLE.toolCalls, (row) => row.failureCategory, {
        display: (value) => CATEGORY_LABELS[value as FailureCategory] ?? value,
      }),
      field<InsightFinding>(FIELD.findingKind, "Signal type", TABLE.findings, (row) => row.kind, {
        display: (value) => FINDING_KIND_LABELS[value as FindingKind] ?? value,
      }),
      field<InsightFinding>(FIELD.severity, "Severity", TABLE.findings, (row) => row.severity, {
        display: (value) => SEVERITY_LABELS[value as FindingSeverity] ?? value,
        compare: (a, b) => SEVERITY_ORDER.indexOf(a as FindingSeverity) - SEVERITY_ORDER.indexOf(b as FindingSeverity),
      }),
      field<InsightFinding>(FIELD.findingCategory, "Signal category", TABLE.findings, (row) => row.category, {
        display: findingCategoryLabel,
      }),
    ],
  };
}
