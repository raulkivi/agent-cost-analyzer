// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import type { Session, TokenCount, Turn, TurnInspectorDetail, TurnUsage } from "@agent-cost-analyzer/domain";
import { roundUsageOfRequest, unavailableTokenCount, unknownWorkspace } from "@agent-cost-analyzer/domain";
import type { LogProvider, LogProviderAvailability } from "../log-provider.js";
import { buildContentPart } from "../build-content-parts.js";
import { harEntryToRawExchange, readHarFile, type HarEntry } from "./har.js";
import { decodeExchange } from "./decoders/registry.js";
import type { MitmExchangeDecoder } from "./decoders/decoder.js";
import { computeHarSessionId, computeSegmentSessionId, indexHarFileHashes, parseSegmentSessionId } from "./session-id.js";
import { DEFAULT_IDLE_GAP_THRESHOLD_MS, splitEntriesByIdleGap } from "./split-entries-by-idle-gap.js";
import { describeExchangeUsage } from "../../../services/turn-usage-sentence.js";
import { NoSessionCache, type SessionBuild, type SessionCache, type SessionFileRef } from "../session-cache/session-cache.js";

// Phase 15 step 15.1: a HAR capture holds HTTP traffic only, so its sessions
// are Unattributed until a capture rule (plan §7) assigns them.
export const MITMPROXY_NO_FOLDER_REASON =
  "mitmproxy captures record no working folder; add a capture rule to assign them to a repository.";

const PROVIDER_ID = "mitmproxy";
/**
 * Session cache salt (session-cache.md §2.3): bump it when a build's output
 * changes shape. The idle gap and the decoder ids join it per file.
 */
export const MITMPROXY_SESSION_CACHE_SALT = "mitm1";
const NO_AI_CREDITS_REASON =
  "AI Credits are GitHub Copilot's own billing unit — a mitmproxy-captured direct vendor API session has no AI Credits conversion.";

export interface MitmproxyLogProviderOptions {
  capturesDirPath: string | null;
  decoders?: MitmExchangeDecoder[];
  idleGapThresholdMs?: number;
  /** Task 6.2b: parsed sessions and the id index. Without one every call reads the files, as before. */
  sessionCache?: SessionCache;
}

function reasonOf(tokenCount: TokenCount): string {
  return tokenCount.known ? "" : tokenCount.reason;
}

function buildExchangeExplanation(usage: TurnUsage): string {
  if (usage.uncachedInput.known && usage.output.known) {
    return describeExchangeUsage(usage);
  }
  return reasonOf(usage.uncachedInput) || reasonOf(usage.output) || "Usage data is unavailable for this exchange.";
}

// Adapts a local mitmproxy HAR capture into the LogProvider contract
// (architecture-reference.md §6.2.3): one configured captures directory, one or more
// sessions per .har file in it (split by an idle-gap heuristic — §13,
// resolved — when a long-running capture spans multiple coding-agent
// runs), each HAR entry decoded through the vendor decoder registry after
// credential redaction (har.ts/redact-headers.ts).
export class MitmproxyLogProvider implements LogProvider {
  readonly id = PROVIDER_ID;
  readonly label = "mitmproxy (HAR capture)";

  private readonly sessionCache: SessionCache;

  constructor(private readonly options: MitmproxyLogProviderOptions) {
    this.sessionCache = options.sessionCache ?? new NoSessionCache();
  }

  private get idleGapThresholdMs(): number {
    return this.options.idleGapThresholdMs ?? DEFAULT_IDLE_GAP_THRESHOLD_MS;
  }

  private listHarFiles(): string[] {
    const dir = this.options.capturesDirPath;
    if (!dir || !existsSync(dir)) {
      return [];
    }
    return readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith(".har"))
      .map((name) => path.join(dir, name))
      .sort();
  }

  async checkAvailability(): Promise<LogProviderAvailability> {
    const dir = this.options.capturesDirPath;
    if (!dir) {
      return {
        available: false,
        unavailableReason: "No mitmproxy captures directory is configured.",
      };
    }
    if (!existsSync(dir)) {
      return {
        available: false,
        unavailableReason: `Configured mitmproxy captures directory "${dir}" does not exist.`,
      };
    }
    if (this.listHarFiles().length === 0) {
      return {
        available: false,
        unavailableReason: `No .har files found in "${dir}". Export a HAR capture from mitmproxy (mitmdump --set hardump=...) and place it there.`,
      };
    }
    return { available: true };
  }

  // A file's entries are split into one or more idle-gap segments, each
  // becoming its own Session. Since task 6.2b the result is cached per file
  // while the capture's size and times are unchanged; a capture still being
  // written to keeps changing them, so it is read again, never served stale.
  private buildSessionsFromFile(filePath: string): Session[] {
    const har = readHarFile(filePath);
    const decoders = this.options.decoders ?? [];
    const segments = splitEntriesByIdleGap(har.log.entries, this.idleGapThresholdMs);

    return segments.map((entries, segmentIndex) =>
      this.buildSessionFromSegment(filePath, entries, segmentIndex, segments.length, decoders),
    );
  }

  private buildSessionFromSegment(
    filePath: string,
    entries: HarEntry[],
    segmentIndex: number,
    segmentCount: number,
    decoders: MitmExchangeDecoder[],
  ): Session {
    const id = computeSegmentSessionId(filePath, segmentIndex);

    const turns: Turn[] = entries.map((entry, index) => {
      const exchange = harEntryToRawExchange(entry);
      const normalized = decodeExchange(exchange, decoders);
      return {
        index,
        ...(entry.startedDateTime ? { startedAt: entry.startedDateTime } : {}),
        userMessage: "",
        assistantResponse: "",
        toolCalls: normalized.toolCalls,
        // Same "one HAR entry = one complete round" reasoning as readTurnDetail below.
        usage: { ...normalized.usage, roundsCount: 1 },
        explanation: buildExchangeExplanation(normalized.usage),
      };
    });

    const knownUsageTurns = turns.filter((turn) => turn.usage.output.known);
    const model =
      knownUsageTurns.length > 0
        ? knownUsageTurns[knownUsageTurns.length - 1].usage.model
        : "unknown";
    const startedAt = entries[0]?.startedDateTime;
    const baseName = path.basename(filePath);
    const title = segmentCount > 1 ? `${baseName} (session ${segmentIndex + 1} of ${segmentCount})` : baseName;

    return {
      id,
      mode: "analyze",
      providerId: PROVIDER_ID,
      title,
      model,
      turns,
      turnCount: turns.length,
      costAiCredits: unavailableTokenCount(NO_AI_CREDITS_REASON),
      usageDataAvailable: knownUsageTurns.length > 0,
      ...(startedAt ? { startedAt } : {}),
      workspace: unknownWorkspace(MITMPROXY_NO_FOLDER_REASON),
      // Step 15.4: a capture rule (plan §7) assigns it by this path.
      capture: { filePath },
    };
  }

  // Task 6.2b (session-cache.md §2.3): one cache entry per capture holds
  // every segment. The idle gap and the decoders decide how a capture is cut
  // and decoded, so they are in the version: a provider with another gap or
  // decoder set never gets this one's sessions, even from a shared cache.
  private fileRef(filePath: string): SessionFileRef {
    const decoderIds = (this.options.decoders ?? []).map((decoder) => decoder.vendorId).join(",");
    return { path: filePath, variant: `${this.idleGapThresholdMs}:${decoderIds}` };
  }

  private async buildFile(filePath: string): Promise<SessionBuild> {
    return { sessions: this.buildSessionsFromFile(filePath), keepable: true };
  }

  async listSessions(): Promise<Session[]> {
    const filePaths = this.listHarFiles();
    const perFile = await Promise.all(
      filePaths.map((filePath) =>
        this.sessionCache.read("summary", this.fileRef(filePath), async () => {
          const build = await this.buildFile(filePath);
          return { ...build, sessions: build.sessions.map((session) => ({ ...session, turns: [] })) };
        }),
      ),
    );
    // The index is keyed by the file part of each id, the part a read resolves.
    const hashToPath = new Map<string, string>();
    perFile.forEach((built, index) => {
      // Null only when the file went away since the listing.
      for (const session of built ?? []) {
        const hash = parseSegmentSessionId(session.id)?.fileHash;
        if (hash !== undefined && !hashToPath.has(hash)) hashToPath.set(hash, filePaths[index]!);
      }
    });
    this.sessionCache.completeListing(filePaths, hashToPath);
    return perFile.flatMap((built) => built ?? []);
  }

  // One scan of the listing (stat and hash, no parse), which also refreshes
  // the index; the old lookup hashed files until one matched.
  private scanForCaptureFile(fileHash: string): string | undefined {
    const filePaths = this.listHarFiles();
    const hashToPath = indexHarFileHashes(filePaths);
    this.sessionCache.completeListing(filePaths, hashToPath);
    return hashToPath.get(fileHash);
  }

  // The turn reader keeps reading the capture (design §2.4); only the lookup
  // uses the index, checked by hashing the one indexed file.
  private findFileByHash(fileHash: string): string | null {
    const indexed = this.sessionCache.pathOfId(fileHash);
    if (indexed !== undefined && this.hashOrNull(indexed) === fileHash) return indexed;
    return this.scanForCaptureFile(fileHash) ?? null;
  }

  private hashOrNull(filePath: string): string | null {
    try {
      return computeHarSessionId(filePath);
    } catch {
      return null;
    }
  }

  // Task 6.2b: the index first, else one scan; the segment comes from the
  // capture's cached sessions. The id embeds the capture's mtime, so a
  // segment of a capture edited since its id was handed out is not this one.
  async readSession(sessionId: string): Promise<Session | null> {
    const parsed = parseSegmentSessionId(sessionId);
    if (!parsed) {
      return null;
    }
    const file = this.sessionCache.pathOfId(parsed.fileHash) ?? this.scanForCaptureFile(parsed.fileHash);
    if (file === undefined) {
      return null;
    }
    const sessions = await this.sessionCache.read("detail", this.fileRef(file), () => this.buildFile(file));
    const session = sessions?.[parsed.segmentIndex];
    return session !== undefined && parseSegmentSessionId(session.id)?.fileHash === parsed.fileHash ? session : null;
  }

  // A HAR entry is already a complete, self-contained request/response pair
  // — unlike main.jsonl there's no cross-request inputMessages-growth
  // invariant a capture is guaranteed to
  // follow, so this returns exactly one round with the full raw bodies as
  // text/placeholder parts, bypassing the MitmExchangeDecoder registry
  // entirely (decoders normalize usage, discarding message content, which
  // is exactly what this feature needs back).
  async readTurnDetail(sessionId: string, turnIndex: number): Promise<TurnInspectorDetail | null> {
    const parsed = parseSegmentSessionId(sessionId);
    if (!parsed) {
      return null;
    }
    const file = this.findFileByHash(parsed.fileHash);
    if (!file) {
      return null;
    }

    const har = readHarFile(file);
    const segments = splitEntriesByIdleGap(har.log.entries, this.idleGapThresholdMs);
    const segmentEntries = segments[parsed.segmentIndex];
    if (!segmentEntries) {
      return null;
    }
    // turnIndex is segment-relative, not whole-file-relative.
    const entry = segmentEntries[turnIndex];
    if (!entry) {
      return null;
    }

    const exchange = harEntryToRawExchange(entry);
    // The turn is this one request, so its round's usage is the turn's (task 6.3).
    const usage = roundUsageOfRequest(decodeExchange(exchange, this.options.decoders ?? []).usage);
    return {
      turnIndex,
      userMessage: [],
      rounds: [
        {
          request: {
            index: 0,
            addedMessages: [buildContentPart(exchange.requestBody)],
            toolCalls: [],
          },
          response: {
            index: 0,
            response: [buildContentPart(exchange.responseBody)],
          },
          usage,
        },
      ],
    };
  }
}
