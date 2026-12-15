// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { estimatedTokenCount, MAX_SAVINGS_TOOLS, unionSorted, type SavingsAmount, type SavingsOpportunity, type SavingsSessionRef, type SavingsTool, type ToolInventoryEntry } from "@agent-cost-analyzer/domain";
import { currencyOf, NotAnalysedLedger, perWeek, sessionRefOf, sumAmount, unknownAmount, type PricedPart } from "../savings-amounts.js";
import { sessionsByContribution } from "../savings-session-order.js";
import type { DetectorResult, SavingsDetector, SavingsInput, SavingsSessionInput } from "../savings-detector.js";
import { foldName, savingsName } from "../savings-names.js";
import { withSubagentCallsNote } from "../subagent-calls-note.js";

// Phase 16 SR5 (docs/plans/savings-report.md §4 O1, §6): tools (and MCP
// servers) loaded in sessions of the window and invoked in none of them. Each
// request resends the definitions, so the saving is the group's tokens ×
// requests, a range: read from cache (the likely case) to uncached. The
// tokens are a local-tokenizer estimate (D12), the grouping of a Copilot
// `mcp_` name is inferred (SR0: its tools file names no server).

const NO_INVENTORY = "The log records no tool inventory for this session.";
const AGENT_HOST = "VS Code's Agent Host records the total tool-definition tokens only, not each tool, so unused tools can't be found.";
const NO_REQUESTS = "The log records no request count for this session, so tool tokens can't be multiplied by requests.";
const NO_MODEL_REQUEST = "This session made no model request, so its tools cost nothing.";

interface Group {
  subject: string;
  inferred: boolean;
}

// mcp__<server>__<tool>: the server is exact. mcp_<server>_<tool…>: a server
// name can itself hold `_`, so the first segment is a guess. Anything else is
// its own group.
// The name is folded to one line first, so a line break can't hide the server.
function groupOf(rawName: string): Group {
  const toolName = foldName(rawName);
  const exact = /^mcp__([^_](?:.*?[^_])?)__.+$/.exec(toolName);
  if (exact) return { subject: savingsName(exact[1]!), inferred: false };
  const loose = /^mcp_([^_]+)_.+$/.exec(toolName);
  if (loose) return { subject: savingsName(loose[1]!), inferred: true };
  return { subject: savingsName(toolName), inferred: false };
}

// D26: under an exact server only the tool part (the server is the row's
// subject); an inferred group's boundary is a guess, so its tools keep the whole
// name, as does a built-in tool.
function toolNameOf(rawName: string): string {
  const exact = /^mcp__(?:[^_](?:.*?[^_])?)__(.+)$/.exec(foldName(rawName));
  return savingsName(exact ? exact[1]! : rawName);
}

// Requests of a session by model: from the request trace, else the turns'
// round counts, less the leading requests a forked pi branch shares with an
// earlier branch (D27: counted once, under that one). Null: the log gives no
// count; an empty map: the session has no request of its own.
function requestsByModel(input: SavingsSessionInput, skipShared = true): Map<string, number> | null {
  const counts = new Map<string, number>();
  let shared = skipShared ? (input.session.sharedPrefixRequests ?? 0) : 0;
  const bump = (model: string, by: number) => {
    const skipped = Math.min(shared, by);
    shared -= skipped;
    if (by > skipped) counts.set(model, (counts.get(model) ?? 0) + by - skipped);
  };
  if (input.trace && input.trace.requests.length > 0) {
    input.trace.requests.forEach((request) => bump(request.model, 1));
    return counts;
  }
  if (input.session.turns.length === 0) return null;
  for (const turn of input.session.turns) {
    if (turn.usage.roundsCount === undefined) return null;
    bump(turn.usage.model || input.session.model, turn.usage.roundsCount);
  }
  return counts;
}

const total = (counts: Map<string, number>): number => [...counts.values()].reduce((sum, count) => sum + count, 0);

// The currency bucket of a session whose model has no known price channel
// (a local model): its tokens and requests count, its money is unknown.
const UNPRICED = "unpriced";

interface Usable {
  input: SavingsSessionInput;
  inventory: readonly ToolInventoryEntry[];
  requests: Map<string, number>;
  // Null: no known channel, so nothing in the session can be priced.
  channel: string | null;
  unpricedReason?: string;
}

interface Candidate {
  group: Group;
  names: Set<string>;
  // Where any of its tools was loaded, and whether any ran, in any session.
  loadedIn: Set<SavingsSessionInput>;
  invoked: boolean;
}

export class UnusedToolsDetector implements SavingsDetector {
  detect(input: SavingsInput): DetectorResult {
    const unusable = new NotAnalysedLedger();
    const groupFailures = new NotAnalysedLedger();
    const usable: Usable[] = [];
    const candidates = new Map<string, Candidate>();

    for (const session of input.sessions) {
      const inventory = session.session.toolInventory;
      // Ran-evidence counts from every session that has an inventory, usable or not.
      for (const entry of inventory ?? []) {
        const group = groupOf(entry.name);
        const candidate = candidates.get(group.subject) ?? { group, names: new Set(), loadedIn: new Set(), invoked: false };
        candidates.set(group.subject, candidate);
        if (entry.invokedInTurns.length > 0) candidate.invoked = true;
        if (entry.loaded) {
          candidate.names.add(entry.name);
          candidate.loadedIn.add(session);
        }
      }
      if (inventory === undefined) {
        unusable.add(session, session.session.copilotHarness === "agent-host" ? AGENT_HOST : NO_INVENTORY);
      } else {
        const requests = requestsByModel(session);
        if (requests === null) unusable.add(session, NO_REQUESTS);
        else if (total(requests) === 0) {
          // A forked branch whose requests all sit in the shared prefix adds nothing and
          // is not listed (D27); a session that made no request at all is, so the row's
          // coverage accounts for it.
          if (total(requestsByModel(session, false) ?? new Map()) === 0) unusable.add(session, NO_MODEL_REQUEST);
        } else {
          usable.push(
            session.channel.known
              ? { input: session, inventory, requests, channel: session.channel.channel }
              : { input: session, inventory, requests, channel: null, unpricedReason: session.channel.reason },
          );
        }
      }
    }

    const opportunities: SavingsOpportunity[] = [];
    const usableOf = new Map(usable.map((entry) => [entry.input, entry]));
    for (const candidate of [...candidates.values()].sort((a, b) => a.group.subject.localeCompare(b.group.subject))) {
      if (candidate.invoked || candidate.names.size === 0) continue;
      const loaded = [...candidate.loadedIn].map((session) => usableOf.get(session)).filter((entry): entry is Usable => entry !== undefined);
      opportunities.push(...this.opportunitiesOf(candidate, loaded, input, unusable, groupFailures));
    }
    return { opportunities, notAnalysed: NotAnalysedLedger.report("unused-tools", unusable, groupFailures) };
  }

  // One opportunity per currency the group's sessions are priced in.
  private opportunitiesOf(candidate: Candidate, loaded: Usable[], input: SavingsInput, unusable: NotAnalysedLedger, groupFailures: NotAnalysedLedger): SavingsOpportunity[] {
    const byCurrency = new Map<string, Usable[]>();
    for (const entry of loaded) {
      const currency = entry.channel === null ? UNPRICED : currencyOf(entry.channel);
      byCurrency.set(currency, [...(byCurrency.get(currency) ?? []), entry]);
    }
    const result: SavingsOpportunity[] = [];
    for (const [currency, entries] of byCurrency) {
      const extra = new Map<string, Set<SavingsSessionInput>>();
      const addExtra = (reason: string, session: SavingsSessionInput) => extra.set(reason, (extra.get(reason) ?? new Set()).add(session));
      const rows: { entry: Usable; tokens: number; priced: number; byTool: Map<string, number> }[] = [];
      for (const entry of entries) {
        const tokens = this.groupTokens(candidate, entry.inventory, total(entry.requests));
        if (tokens.known) rows.push({ entry, tokens: tokens.value, priced: tokens.pricedTokens, byTool: tokens.byTool });
        else {
          addExtra(tokens.reason, entry.input);
          groupFailures.add(entry.input, tokens.reason);
        }
      }
      if (rows.length === 0) continue;

      const parts: PricedPart[] = [];
      const refs: SavingsSessionRef[] = [];
      for (const { entry, priced } of rows) {
        // Not priced is the amount's own state, with the channel's reason: the
        // session's tokens and requests were counted, so it stays in the row.
        if (entry.channel === null) {
          refs.push(sessionRefOf(entry.input, unknownAmount(entry.unpricedReason!)));
          continue;
        }
        const part = this.price(input, entry, priced, currency);
        if (part.known) {
          parts.push(part);
          refs.push(sessionRefOf(entry.input, sumAmount(currency as "USD", [part], "range")));
        } else {
          addExtra(part.reason, entry.input);
          groupFailures.add(entry.input, part.reason);
          refs.push(sessionRefOf(entry.input, unknownAmount(part.reason)));
        }
      }
      const unpricedReasons = rows.flatMap(({ entry }) => (entry.channel === null ? [entry.unpricedReason!] : [])).sort();
      const window: SavingsAmount = parts.length > 0 ? sumAmount(currency as "USD", parts, "range") : unknownAmount([...extra.keys()].sort()[0] ?? unpricedReasons[0]!);
      const requests = rows.reduce((sum, { entry }) => sum + total(entry.requests), 0);
      const averageTokens = Math.round(rows.reduce((sum, row) => sum + row.tokens, 0) / rows.length);
      result.push({
        key: `unused-tools:${candidate.group.subject}:${currency}`,
        kind: "unused-tools",
        subject: candidate.group.subject,
        sessions: sessionsByContribution(refs),
        evidence: { sessions: rows.length, requests, tokens: estimatedTokenCount(averageTokens), occurrences: null },
        perWeek: perWeek(window, input.window),
        perWindow: window,
        coverage: withSubagentCallsNote(unusable.coverage(input.sessions.length, extra), rows.map(({ entry }) => entry.input)),
        actionParams: { group: candidate.group.subject, tools: candidate.names.size, tokens: averageTokens, sessions: rows.length, days: input.window.days },
        inferred: candidate.group.inferred,
        tools: this.toolsOf(rows.map((row) => row.byTool)),
        toolsTotal: candidate.names.size,
      });
    }
    return result;
  }

  // Each tool's tokens averaged over the sessions that loaded it (rounded), the
  // largest first, at most MAX_SAVINGS_TOOLS. Only sessions whose group size is
  // known are passed in, so no tool is ever listed with a guessed 0.
  private toolsOf(sessions: readonly Map<string, number>[]): SavingsTool[] {
    const sums = new Map<string, { total: number; sessions: number }>();
    for (const byTool of sessions) {
      for (const [name, tokens] of byTool) {
        const sum = sums.get(name) ?? { total: 0, sessions: 0 };
        sums.set(name, { total: sum.total + tokens, sessions: sum.sessions + 1 });
      }
    }
    return [...sums]
      .map(([name, { total, sessions: loadedIn }]) => ({ name: toolNameOf(name), tokens: estimatedTokenCount(Math.round(total / loadedIn)), sessions: loadedIn }))
      .sort((a, b) => (b.tokens.known ? b.tokens.value : 0) - (a.tokens.known ? a.tokens.value : 0) || a.name.localeCompare(b.name))
      .slice(0, MAX_SAVINGS_TOOLS);
  }

  // The group's definition tokens in one session, and each tool's; unknown when any loaded tool's are.
  // `pricedTokens` weighs each tool by the share of the session's requests it was
  // declared for (`loadedRequests`, V27), so a tool added or dropped mid-session
  // is not charged for requests that never carried it.
  private groupTokens(candidate: Candidate, inventory: readonly ToolInventoryEntry[], sessionRequests: number): { known: true; value: number; pricedTokens: number; byTool: Map<string, number> } | { known: false; reason: string } {
    let value = 0;
    let pricedTokens = 0;
    const byTool = new Map<string, number>();
    for (const entry of inventory) {
      if (!entry.loaded || !candidate.names.has(entry.name)) continue;
      const tokens = entry.definitionTokens;
      if (tokens === undefined) return { known: false, reason: "The log records no definition size for these tools." };
      if (!tokens.known) return { known: false, reason: tokens.reason };
      value += tokens.value;
      pricedTokens += tokens.value * (entry.loadedRequests === undefined || sessionRequests === 0 ? 1 : Math.min(1, entry.loadedRequests / sessionRequests));
      byTool.set(entry.name, (byTool.get(entry.name) ?? 0) + tokens.value);
    }
    return { known: true, value, pricedTokens, byTool };
  }

  // The tokens resent on every request: from cache to uncached input, per model.
  private price(input: SavingsInput, entry: Usable, tokens: number, currency: string): ({ known: true } & PricedPart) | { known: false; reason: string } {
    const parts: PricedPart[] = [];
    const at = entry.input.trace?.requests[0]?.startedAt ?? entry.input.session.startedAt;
    for (const [model, requests] of entry.requests) {
      const saving = input.pricer.saving(
        {
          model,
          channel: entry.input.channel,
          ...(at === undefined ? {} : { at }),
          tokens,
          billedAs: ["cacheRead", "uncachedInput"],
          instead: "nothing",
        },
        input.pricing,
      );
      if (!saving.known) return saving;
      if (saving.currency !== currency) return { known: false, reason: `Priced in ${saving.currency}, not ${currency}.` };
      parts.push({ low: saving.low * requests, high: saving.high * requests, priceVersionIds: saving.priceVersionIds, ...(saving.userPriceVersionIds ? { userPriceVersionIds: saving.userPriceVersionIds } : {}) });
    }
    const userVersions = unionSorted(parts.flatMap((part) => part.userPriceVersionIds ?? []));
    return {
      known: true,
      low: parts.reduce((sum, part) => sum + part.low, 0),
      high: parts.reduce((sum, part) => sum + part.high, 0),
      priceVersionIds: [...new Set(parts.flatMap((part) => part.priceVersionIds))],
      ...(userVersions.length > 0 ? { userPriceVersionIds: userVersions } : {}),
    };
  }
}
