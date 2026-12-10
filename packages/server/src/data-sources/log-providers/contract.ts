// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { sessionSchema, type Session } from "@agent-cost-analyzer/domain";
import type { LogProvider } from "./log-provider.js";
import { expectProviderRoundUsageToSumToTurns } from "../../test-support/round-usage-invariant.js";

// Shared assertions every LogProvider must satisfy, regardless of source
// (architecture-reference.md §11.4: "write contract tests that run the same
// list/read assertions against VS Code and mitmproxy fixtures before wiring
// either provider into the registry"). Each concrete provider's own test
// file calls this against a fixture-backed instance rather than duplicating
// these assertions per provider.
export interface LogProviderContractFixture {
  // A provider instance whose configured source is present and has at
  // least one readable session, `knownSessionId`.
  buildAvailableProvider: () => LogProvider;
  knownSessionId: string;
  // A session id `buildAvailableProvider()`'s provider does not have.
  unknownSessionId: string;
  // A provider instance whose configured source is missing/misconfigured.
  buildUnavailableProvider: () => LogProvider;
  // A turn index within knownSessionId that has captured round-trip data
  // (Phase 9.5) — used to assert readTurnDetail returns non-empty rounds.
  // null for a source that keeps no round-trip data (VS Code Agent Host
  // sessions, step 10.13): turn 0 of knownSessionId must then exist with
  // rounds: [].
  turnIndexWithRoundTrip: number | null;
}

export function describeLogProviderContract(
  label: string,
  fixture: LogProviderContractFixture,
): void {
  describe(`LogProvider contract: ${label}`, () => {
    it("listSessions returns schema-valid session summaries with non-empty ids", async () => {
      const provider = fixture.buildAvailableProvider();

      const sessions = await provider.listSessions();

      expect(sessions.length).toBeGreaterThan(0);
      for (const session of sessions) {
        expect(() => sessionSchema.parse(session)).not.toThrow();
        expect(session.id).not.toBe("");
      }
    });

    it("readSession returns a schema-valid session for a known id", async () => {
      const provider = fixture.buildAvailableProvider();

      const session = await provider.readSession(fixture.knownSessionId);

      expect(session).not.toBeNull();
      expect(() => sessionSchema.parse(session)).not.toThrow();
    });

    // The list (Sessions view, status bar, list_sessions) and the detail
    // (turns table, get_session_cost, rollups) must report the same session.
    it("listSessions summaries agree with readSession on AI Credits, turn count, model and usage availability", async () => {
      const provider = fixture.buildAvailableProvider();

      for (const summary of await provider.listSessions()) {
        const session = await provider.readSession(summary.id);
        const figures = (of: Session) => ({
          id: of.id,
          costAiCredits: of.costAiCredits,
          turnCount: of.turnCount,
          model: of.model,
          usageDataAvailable: of.usageDataAvailable,
        });
        expect(session).not.toBeNull();
        expect(figures(summary)).toEqual(figures(session!));
      }
    });

    it("readSession returns null for an unknown id, predictably rather than throwing", async () => {
      const provider = fixture.buildAvailableProvider();

      await expect(
        provider.readSession(fixture.unknownSessionId),
      ).resolves.toBeNull();
    });

    it("checkAvailability reports available: true when the source is present", async () => {
      const provider = fixture.buildAvailableProvider();

      await expect(provider.checkAvailability()).resolves.toEqual({
        available: true,
      });
    });

    it("checkAvailability reflects a missing/misconfigured source", async () => {
      const provider = fixture.buildUnavailableProvider();

      const availability = await provider.checkAvailability();

      expect(availability.available).toBe(false);
      expect(availability.unavailableReason).toBeTruthy();
    });

    it("readTurnDetail returns null for an unknown session id", async () => {
      const provider = fixture.buildAvailableProvider();

      await expect(
        provider.readTurnDetail(fixture.unknownSessionId, 0),
      ).resolves.toBeNull();
    });

    it("readTurnDetail returns null for a turnIndex the session doesn't have", async () => {
      const provider = fixture.buildAvailableProvider();

      await expect(
        provider.readTurnDetail(fixture.knownSessionId, 999_999),
      ).resolves.toBeNull();
    });

    const { turnIndexWithRoundTrip } = fixture;
    if (turnIndexWithRoundTrip === null) {
      it("readTurnDetail returns a non-null detail with no rounds for an existing turn of a source without round-trip data", async () => {
        const provider = fixture.buildAvailableProvider();

        // unavailableReason may say why the rounds are unknown (e.g. an Agent
        // Host session without its Copilot CLI event log).
        await expect(provider.readTurnDetail(fixture.knownSessionId, 0)).resolves.toMatchObject({
          turnIndex: 0,
          userMessage: [],
          rounds: [],
        });
      });
    } else {
      it("readTurnDetail returns non-empty rounds for a turn with captured round-trip data", async () => {
        const provider = fixture.buildAvailableProvider();

        const detail = await provider.readTurnDetail(fixture.knownSessionId, turnIndexWithRoundTrip);

        expect(detail).not.toBeNull();
        expect(detail!.turnIndex).toBe(turnIndexWithRoundTrip);
        expect(detail!.rounds.length).toBeGreaterThan(0);
        expect(detail!.rounds.every((round) => round.usage !== undefined)).toBe(true);
      });
    }

    // Ledger v2 task 6.3: for each figure, when every round knows it the
    // rounds plus the usage outside them sum exactly to the turn's own
    // figure; otherwise the known rounds stay within it.
    it("readTurnDetail gives every round its usage, and the rounds sum to each turn's own figures", async () => {
      await expectProviderRoundUsageToSumToTurns(fixture.buildAvailableProvider());
    });
  });
}
