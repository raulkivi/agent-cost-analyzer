// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { existsSync } from "node:fs";
import {
  unavailableTokenCount,
  type RequestTrace,
  type Session,
  type TokenCount,
  type TriggeredEvent,
  type Turn,
  type TurnInspectorDetail,
  type TurnUsage,
} from "@agent-cost-analyzer/domain";
import type {
  CacheBreakTrace,
  CacheBreakTraceReader,
  CostSessionReader,
  LogProvider,
  LogProviderAvailability,
  RequestTraceReader,
} from "../log-providers/log-provider.js";
import { costSessionOf } from "../log-providers/cost-session.js";
import { listClaudeCodeSessionFiles } from "../../platform/claude-code-paths/resolve-claude-code-projects-dir.js";
import { readClaudeCodeSessionFile, type ClaudeCodeRawEntry } from "./claude-code-jsonl-reader.js";
import { findForkPointIds, resolveActiveLeafUuid, walkBranch } from "./session-tree.js";
import { groupBranchEntriesByUserMessage, type ClaudeCodeTurnGroup } from "./turn-grouper.js";
import { buildClaudeCodeRequestTrace, buildClaudeCodeRequestTraceWithRounds } from "./request-trace-builder.js";
import { buildClaudeCodePromptChanges } from "./prompt-changes.js";
import { groupTurnEntriesByRound, groupTurnRequestRounds } from "./round-grouper.js";
import { findCompactedRequestIds } from "./compaction.js";
import { extractTurnUsage } from "./usage-extractor.js";
import { extractToolCalls } from "./tool-call-extractor.js";
import { buildClaudeCodeToolInventory } from "./tool-shape-inventory.js";
import { indexToolResults } from "./tool-result-index.js";
import { buildTurnInspectorDetail } from "./turn-inspector-builder.js";
import { computeClaudeCodeFileHash, indexClaudeCodeSessionIds } from "./session-id.js";
import { claudeCodeSessionDependencies } from "./session-dependencies.js";
import { NoSessionCache, type SessionBuild, type SessionCache, type SessionFileRef, type SessionTier } from "../log-providers/session-cache/session-cache.js";
import { resolveClaudeCodeTitle } from "./title-resolver.js";
import { resolveSessionWorkspace, resolveTurnStartedAt, resolveTurnWorkspace } from "./workspace-resolver.js";
import { ClaudeCodeRunTranscriptCache } from "./claude-code-run-cache.js";
import { claudeCodeSubagentSpend } from "./session-subagent-spend.js";
import { foldClaudeCodeSubagentUsage } from "./session-subagent-usage.js";
import { readClaudeCodeSubagentAudit, type ClaudeCodeSubagentAuditReader } from "./claude-code-subagent-audit.js";
import { folderRunEntriesLoader } from "./subagent-audit-transcript-loader.js";
import { describeTurnUsage } from "../../services/turn-usage-sentence.js";

const PROVIDER_ID = "claude-code";
/** Session cache salt (session-cache.md §2.3): bump it when a build's output changes shape. */
export const CLAUDE_CODE_SESSION_CACHE_SALT = "cc2";
const NO_AI_CREDITS_REASON =
  "AI Credits are GitHub Copilot's own billing unit — a Claude Code CLI session has no AI Credits conversion.";

export interface ClaudeCodeLogProviderOptions {
  projectsDirPath: string | null;
  /** Run summaries shared by the list and the detail; tests inject one to count reads. */
  runCache?: ClaudeCodeRunTranscriptCache;
  /** CS14: reads the subagent runs' tool calls for the detail read; tests inject one to count reads. */
  subagentAudit?: ClaudeCodeSubagentAuditReader;
  /** Task 6.2b: parsed sessions and the id index. Without one every call reads the files, as before. */
  sessionCache?: SessionCache;
}

function reasonOf(tokenCount: TokenCount): string {
  return tokenCount.known ? "" : tokenCount.reason;
}

function buildTurnExplanation(usage: TurnUsage): string {
  if (usage.uncachedInput.known && usage.output.known) {
    return describeTurnUsage(usage);
  }
  return reasonOf(usage.uncachedInput) || reasonOf(usage.output) || "Usage data is unavailable for this turn.";
}

function messageOf(entry: ClaudeCodeRawEntry): Record<string, unknown> | null {
  return typeof entry.message === "object" && entry.message !== null
    ? (entry.message as Record<string, unknown>)
    : null;
}

function extractUserMessageText(entry: ClaudeCodeRawEntry | undefined): string {
  const content = entry ? messageOf(entry)?.content : undefined;
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((block) => (typeof block === "object" && block !== null ? (block as { text?: unknown }).text : undefined))
      .filter((text): text is string => typeof text === "string")
      .join("\n");
  }
  return "";
}

// The turn's final answer — the last round's text blocks (excluding
// thinking/tool_use), joined. Duplicated here rather than reused from
// turn-inspector-builder.ts's own block-classification helpers, same
// "small provider-local text extraction, separate from the inspector's
// richer content-part building" precedent as
// pi-agent-log-provider.ts's own extractAssistantResponseText.
function extractAssistantResponseText(group: ClaudeCodeTurnGroup): string {
  const rounds = groupTurnEntriesByRound(group.entries);
  const lastRound = rounds.at(-1);
  if (!lastRound) {
    return "";
  }

  const texts: string[] = [];
  for (const entry of lastRound.entries) {
    const content = messageOf(entry)?.content;
    if (!Array.isArray(content)) {
      continue;
    }
    for (const block of content) {
      if (typeof block === "object" && block !== null) {
        const textBlock = block as { type?: unknown; text?: unknown };
        if (textBlock.type === "text" && typeof textBlock.text === "string") {
          texts.push(textBlock.text);
        }
      }
    }
  }
  return texts.join("\n");
}

// "fork" and "compaction" are detected (no confirmed on-disk marker yet for
// the other enum values — ship without rather than guess, per the plan).
// A compaction tags the turn holding the first request after the boundary
// (compaction.ts), the same request the request trace marks; fork wins
// when both apply, as in pi-agent-log-provider.ts.
// Checking specifically against the turn's own userMessageEntry.parentUuid
// (not every entry) is load-bearing: a parallel tool-call response also
// produces parentUuid multiplicities in real captures, but never with a
// genuine new user turn as one of the children — only a real
// message-edit/resend does that, so this check alone can't misfire on
// parallel-tool-call structure (see session-tree.ts's findForkPointIds).
function triggeredEventFor(group: ClaudeCodeTurnGroup, forkPointIds: Set<string>, compactedRequestIds: Set<string>): TriggeredEvent | undefined {
  const parentUuid = group.userMessageEntry.parentUuid;
  if (typeof parentUuid === "string" && forkPointIds.has(parentUuid)) {
    return "fork";
  }
  return groupTurnRequestRounds(group.entries).some((round) => compactedRequestIds.has(round.messageId)) ? "compaction" : undefined;
}

// Session cache §13: the cost read builds what cost answers need (usage with
// the subagent runs folded in, times, workspace, model); the detail read adds
// the text, the tool calls, the subagent runs' tool calls and the inventory.
type BuildFlavor = Exclude<SessionTier, "summary">;

// A list entry: the session without its turns or anything only the detail has.
const summaryOf = (session: Session): Session => costSessionOf({ ...session, turns: [] });

// Earliest timestamp among the branch's own entries (constraint: only the
// entries actually on the active branch, not sibling forks).
function resolveStartedAt(branch: ClaudeCodeRawEntry[]): string | undefined {
  const timestamps = branch.map((entry) => entry.timestamp).filter((t): t is string => typeof t === "string");
  return timestamps.length > 0 ? timestamps.reduce((earliest, t) => (t < earliest ? t : earliest)) : undefined;
}

// Reads Claude Code CLI's own JSONL session format directly
// (~/.claude/projects/<encoded-cwd>/<session-id>.jsonl) — no proxy/
// certificate setup or OS-level store dependency, mirroring
// PiAgentLogProvider's "read the agent's own logs" approach for a
// different agent. Unlike pi, one Session is produced per *file*, not per
// leaf branch: Claude Code's own `last-prompt.leafUuid` pointer already
// names the authoritative active branch (session-tree.ts's
// resolveActiveLeafUuid), so there's no need to guess/expose every fork as
// its own session.
export class ClaudeCodeLogProvider implements LogProvider, RequestTraceReader, CacheBreakTraceReader, CostSessionReader {
  readonly id = PROVIDER_ID;
  readonly label = "Claude Code CLI";

  private readonly runCache: ClaudeCodeRunTranscriptCache;
  private readonly subagentAudit: ClaudeCodeSubagentAuditReader;
  private readonly sessionCache: SessionCache;

  constructor(private readonly options: ClaudeCodeLogProviderOptions) {
    this.runCache = options.runCache ?? new ClaudeCodeRunTranscriptCache();
    this.subagentAudit = options.subagentAudit ?? readClaudeCodeSubagentAudit;
    this.sessionCache = options.sessionCache ?? new NoSessionCache();
  }

  private listSessionFilePaths(): string[] {
    return this.options.projectsDirPath ? listClaudeCodeSessionFiles(this.options.projectsDirPath) : [];
  }

  async checkAvailability(): Promise<LogProviderAvailability> {
    const dir = this.options.projectsDirPath;
    if (!dir) {
      return { available: false, unavailableReason: "No Claude Code projects directory is configured." };
    }
    if (!existsSync(dir)) {
      return { available: false, unavailableReason: `Configured Claude Code projects directory "${dir}" does not exist.` };
    }
    if (this.listSessionFilePaths().length === 0) {
      return { available: false, unavailableReason: `No Claude Code session files found under "${dir}".` };
    }
    return { available: true };
  }

  // The list, the cost read and the detail all come through here, so the
  // subagent runs counted in a session's totals are the same in all three.
  // The subagent audit is the detail read only (CS14): the list and the cost
  // read never open a transcript for its tool calls.
  private async buildSession(
    filePath: string,
    entries: ClaudeCodeRawEntry[],
    sessionFilePaths: () => readonly string[],
    flavor: BuildFlavor,
  ): Promise<Session> {
    const detail = flavor === "detail";
    const activeLeafUuid = resolveActiveLeafUuid(entries);
    const branch = activeLeafUuid ? walkBranch(entries, activeLeafUuid) : [];
    const forkPointIds = findForkPointIds(entries);
    const groups = groupBranchEntriesByUserMessage(branch);
    const compactedRequestIds = findCompactedRequestIds(groups);
    const resultIndex = detail ? indexToolResults(entries) : undefined;
    const workspace = resolveSessionWorkspace(branch);

    const { usages, notesByTurn, sessionUnknownReasons, attribution, runs } = await foldClaudeCodeSubagentUsage(
      {
        sessionFilePath: filePath,
        siblingSessionFilePaths: sessionFilePaths,
        sessionEntries: entries,
        branch,
        turnGroups: groups,
        turnUsages: groups.map(extractTurnUsage),
      },
      this.runCache,
    );

    const mainTurns: Turn[] = groups.map((group, index) => {
      const usage = usages[index]!;
      const triggeredEvent = triggeredEventFor(group, forkPointIds, compactedRequestIds);
      const startedAt = resolveTurnStartedAt(group);
      const turnWorkspace = resolveTurnWorkspace(group, workspace);
      return {
        index,
        ...(startedAt ? { startedAt } : {}),
        ...(turnWorkspace ? { workspace: turnWorkspace } : {}),
        userMessage: detail ? extractUserMessageText(group.userMessageEntry) : "",
        assistantResponse: detail ? extractAssistantResponseText(group) : "",
        toolCalls: resultIndex ? extractToolCalls(group, resultIndex) : [],
        usage,
        explanation: [buildTurnExplanation(usage), ...(notesByTurn.get(index) ?? [])].join(" "),
        ...(triggeredEvent ? { triggeredEvent } : {}),
      };
    });

    const subagentSpend = claudeCodeSubagentSpend(usages, sessionUnknownReasons);
    const turns = detail ? await this.withSubagentToolCalls(mainTurns, { filePath, attribution, runs }) : mainTurns;
    const knownUsageTurns = turns.filter((turn) => turn.usage.output.known);
    // The model of the last turn that made a request: a turn with none (a
    // local command, or only a "<synthetic>" line) has model "unknown".
    const modelTurns = knownUsageTurns.filter((turn) => (turn.usage.roundsCount ?? 0) > 0);
    const model = modelTurns.at(-1)?.usage.model ?? "unknown";
    const startedAt = resolveStartedAt(branch);
    const toolInventory = detail
      ? buildClaudeCodeToolInventory(
          entries,
          mainTurns.map((turn) => turn.toolCalls.map((call) => call.name)),
        )
      : undefined;

    const session: Session = {
      id: computeClaudeCodeFileHash(filePath),
      mode: "analyze",
      providerId: PROVIDER_ID,
      title: resolveClaudeCodeTitle(entries),
      model,
      turns,
      turnCount: turns.length,
      costAiCredits: unavailableTokenCount(NO_AI_CREDITS_REASON),
      usageDataAvailable: knownUsageTurns.length > 0,
      ...(subagentSpend ? { subagentSpend } : {}),
      ...(startedAt ? { startedAt } : {}),
      workspace,
      ...(toolInventory ? { toolInventory } : {}),
    };
    return detail ? session : costSessionOf(session);
  }

  // CS14: the runs' calls follow the main agent's in each turn that started them.
  private async withSubagentToolCalls(
    turns: Turn[],
    { filePath, attribution, runs }: Pick<Parameters<ClaudeCodeSubagentAuditReader>[0], "attribution" | "runs"> & { filePath: string },
  ): Promise<Turn[]> {
    const audit = await this.subagentAudit({
      attribution,
      runs,
      mainCallIds: new Set(turns.flatMap((turn) => turn.toolCalls.flatMap((call) => (call.id === undefined ? [] : [call.id])))),
      turnCount: turns.length,
      loadEntries: folderRunEntriesLoader(filePath),
    });
    return turns.map((turn, index) => {
      const calls = audit.callsByTurn[index] ?? [];
      const gaps = audit.gapsByTurn[index] ?? [];
      // Turn.subagentRunsRead holds at most 200 ids; a run left out reads as unknown, never 0.
      const read = (audit.readRunIdsByTurn[index] ?? []).slice(0, 200);
      const byTime = (audit.byTimeRunIdsByTurn[index] ?? []).slice(0, 200);
      return {
        ...turn,
        toolCalls: [...turn.toolCalls, ...calls],
        ...(byTime.length > 0 ? { subagentRunsByTime: byTime } : {}),
        ...(gaps.length > 0 ? { subagentRunGaps: gaps } : {}),
        ...(read.length > 0 ? { subagentRunsRead: read } : {}),
      };
    });
  }

  // The sibling list is asked for only by plan D7, which reads other
  // sessions' subagent folders: files the cache does not stamp for this one,
  // so such a build is returned but not kept (session-cache.md §2.3).
  private async buildFromFile(filePath: string, siblings: () => readonly string[], flavor: BuildFlavor): Promise<SessionBuild> {
    let keepable = true;
    const siblingSessionFilePaths = (): readonly string[] => {
      keepable = false;
      return siblings();
    };
    const { entries } = await readClaudeCodeSessionFile(filePath);
    const session = await this.buildSession(filePath, entries, siblingSessionFilePaths, flavor);
    return { sessions: [session], keepable };
  }

  private fileRef(filePath: string): SessionFileRef {
    return { path: filePath, dependencies: () => claudeCodeSessionDependencies(filePath) };
  }

  async listSessions(): Promise<Session[]> {
    // The run summaries this listing reads stay for the detail reads after it.
    this.runCache.startListing();
    const filePaths = this.listSessionFilePaths();
    const perFile = await Promise.all(
      filePaths.map((filePath) =>
        this.sessionCache.read("summary", this.fileRef(filePath), async () => {
          // Session cache §13: a summary is the cost session without its
          // turns; the cache keeps the cost sessions too, so the cost reads
          // after a listing build nothing.
          const build = await this.buildFromFile(filePath, () => filePaths, "cost");
          return { sessions: build.sessions.map(summaryOf), keepable: build.keepable, cost: build.sessions };
        }),
      ),
    );
    const idToPath = new Map<string, string>();
    const sessions: Session[] = [];
    perFile.forEach((built, index) => {
      // Null only when the file went away since the listing.
      for (const session of built ?? []) {
        if (!idToPath.has(session.id)) idToPath.set(session.id, filePaths[index]!);
        sessions.push(session);
      }
    });
    this.sessionCache.completeListing(filePaths, idToPath);
    return sessions.sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? ""));
  }

  // Task 6.2b: the id index first. A miss, or an indexed file whose id has
  // changed since, costs one scan of the listing (stat and hash, no parse),
  // which also refreshes the index; still unknown is null.
  async readSession(sessionId: string): Promise<Session | null> {
    return this.readById(sessionId, "detail");
  }

  // Session cache §13: the cost fields of readSession, without the audit.
  async readCostSession(sessionId: string): Promise<Session | null> {
    return this.readById(sessionId, "cost");
  }

  private async readById(sessionId: string, flavor: BuildFlavor): Promise<Session | null> {
    const indexed = this.sessionCache.pathOfId(sessionId);
    if (indexed !== undefined) {
      const found = await this.readFromFile(indexed, sessionId, flavor);
      if (found !== null) return found;
    }
    const filePath = this.scanForSessionFile(sessionId);
    return filePath === undefined ? null : this.readFromFile(filePath, sessionId, flavor);
  }

  private async readFromFile(filePath: string, sessionId: string, flavor: BuildFlavor): Promise<Session | null> {
    const sessions = await this.sessionCache.read(flavor, this.fileRef(filePath), () =>
      this.buildFromFile(filePath, () => this.listSessionFilePaths(), flavor),
    );
    // The id embeds the file's mtime: a session edited since its id was
    // handed out is a different session now.
    const found = sessions?.find((session) => session.id === sessionId) ?? null;
    // A cost read the cache served from a held detail session gets the cost shape too.
    return found !== null && flavor === "cost" ? costSessionOf(found) : found;
  }

  private scanForSessionFile(sessionId: string): string | undefined {
    const filePaths = this.listSessionFilePaths();
    const idToPath = indexClaudeCodeSessionIds(filePaths);
    this.sessionCache.completeListing(filePaths, idToPath);
    return idToPath.get(sessionId);
  }

  // The turn and trace readers keep reading the file (design §2.4); only the
  // lookup uses the index, checked by hashing the one indexed file.
  private resolveSessionFilePath(sessionId: string): string | undefined {
    const indexed = this.sessionCache.pathOfId(sessionId);
    if (indexed !== undefined && this.hashOrNull(indexed) === sessionId) return indexed;
    return this.scanForSessionFile(sessionId);
  }

  private hashOrNull(filePath: string): string | null {
    try {
      return computeClaudeCodeFileHash(filePath);
    } catch {
      return null;
    }
  }

  // Phase 14 step 14.2: the same active branch and turn grouping as
  // buildSession, so the trace's turn indexes are the session's.
  async readRequestTrace(sessionId: string): Promise<RequestTrace | null> {
    const filePath = this.resolveSessionFilePath(sessionId);
    if (!filePath) {
      return null;
    }
    const { entries } = await readClaudeCodeSessionFile(filePath);
    const activeLeafUuid = resolveActiveLeafUuid(entries);
    const branch = activeLeafUuid ? walkBranch(entries, activeLeafUuid) : [];
    return buildClaudeCodeRequestTrace(sessionId, groupBranchEntriesByUserMessage(branch));
  }

  // Phase 16 SR6: the same trace, with what changed in each request's prompt
  // (tool list, instructions) against the previous request of its querySource.
  async readCacheBreakTrace(sessionId: string): Promise<CacheBreakTrace | null> {
    const filePath = this.resolveSessionFilePath(sessionId);
    if (!filePath) {
      return null;
    }
    const { entries } = await readClaudeCodeSessionFile(filePath);
    const activeLeafUuid = resolveActiveLeafUuid(entries);
    const branch = activeLeafUuid ? walkBranch(entries, activeLeafUuid) : [];
    const { trace, rounds } = buildClaudeCodeRequestTraceWithRounds(sessionId, groupBranchEntriesByUserMessage(branch));
    return { trace, promptChanges: buildClaudeCodePromptChanges({ rounds, branch, entries }) };
  }

  async readTurnDetail(sessionId: string, turnIndex: number): Promise<TurnInspectorDetail | null> {
    const filePath = this.resolveSessionFilePath(sessionId);
    if (!filePath) {
      return null;
    }

    const { entries } = await readClaudeCodeSessionFile(filePath);
    const activeLeafUuid = resolveActiveLeafUuid(entries);
    if (!activeLeafUuid) {
      return null;
    }
    const branch = walkBranch(entries, activeLeafUuid);
    const group = groupBranchEntriesByUserMessage(branch)[turnIndex];
    if (!group) {
      return null;
    }
    return buildTurnInspectorDetail(turnIndex, group, entries);
  }
}
