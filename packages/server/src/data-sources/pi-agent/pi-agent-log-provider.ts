// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { existsSync } from "node:fs";
import path from "node:path";
import {
  knownWorkspace,
  unavailableTokenCount,
  unknownWorkspace,
  type Session,
  type TokenCount,
  type TriggeredEvent,
  type Turn,
  type TurnInspectorDetail,
  type TurnUsage,
} from "@agent-cost-analyzer/domain";
import type { CostSessionReader, LogProvider, LogProviderAvailability } from "../log-providers/log-provider.js";
import { costSessionOf } from "../log-providers/cost-session.js";
import type { SystemPromptTextLookup, SystemPromptTextReader } from "../log-providers/system-prompt-text-reader.js";
import { listPiAgentSessionFiles } from "../../platform/pi-agent-paths/resolve-pi-agent-sessions-dir.js";
import { assistantMessageOf, messageOf } from "./pi-message.js";
import { readPiSessionFile, type PiRawEntry, type PiSessionHeader } from "./pi-jsonl-reader.js";
import { findLeafEntryIds, walkBranch } from "./session-tree.js";
import { sharedPrefixRequests } from "./shared-prefix.js";
import { groupBranchEntriesByUserMessage, type PiTurnGroup } from "./turn-grouper.js";
import { extractToolCalls, extractTurnUsage } from "./usage-extractor.js";
import { buildTurnInspectorDetail } from "./turn-inspector-builder.js";
import { latestContextEdits } from "./context-edits.js";
import {
  computeBranchSessionId,
  computePiFileHash,
  indexPiSessionFileHashes,
  parseBranchSessionId,
  piFileHashOfSessionId,
} from "./session-id.js";
import { resolvePiSystemPrompt } from "./resolve-pi-system-prompt.js";
import { toolDefinitionTokenLookup, type ToolDefinitionTokenReasons } from "../jsonl/tool-definition-tokens.js";
import { buildToolInventory } from "../jsonl/tool-inventory.js";
import { readSystemPromptSidecarIndex, type SidecarIndex } from "./system-prompt-sidecar-reader.js";
import { describeTurnUsage } from "../../services/turn-usage-sentence.js";
import { stampToken } from "../log-providers/session-cache/file-stamp.js";
import { statFileStamp } from "../log-providers/session-cache/file-session-cache.js";
import { NoSessionCache, type SessionBuild, type SessionCache, type SessionFileRef, type SessionTier } from "../log-providers/session-cache/session-cache.js";

// Phase 16 SR2: pi persists each declared tool's description and parameters in
// the session file, and a tool removed mid-session keeps its last one (V27).
const PI_TOOL_DEFINITION_REASONS: ToolDefinitionTokenReasons = {
  unreadable: "pi's session file holds no tool declarations, so this tool's definition size is unknown.",
  absent: "pi's session file holds no declaration for this tool, so its definition size is unknown.",
};

const PROVIDER_ID = "pi-agent";
/** Session cache salt (session-cache.md §2.3): bump it when a build's output changes shape. */
export const PI_SESSION_CACHE_SALT = "pi1";
// Phase 15 step 15.1: the folder is on the session header line only; a file
// without a valid header has none. pi records no git branch.
export const PI_NO_FOLDER_REASON = "This pi session file has no session header, so its working folder is unknown.";

const NO_AI_CREDITS_REASON =
  "AI Credits are GitHub Copilot's own billing unit — a pi coding-agent session has no AI Credits conversion.";

export interface PiAgentLogProviderOptions {
  sessionsDirPath: string | null;
  // Optional: path to the pi-system-prompt-logger extension's JSONL sidecar
  // log (packages/pi-system-prompt-logger). Omitted/null means no such
  // extension is installed — Session.systemPrompt simply stays unset for
  // every session, exactly as before this option existed.
  systemPromptLogPath?: string | null;
  /** Task 6.2b: parsed sessions and the id index. Without one every call reads the files, as before. */
  sessionCache?: SessionCache;
}

type SidecarIndexLoader = () => Promise<SidecarIndex>;

function reasonOf(tokenCount: TokenCount): string {
  return tokenCount.known ? "" : tokenCount.reason;
}

function buildTurnExplanation(usage: TurnUsage): string {
  if (usage.uncachedInput.known && usage.output.known) {
    return describeTurnUsage(usage);
  }
  return reasonOf(usage.uncachedInput) || reasonOf(usage.output) || "Usage data is unavailable for this turn.";
}

function extractMessageText(entry: PiRawEntry | undefined): string {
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

function extractAssistantResponseText(group: PiTurnGroup): string {
  const lastAssistantEntry = [...group.entries].reverse().find((entry) => assistantMessageOf(entry));
  return extractMessageText(lastAssistantEntry);
}

// Any entry id claimed as `parentId` by more than one other entry is a fork
// point — computed once per file (over every branch, not just the one being
// built) so a turn immediately following a fork point can be tagged
// regardless of which sibling branch it's on.
function findForkPointIds(entries: PiRawEntry[]): Set<string> {
  const childCounts = new Map<string, number>();
  for (const entry of entries) {
    if (typeof entry.parentId === "string") {
      childCounts.set(entry.parentId, (childCounts.get(entry.parentId) ?? 0) + 1);
    }
  }
  return new Set([...childCounts.entries()].filter(([, count]) => count > 1).map(([id]) => id));
}

function triggeredEventFor(group: PiTurnGroup, forkPointIds: Set<string>): TriggeredEvent | undefined {
  if (typeof group.userMessageEntry.parentId === "string" && forkPointIds.has(group.userMessageEntry.parentId)) {
    return "fork";
  }
  if (group.entries.some((entry) => entry.type === "model_change")) {
    return "model-switch";
  }
  if (group.entries.some((entry) => entry.type === "compaction" || messageOf(entry)?.role === "compactionSummary")) {
    return "compaction";
  }
  return undefined;
}

function resolveTitle(
  branch: PiRawEntry[],
  header: PiSessionHeader | null,
  leafIndex: number,
  leafCount: number,
): string {
  const sessionInfoName = [...branch]
    .reverse()
    .find((entry) => entry.type === "session_info" && typeof entry.name === "string")?.name as string | undefined;

  const base =
    sessionInfoName ?? (header?.cwd ? path.basename(header.cwd) : `Session ${header?.id ?? "unknown"}`);
  return leafCount > 1 ? `${base} (branch ${leafIndex + 1} of ${leafCount})` : base;
}

// Reads pi's own JSONL session format directly
// (https://pi.dev/docs/latest/session-format) — no OS-level store dependency,
// unlike the VS Code provider's SQLite + main.jsonl split. pi sessions form a
// branchable tree (fork/rewind); since Session.turns is a flat array
// (constraint 12 forbids changing that contract), one Session is produced
// per leaf branch — the same "one file -> N sessions" precedent already set
// by the mitmproxy provider's idle-gap split.
export class PiAgentLogProvider implements LogProvider, SystemPromptTextReader, CostSessionReader {
  readonly id = PROVIDER_ID;
  readonly label = "pi coding agent";

  private readonly sessionCache: SessionCache;

  constructor(private readonly options: PiAgentLogProviderOptions) {
    this.sessionCache = options.sessionCache ?? new NoSessionCache();
  }

  private listSessionFilePaths(): string[] {
    return this.options.sessionsDirPath ? listPiAgentSessionFiles(this.options.sessionsDirPath) : [];
  }

  async checkAvailability(): Promise<LogProviderAvailability> {
    const dir = this.options.sessionsDirPath;
    if (!dir) {
      return { available: false, unavailableReason: "No pi sessions directory is configured." };
    }
    if (!existsSync(dir)) {
      return { available: false, unavailableReason: `Configured pi sessions directory "${dir}" does not exist.` };
    }
    if (this.listSessionFilePaths().length === 0) {
      return { available: false, unavailableReason: `No pi session files found under "${dir}".` };
    }
    return { available: true };
  }

  private buildSessionForBranch(
    filePath: string,
    header: PiSessionHeader | null,
    allEntries: PiRawEntry[],
    leafId: string,
    leafIndex: number,
    leafCount: number,
    sidecarIndex: SidecarIndex,
  ): Session {
    const branch = walkBranch(allEntries, leafId);
    const forkPointIds = findForkPointIds(allEntries);
    const groups = groupBranchEntriesByUserMessage(branch);

    const turns: Turn[] = groups.map((group, index) => {
      const usage = extractTurnUsage(group);
      const triggeredEvent = triggeredEventFor(group, forkPointIds);
      // SessionEntryBase.timestamp in the published schema; older files lack it.
      const startedAt = typeof group.userMessageEntry.timestamp === "string" && group.userMessageEntry.timestamp ? group.userMessageEntry.timestamp : undefined;
      return {
        index,
        ...(startedAt ? { startedAt } : {}),
        userMessage: extractMessageText(group.userMessageEntry),
        assistantResponse: extractAssistantResponseText(group),
        toolCalls: extractToolCalls(group),
        usage,
        explanation: buildTurnExplanation(usage),
        ...(triggeredEvent ? { triggeredEvent } : {}),
      };
    });

    const knownUsageTurns = turns.filter((turn) => turn.usage.output.known);
    const model = knownUsageTurns.length > 0 ? knownUsageTurns[knownUsageTurns.length - 1].usage.model : "unknown";
    const id = leafCount > 1 ? computeBranchSessionId(filePath, leafId) : computePiFileHash(filePath);
    const earlierBranches = findLeafEntryIds(allEntries).slice(0, leafIndex).map((earlierLeafId) => walkBranch(allEntries, earlierLeafId));
    const sharedRequests = sharedPrefixRequests(branch, earlierBranches);
    const { components: systemPrompt, note: systemPromptNote, state: inFileSystemPrompt } = resolvePiSystemPrompt(
      branch,
      sidecarIndex.get(path.resolve(filePath)),
      sharedRequests,
    );
    // V27: every declared tool keeps its last definition, so one removed
    // mid-session is not unknown; `loadedRequests` is the requests it was declared for.
    const toolInventory = inFileSystemPrompt
      ? buildToolInventory(
          inFileSystemPrompt.declaredToolNames,
          turns.map((turn) => turn.toolCalls.map((call) => call.name)),
          toolDefinitionTokenLookup(
            inFileSystemPrompt.toolHistory.map((entry) => entry.definition),
            PI_TOOL_DEFINITION_REASONS,
          ),
          (name) => inFileSystemPrompt.toolHistory.find((entry) => entry.name === name)?.loadedRequests,
        )
      : undefined;

    return {
      id,
      mode: "analyze",
      providerId: PROVIDER_ID,
      title: resolveTitle(branch, header, leafIndex, leafCount),
      model,
      turns,
      turnCount: turns.length,
      costAiCredits: unavailableTokenCount(NO_AI_CREDITS_REASON),
      usageDataAvailable: knownUsageTurns.length > 0,
      ...(sharedRequests > 0 ? { sharedPrefixRequests: sharedRequests } : {}),
      ...(header ? { startedAt: header.timestamp } : {}),
      workspace: knownWorkspace(header?.cwd) ?? unknownWorkspace(PI_NO_FOLDER_REASON),
      ...(systemPrompt ? { systemPrompt } : {}),
      ...(systemPromptNote ? { systemPromptNote } : {}),
      ...(toolInventory ? { toolInventory } : {}),
    };
  }

  private loadSidecarIndex(): Promise<SidecarIndex> {
    return readSystemPromptSidecarIndex(this.options.systemPromptLogPath ?? null);
  }

  // One sidecar read per call, shared by the call's builds. Each build asks
  // again, and a sidecar whose stamp changed since is read again, so a build
  // never uses an index older than the stamp the session cache took for it.
  private sidecarIndexLoader(): SidecarIndexLoader {
    let memo: { token: string; index: Promise<SidecarIndex> } | undefined;
    return () => {
      const token = this.sidecarStampToken();
      if (token !== null && memo?.token === token) return memo.index;
      const index = this.loadSidecarIndex();
      memo = token === null ? undefined : { token, index };
      return index;
    };
  }

  // Null when the sidecar cannot be stated: it is then read on every ask.
  private sidecarStampToken(): string | null {
    const sidecar = this.options.systemPromptLogPath;
    if (!sidecar) return "none";
    try {
      return stampToken(statFileStamp(sidecar));
    } catch {
      return null;
    }
  }

  private async buildSessionsFromFile(filePath: string, sidecarIndex: SidecarIndexLoader): Promise<Session[]> {
    const { header, entries } = await readPiSessionFile(filePath);
    const leafIds = findLeafEntryIds(entries);
    if (leafIds.length === 0) return [];
    const index = await sidecarIndex();
    return leafIds.map((leafId, leafIndex) =>
      this.buildSessionForBranch(filePath, header, entries, leafId, leafIndex, leafIds.length, index),
    );
  }

  // Task 6.2b (session-cache.md §2.3): one cache entry per file holds every
  // branch's session; each keeps its own id, so a read picks its branch by id.
  private fileRef(filePath: string): SessionFileRef {
    const sidecar = this.options.systemPromptLogPath;
    return sidecar ? { path: filePath, dependencies: () => [sidecar] } : { path: filePath };
  }

  private async buildFile(filePath: string, sidecarIndex: SidecarIndexLoader): Promise<SessionBuild> {
    return { sessions: await this.buildSessionsFromFile(filePath, sidecarIndex), keepable: true };
  }

  async listSessions(): Promise<Session[]> {
    const sidecarIndex = this.sidecarIndexLoader();
    const filePaths = this.listSessionFilePaths();
    const perFile = await Promise.all(
      filePaths.map((filePath) =>
        this.sessionCache.read("summary", this.fileRef(filePath), async () => {
          const build = await this.buildFile(filePath, sidecarIndex);
          // Session cache §13: the listing builds the full sessions anyway, so
          // the cache keeps their cost shape for the cost reads after it.
          return {
            ...build,
            sessions: build.sessions.map((session) => ({ ...session, turns: [] })),
            cost: build.sessions.map(costSessionOf),
          };
        }),
      ),
    );
    // The index is keyed by the file part of each id, the part a read resolves.
    const hashToPath = new Map<string, string>();
    const sessions: Session[] = [];
    perFile.forEach((built, index) => {
      // Null only when the file went away since the listing.
      for (const session of built ?? []) {
        const hash = piFileHashOfSessionId(session.id);
        if (!hashToPath.has(hash)) hashToPath.set(hash, filePaths[index]!);
        sessions.push(session);
      }
    });
    this.sessionCache.completeListing(filePaths, hashToPath);
    return sessions.sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? ""));
  }

  // One scan of the listing (stat and hash, no parse), which also refreshes
  // the index; the old lookup hashed files until one matched.
  private scanForSessionFile(fileHash: string): string | undefined {
    const filePaths = this.listSessionFilePaths();
    const hashToPath = indexPiSessionFileHashes(filePaths);
    this.sessionCache.completeListing(filePaths, hashToPath);
    return hashToPath.get(fileHash);
  }

  // The turn and prompt readers keep reading the file (design §2.4); only the
  // lookup uses the index, checked by hashing the one indexed file.
  private resolveSessionFilePath(fileHash: string): string | undefined {
    const indexed = this.sessionCache.pathOfId(fileHash);
    if (indexed !== undefined && this.hashOrNull(indexed) === fileHash) return indexed;
    return this.scanForSessionFile(fileHash);
  }

  private hashOrNull(filePath: string): string | null {
    try {
      return computePiFileHash(filePath);
    } catch {
      return null;
    }
  }

  private async resolveBranch(sessionId: string): Promise<
    | { filePath: string; header: PiSessionHeader | null; entries: PiRawEntry[]; leafId: string; leafIndex: number; leafCount: number }
    | null
  > {
    const filePath = this.resolveSessionFilePath(piFileHashOfSessionId(sessionId));
    return filePath === undefined ? null : this.readBranch(filePath, sessionId);
  }

  private async readBranch(filePath: string, sessionId: string): Promise<
    | { filePath: string; header: PiSessionHeader | null; entries: PiRawEntry[]; leafId: string; leafIndex: number; leafCount: number }
    | null
  > {
    const parsed = parseBranchSessionId(sessionId);
    const { header, entries } = await readPiSessionFile(filePath);
    const leafIds = findLeafEntryIds(entries);
    const leafId = parsed?.leafId ?? leafIds[0];
    const leafIndex = leafIds.indexOf(leafId);
    if (leafIndex === -1) {
      return null;
    }

    return { filePath, header, entries, leafId, leafIndex, leafCount: leafIds.length };
  }

  // Task 6.2b: the index first, then one scan. A session the list hands out
  // is found by its exact id in the file's cached sessions; an id the list
  // never hands out (a plain file hash for a forked file, or a branch id for
  // an unforked one) is resolved from the file as before the cache.
  async readSession(sessionId: string): Promise<Session | null> {
    return this.readById(sessionId, "detail");
  }

  // Session cache §13: the cost fields of readSession, without the tool
  // calls, the text, the system prompt and the tool inventory. A cost build
  // is the full build in cost shape: after a listing it is never needed.
  async readCostSession(sessionId: string): Promise<Session | null> {
    const session = await this.readById(sessionId, "cost");
    return session === null ? null : costSessionOf(session);
  }

  private async readById(sessionId: string, tier: Exclude<SessionTier, "summary">): Promise<Session | null> {
    const fileHash = piFileHashOfSessionId(sessionId);
    const indexed = this.sessionCache.pathOfId(fileHash);
    if (indexed !== undefined) {
      const found = await this.findInFile(indexed, sessionId, tier);
      if (found !== null) return found;
    }
    const filePath = this.scanForSessionFile(fileHash);
    if (filePath === undefined) return null;
    return (await this.findInFile(filePath, sessionId, tier)) ?? this.readBranchSession(filePath, sessionId);
  }

  private async findInFile(filePath: string, sessionId: string, tier: Exclude<SessionTier, "summary">): Promise<Session | null> {
    const sidecarIndex = this.sidecarIndexLoader();
    const sessions = await this.sessionCache.read(tier, this.fileRef(filePath), async () => {
      const build = await this.buildFile(filePath, sidecarIndex);
      return tier === "cost" ? { ...build, sessions: build.sessions.map(costSessionOf) } : build;
    });
    // The id embeds the file's mtime: a session edited since its id was
    // handed out is a different session now.
    return sessions?.find((session) => session.id === sessionId) ?? null;
  }

  private async readBranchSession(filePath: string, sessionId: string): Promise<Session | null> {
    const resolved = await this.readBranch(filePath, sessionId);
    if (!resolved) {
      return null;
    }
    const sidecarIndex = await this.loadSidecarIndex();
    return this.buildSessionForBranch(
      resolved.filePath,
      resolved.header,
      resolved.entries,
      resolved.leafId,
      resolved.leafIndex,
      resolved.leafCount,
      sidecarIndex,
    );
  }

  async readTurnDetail(sessionId: string, turnIndex: number): Promise<TurnInspectorDetail | null> {
    const resolved = await this.resolveBranch(sessionId);
    if (!resolved) {
      return null;
    }
    const branch = walkBranch(resolved.entries, resolved.leafId);
    const group = groupBranchEntriesByUserMessage(branch)[turnIndex];
    if (!group) {
      return null;
    }
    return buildTurnInspectorDetail(turnIndex, group, latestContextEdits(branch));
  }

  // The SystemPromptTextReader capability over readSystemPromptText below.
  // Both an unknown id and a session with nothing captured read as
  // not-captured, matching the 404 message the API has always sent for pi.
  async lookupSystemPromptText(sessionId: string): Promise<SystemPromptTextLookup> {
    const text = await this.readSystemPromptText(sessionId);
    return text === null ? { status: "not-captured" } : { status: "found", text };
  }

  // Raw captured system-prompt text for the "inspect as text" view
  // (SystemPromptInspector) — not part of the shared LogProvider interface
  // (ISP: MitmproxyLogProvider/ClaudeCodeLogProvider have no equivalent);
  // exposed to the API through lookupSystemPromptText above, the optional
  // SystemPromptTextReader capability. The matching sidecar record's exact text wins;
  // otherwise the in-file prompt replayed along this branch. Re-reads the
  // sidecar log fresh each call, same "no caching layer" posture as
  // readTurnDetail.
  async readSystemPromptText(sessionId: string): Promise<string | null> {
    const resolved = await this.resolveBranch(sessionId);
    if (!resolved) {
      return null;
    }
    const sidecarIndex = await this.loadSidecarIndex();
    return resolvePiSystemPrompt(
      walkBranch(resolved.entries, resolved.leafId),
      sidecarIndex.get(path.resolve(resolved.filePath)),
    ).text;
  }
}
