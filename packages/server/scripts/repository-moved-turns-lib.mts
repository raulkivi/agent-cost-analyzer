// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// CS16's per-repository check (cs-claude-code-subagents.real.test.mts): the
// product attributes each turn to the repository of the folder it ran in
// (the turn's own folder, else the session's; plan cost-by-repository-and-project
// step 15.4), so a repository's cost series counts every session with a turn
// there. The session list names only a session's own repository, so the two
// agree only where no turn ran in another folder. This decides which
// repositories a moved turn touches and what their series must show, at turn
// level. Pure: the caller resolves the keys and prices the turns.

// Where one turn ran: in the session's own folder, or elsewhere, with that
// folder's repository key (null: it resolves to no repository).
export type TurnPlace = { moved: false } | { moved: true; repository: string | null };

export interface SessionTurns {
  // The session's own repository key; null: unattributed.
  repository: string | null;
  // Each turn's place, in turn order.
  places: readonly TurnPlace[];
  // Each turn's priced cost (null: unknown), in the oracle's turn order.
  priced: readonly (number | null)[];
}

// What a touched repository's series must show: the sessions with a turn in
// it and the sum of those turns' known priced costs.
export interface TurnLevel {
  sessions: number;
  usd: number;
}

export interface MovedTurns {
  sessionsWithMovedTurns: number;
  // Every repository a moved turn touches (the session's own or the turn's).
  // null: a session touching it can't be lined up turn by turn with the
  // oracle's turns, so its expected figures are not known.
  touched: ReadonlyMap<string, TurnLevel | null>;
}

// A turn of a Claude Code session can run in another folder than the session's
// only if its lines record more than one folder and branch (the `cwd` and
// `gitBranch` of a line; blank counts as not recorded). False lets the check
// skip the session's detail: no turn of it moved.
export function mayHaveMovedTurns(lines: readonly Record<string, unknown>[]): boolean {
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const seen = new Set<string>();
  for (const line of lines) {
    const folder = text(line.cwd);
    if (folder === "") continue;
    seen.add(`${folder}\u0000${text(line.gitBranch)}`);
    if (seen.size > 1) return true;
  }
  return false;
}

const hasMoved = (session: SessionTurns): boolean => session.places.some((place) => place.moved);

// The repository each turn counts in, or null when the turns don't line up.
function turnRepositories(session: SessionTurns): (string | null)[] | null {
  if (!hasMoved(session)) return session.priced.map(() => session.repository);
  if (session.places.length !== session.priced.length) return null;
  return session.places.map((place) => (place.moved ? place.repository : session.repository));
}

function touchedBy(session: SessionTurns): Set<string> {
  const keys = new Set<string>();
  if (!hasMoved(session)) return keys;
  if (session.repository !== null) keys.add(session.repository);
  for (const place of session.places) if (place.moved && place.repository !== null) keys.add(place.repository);
  return keys;
}

function turnLevel(repository: string, sessions: readonly SessionTurns[]): TurnLevel | null {
  const out: TurnLevel = { sessions: 0, usd: 0 };
  for (const session of sessions) {
    const repositories = turnRepositories(session);
    if (repositories === null) {
      if (touchedBy(session).has(repository)) return null;
      continue;
    }
    let inIt = false;
    repositories.forEach((key, i) => {
      if (key !== repository) return;
      inIt = true;
      out.usd += session.priced[i] ?? 0;
    });
    if (inIt) out.sessions += 1;
  }
  return out;
}

export function movedTurns(sessions: readonly SessionTurns[]): MovedTurns {
  const keys = new Set(sessions.flatMap((session) => [...touchedBy(session)]));
  return {
    sessionsWithMovedTurns: sessions.filter(hasMoved).length,
    touched: new Map([...keys].map((key) => [key, turnLevel(key, sessions)])),
  };
}
