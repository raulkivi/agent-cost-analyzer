// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The period rule of the cost tools, restated for the real-data oracles (no
// product imports): a period holds every turn dated inside it, whatever its
// session's start. Sessions are read when they started on or before the
// period's end (no lower bound), the most recent `limit` per provider; the
// turns are then cut to the period by their own date. Pure.

export interface StartedSession<T> {
  provider: string;
  // An ISO date or timestamp; null: the session records no start.
  start: string | null;
  item: T;
}

const dayOf = (text: string) => text.slice(0, 10);

// The sessions the product reads: started on or before `until` (YYYY-MM-DD),
// the `limit` most recent of each provider, newest first within a provider.
export function mostRecentStartedBy<T>(sessions: readonly StartedSession<T>[], until: string, limit: number): StartedSession<T>[] {
  const byProvider = new Map<string, StartedSession<T>[]>();
  for (const session of sessions) {
    if (session.start === null || dayOf(session.start) > until) continue;
    byProvider.set(session.provider, [...(byProvider.get(session.provider) ?? []), session]);
  }
  return [...byProvider.values()].flatMap((list) => [...list].sort((a, b) => b.start!.localeCompare(a.start!)).slice(0, limit));
}

// The turns dated from `since` to `until` (YYYY-MM-DD), both days included.
export function turnsDatedIn<T extends { at: string | null }>(turns: readonly T[], since: string, until: string): T[] {
  return turns.filter((turn) => turn.at !== null && dayOf(turn.at) >= since && dayOf(turn.at) <= until);
}
