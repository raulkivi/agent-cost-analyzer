// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useState } from "react";
import type { Session } from "@agent-cost-analyzer/domain";
import { fetchLearnScenarios } from "../api-client/learn-scenarios.js";
import { fetchSessions } from "../api-client/sessions.js";
import type { Mode } from "../routes/shell-view.js";

// A session or scenario list's fetch (§3.5 States).
export type ListLoad = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; items: Session[] };

export interface ModeList {
  load: ListLoad;
  // Fetches the list again, after an error.
  retry(): void;
}

export interface ShellLists {
  // The Learn scenarios once loaded, else null.
  scenarios: Session[] | null;
  // The Analyze sessions once loaded, else none.
  sessions: Session[];
  // The list the session list column shows in a mode.
  forMode(mode: Mode): ModeList;
}

// The list column's two lists: Learn's scenarios, fetched once, and the
// Analyze sessions of the server's active provider.
export function useShellLists(activeProviderId: string): ShellLists {
  const [scenarioList, setScenarioList] = useState<ListLoad>({ status: "loading" });
  const [scenarioAttempt, setScenarioAttempt] = useState(0);
  const [sessionList, setSessionList] = useState<ListLoad>({ status: "loading" });
  const [sessionAttempt, setSessionAttempt] = useState(0);

  useEffect(() => {
    setScenarioList({ status: "loading" });
    fetchLearnScenarios()
      .then((items) => setScenarioList({ status: "ready", items }))
      .catch((error: Error) => setScenarioList({ status: "error", message: error.message }));
  }, [scenarioAttempt]);

  // Re-fetches whenever the active Analyze-mode provider changes, so the
  // list reflects whichever provider GET /api/sessions currently reads from
  // (architecture-reference.md §5's "reloads the same GET /api/sessions resource").
  useEffect(() => {
    let canceled = false;
    setSessionList({ status: "loading" });
    fetchSessions()
      .then((items) => !canceled && setSessionList({ status: "ready", items }))
      .catch((error: Error) => !canceled && setSessionList({ status: "error", message: error.message }));
    return () => {
      canceled = true;
    };
  }, [activeProviderId, sessionAttempt]);

  return {
    scenarios: scenarioList.status === "ready" ? scenarioList.items : null,
    sessions: sessionList.status === "ready" ? sessionList.items : [],
    forMode: (mode) =>
      mode === "learn"
        ? { load: scenarioList, retry: () => setScenarioAttempt((current) => current + 1) }
        : { load: sessionList, retry: () => setSessionAttempt((current) => current + 1) },
  };
}
