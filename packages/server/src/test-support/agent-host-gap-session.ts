// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { pathToFileURL } from "node:url";
import { addAgentHostCatalogRows, writeAgentHostCatalog, writeAgentSessionDb, type AgentHostTableRows } from "./agent-host-user-data-dir.js";

// One synthetic VS Code Agent Host session whose session.db records a
// running total (sessionTotalNanoAiu) per turn, so tests can give it spend
// between turns: background subagent runs that kept working after a turn
// ended. The catalog and session.db use the real DDL (fixtures/agent-host/);
// the shared Copilot CLI fixtures stay untouched.

export const GAP_SESSION_ID = "6c2f1d3e-5555-4c3d-8e05-eeeeeeeeeee5";

export interface GapTurn {
  nanoAiu: number;
  // The session's running total after this turn; omitted: not recorded.
  sessionNanoAiu?: number;
}

export interface GapSessionOptions {
  startTimeMs: number;
  // The session's working folder (a local path); it decides the repository.
  workingFolder: string;
  turns: readonly GapTurn[];
  model?: string;
}

function catalogRows({ startTimeMs, workingFolder }: GapSessionOptions): AgentHostTableRows {
  const folderUri = pathToFileURL(workingFolder).href;
  return {
    sessions_v2: [
      {
        session_uri: `copilotcli:/${GAP_SESSION_ID}`,
        provider: "copilotcli",
        start_time: startTimeMs,
        external: null,
        registration_source: "explicit",
        session_generation: null,
        source_revision: null,
        payload_version: null,
        payload_hash: null,
        verified: 0,
        payload: {
          data: {
            _meta: { "vscode.session.initiator": { name: "vscode" } },
            chats: [],
            isArchived: false,
            isChatBacking: false,
            isRead: true,
            modifiedTime: startTimeMs + 3_600_000,
            project: { displayName: "gap", uri: folderUri },
            summary: "Background runs between turns",
            titleSource: "auto",
            workingDirectories: [folderUri],
          },
          payloadVersion: 2,
        },
        is_chat_backing: 0,
        modified_time: startTimeMs + 3_600_000,
      },
    ],
    metadata: [],
  };
}

function sessionRows({ turns, model = "gpt-6-luna" }: GapSessionOptions): AgentHostTableRows {
  const id = (index: number) => `request_6c2f1d3e-0000-4000-8000-00000000000${index + 1}`;
  return {
    turns: turns.map((_turn, index) => ({ id: id(index), event_id: null, checkpoint_ref: null })),
    turn_usage: turns.map((turn, index) => ({
      turn_id: id(index),
      usage: {
        model,
        _meta: {
          copilotUsage: { totalNanoAiu: turn.nanoAiu, ...(turn.sessionNanoAiu !== undefined ? { sessionTotalNanoAiu: turn.sessionNanoAiu } : {}) },
          turnTokenTotals: [{ model, inputTokens: 1000, cachedTokens: 800, outputTokens: 50 }],
        },
      },
    })),
    session_metadata: [{ key: "copilot.model", value: JSON.stringify({ id: model }) }],
  };
}

// The catalog (agent-host.db) listing only this session, and its session.db.
export function writeAgentHostGapSession(userDataDir: string, options: GapSessionOptions): void {
  writeAgentHostCatalog(userDataDir, catalogRows(options));
  writeAgentSessionDb(userDataDir, GAP_SESSION_ID, sessionRows(options));
}

// The same session added to a catalog that already lists others (the UI
// automation's shared fixture), so their rows stay.
export function addAgentHostGapSession(userDataDir: string, options: GapSessionOptions): void {
  addAgentHostCatalogRows(userDataDir, catalogRows(options));
  writeAgentSessionDb(userDataDir, GAP_SESSION_ID, sessionRows(options));
}
