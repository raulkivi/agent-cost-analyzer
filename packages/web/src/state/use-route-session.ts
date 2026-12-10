// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useRef, useState } from "react";
import type { Session } from "@agent-cost-analyzer/domain";
import { useApiClient } from "../api-client/api-context.js";
import { ApiRequestError } from "../api-client/api-request-error.js";
import type { SessionApi } from "../api-client/api-client.js";
import type { Route } from "../routes/route.js";

// The open Analyze session's fetch, for the turns view's states.
export type SessionLoad =
  | { status: "idle" }
  | { status: "loading"; sessionId: string }
  | { status: "error"; sessionId: string; message: string };

type AnalyzeLoad =
  | { key: string; status: "loading" }
  | { key: string; status: "error"; message: string }
  | { key: string; status: "ready"; session: Session };

export interface RouteSessionOptions {
  route: Route;
  // Whether the server reads the route's provider yet (fetchSession reads
  // the active one).
  providerReady: boolean;
  // The Learn scenarios once loaded, else null.
  scenarios: readonly Session[] | null;
  // Learn's vendor simulation: the scenario is replayed on this model.
  simulationModelId: string | undefined;
  // Semantic fallbacks (route-grammar.md §4.2): a replace of the URL. It is
  // dropped when a newer route has come, so the fallbacks run per route.
  correct(next: Route): void;
  notice(text: string): void;
  onError(message: string): void;
}

export interface RouteSession {
  // The session or scenario the route names, once it is here.
  session: Session | null;
  load: SessionLoad;
  retry(): void;
}

const NOT_FOUND_NOTE = "Claude Code, pi and mitmproxy session ids change when their log file changes.";

// Loads what the route names: an Analyze session from the server, or a Learn
// scenario from the loaded list (replayed on the simulation model). Each
// fetch belongs to one route: a later route cancels it, so a slower earlier
// answer never replaces a newer one, and nothing is set after unmount. The
// calls go through the provided API client's SessionApi (api-context.tsx).
export function useRouteSession(options: RouteSessionOptions): RouteSession {
  const { route, providerReady, scenarios, simulationModelId } = options;
  const api: SessionApi = useApiClient();
  const latest = useRef(options);
  latest.current = options;
  const [analyze, setAnalyze] = useState<AnalyzeLoad | null>(null);
  const analyzeRef = useRef(analyze);
  analyzeRef.current = analyze;
  const [attempt, setAttempt] = useState(0);
  const sessionKey = route.kind === "session" ? JSON.stringify([route.provider, route.sessionId]) : null;

  useEffect(() => {
    if (sessionKey === null || !providerReady || route.kind !== "session") return;
    const have = analyzeRef.current;
    if (have?.key === sessionKey && have.status === "ready") return;
    let stale = false;
    const { provider, sessionId } = route;
    setAnalyze({ key: sessionKey, status: "loading" });
    api.getSession(sessionId).then(
      (session) => {
        if (!stale) setAnalyze({ key: sessionKey, status: "ready", session });
      },
      (error: Error) => {
        if (stale) return;
        if (error instanceof ApiRequestError && error.status === 404) {
          setAnalyze(null);
          const now = latest.current.route;
          latest.current.notice(`Session ${sessionId} was not found in this log source. ${NOT_FOUND_NOTE}`);
          latest.current.correct({ kind: "analyze", provider, view: now.kind === "session" ? now.view : "turns" });
          return;
        }
        setAnalyze({ key: sessionKey, status: "error", message: error.message });
      },
    );
    return () => {
      stale = true;
    };
    // The route's session is named by sessionKey.
  }, [sessionKey, providerReady, attempt]);

  const scenarioId = route.kind === "scenario" ? route.scenarioId : null;
  const listed = scenarioId !== null && scenarios ? scenarios.find((item) => item.id === scenarioId) : undefined;
  const [simulated, setSimulated] = useState<{ id: string; modelId: string; session: Session } | null>(null);

  useEffect(() => {
    if (scenarioId !== null && scenarios && !listed) latest.current.correct({ kind: "learn" });
  }, [route, scenarioId, scenarios, listed]);

  useEffect(() => {
    if (!listed || simulationModelId === undefined) return;
    let stale = false;
    api.getScenario(listed.id, simulationModelId).then(
      (session) => {
        if (!stale) setSimulated({ id: listed.id, modelId: simulationModelId, session });
      },
      (error: Error) => {
        if (!stale) latest.current.onError(error.message);
      },
    );
    return () => {
      stale = true;
    };
  }, [listed, simulationModelId]);

  // With simulation on, the list's own copy (default model) shows until the
  // replayed copy arrives, and stays if it fails.
  const scenario = listed ? (simulated?.id === listed.id ? simulated.session : listed) : null;
  const analyzed = sessionKey !== null && analyze?.key === sessionKey ? analyze : null;
  const session = route.kind === "scenario" ? scenario : analyzed?.status === "ready" ? analyzed.session : null;
  const load: SessionLoad =
    route.kind !== "session" || analyzed?.status === "ready"
      ? { status: "idle" }
      : analyzed?.status === "error"
        ? { status: "error", sessionId: route.sessionId, message: analyzed.message }
        : { status: "loading", sessionId: route.sessionId };

  // A turn past the end opens turn 0, with no inspector (§4.2).
  const turn = route.kind === "session" || route.kind === "scenario" ? route.turn : 0;
  const turnCount = session?.turns.length;
  useEffect(() => {
    if (turnCount === undefined || turn === 0 || turn < turnCount) return;
    const now = latest.current.route;
    if (now.kind === "session") latest.current.correct({ ...now, turn: 0, inspector: "none" });
    else if (now.kind === "scenario") latest.current.correct({ ...now, turn: 0 });
  }, [route, turn, turnCount]);

  // Vendors on a scenario that turned out not to be simulated (§4.2).
  const settledScenario = simulated !== null && listed !== undefined && simulated.id === listed.id && simulated.modelId === simulationModelId;
  const vendorsWithoutSimulation =
    route.kind === "scenario" && route.pane === "vendors" && settledScenario && !simulated.session.turns.some((item) => item.simulation);
  useEffect(() => {
    const now = latest.current.route;
    if (vendorsWithoutSimulation && now.kind === "scenario") latest.current.correct({ ...now, pane: "explanation" });
  }, [route, vendorsWithoutSimulation]);

  return { session, load, retry: () => setAttempt((current) => current + 1) };
}
