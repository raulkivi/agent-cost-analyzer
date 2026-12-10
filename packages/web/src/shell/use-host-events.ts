// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useRef } from "react";
import { selectSessionPayloadSchema } from "@agent-cost-analyzer/domain";
import { onHostEvent } from "../api-client/host-events.js";
import type { Route } from "../routes/route.js";
import type { Mode, SelectSessionRequest } from "../routes/shell-view.js";

// What the host's events do in the shell.
export interface HostEventActions {
  // The route the source holds now, not the one of the latest render.
  currentRoute(): Route;
  mode: Mode;
  // Closes the transient state of the mode on screen.
  leaveMode(): void;
  changeMode(next: Mode): void;
  // Opens the advice dialog for this session alone.
  exportAdvice(sessionId: string): void;
  selectSession(request: SelectSessionRequest): void;
}

// The extension's sidebar picked a session (D10, the selectSession event):
// handled like a click in the session list. The "Open Learn mode" command
// (openLearn event): the same, for Learn. Each subscription is made once;
// it calls whichever actions the latest render built.
export function useHostEvents(actions: HostEventActions): void {
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });
  useEffect(() => onHostEvent("selectSession", (payload) => selectSessionFromHost(latest.current, payload)), []);
  useEffect(() => onHostEvent("openLearn", () => openLearnFromHost(latest.current)), []);
}

function selectSessionFromHost(actions: HostEventActions, payload: unknown): void {
  const parsed = selectSessionPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return;
  }
  if ((parsed.data.mode ?? "analyze") !== actions.mode) actions.leaveMode();
  if (parsed.data.adviceDialog && parsed.data.mode !== "learn") {
    actions.exportAdvice(parsed.data.sessionId);
  }
  actions.selectSession(parsed.data);
}

// A page that restores its last route no longer starts in Learn, so the
// command goes there through the route from any Analyze view. In Learn
// (the list or a scenario) it leaves everything as it is: no entry, and
// nothing closed. The route is read from the source, not from a render,
// so an event between a render and its effects sees the newest one.
function openLearnFromHost(actions: HostEventActions): void {
  const kind = actions.currentRoute().kind;
  if (kind === "learn" || kind === "scenario") return;
  actions.changeMode("learn");
}
