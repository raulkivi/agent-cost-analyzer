// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  sessionSchema,
  type ScenarioScript,
  type ScriptEvent,
  type VendorProfile,
} from "@agent-cost-analyzer/domain";
import { loadVendorProfiles } from "../../data-sources/vendor-profiles/loader.js";
import { simulateScenario } from "./simulate-scenario.js";

const dir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../fixtures/vendor-profiles",
);
const profiles = loadVendorProfiles(dir);
const profile = (id: string): VendorProfile =>
  profiles.find((p) => p.vendorId === id)!;
const anthropic = profile("anthropic");
const xai = profile("xai");

function step(
  index: number,
  events: ScriptEvent[] = [],
  extra: Partial<ScenarioScript["steps"][number]> = {},
): ScenarioScript["steps"][number] {
  return {
    index,
    userMessage: `u${index}`,
    assistantResponse: `a${index}`,
    toolCalls: [],
    explanation: `e${index}`,
    newContent: {
      userTokens: 200,
      toolResultTokens: 300,
      reasoningTokens: 0,
      outputTokens: 100,
    },
    events,
    ...extra,
  };
}
const script = (
  steps: ScenarioScript["steps"],
  extra: Partial<ScenarioScript> = {},
): ScenarioScript => ({
  id: "t",
  title: "T",
  category: "C",
  harnesses: ["claude-code"],
  sessionKind: "main",
  staticPrefix: { toolsTokens: 3000, systemTokens: 1000 },
  steps,
  ...extra,
});
const run = (s: ScenarioScript, p = anthropic, modelId = "claude-sonnet-5.5") =>
  simulateScenario(s, { profile: p, modelId, harness: "claude-code", harnessCacheDefaults: false });
const known = (c: unknown) => (c as { known: true; value: number }).value;

describe("simulateScenario", () => {
  it("produces a schema-valid learn Session with one turn per step", () => {
    const session = run(script([step(1), step(2), step(3)]));
    expect(() => sessionSchema.parse(session)).not.toThrow();
    expect(session).toMatchObject({ id: "t", mode: "learn", turnCount: 3 });
  });

  it("names the harness a scenario is limited to, and nothing when it applies to several", () => {
    expect(run(script([step(1)])).onlyHarness).toBe("claude-code");
    const several = script([step(1)], { harnesses: ["vscode-local", "claude-code"] });
    expect(run(several).onlyHarness).toBeUndefined();
  });

  it("S2: a first turn writes its whole prompt, later turns read the prefix", () => {
    const [t1, t2] = run(script([step(1), step(2)])).turns;
    expect(known(t1!.usage.cacheWrite)).toBe(4500);
    expect(known(t1!.usage.cacheRead)).toBe(0);
    expect(known(t2!.usage.cacheRead)).toBe(4500);
    // step 2 adds the previous output (100) plus its own 500 new tokens
    expect(known(t2!.usage.cacheWrite)).toBe(600);
    expect(t2!.simulation?.cacheOutcome).toBe("hit");
  });

  it("prices turns with the chosen model's real prices", () => {
    const [t1] = run(script([step(1)])).turns;
    // 4500 written at 2.5/M + 100 output at 10/M = $0.01225 = 1.225 credits
    expect(known(t1!.usage.costAiCredits)).toBeCloseTo(1.225, 6);
  });

  it("S8: an image invalidates from messages and is converted from pixels", () => {
    const images = [{ width: 280, height: 280 }];
    const s = script([
      step(1),
      step(2, [{ type: "image-added" }], {
        newContent: {
          userTokens: 200,
          toolResultTokens: 0,
          reasoningTokens: 0,
          outputTokens: 100,
          images,
        },
      }),
    ]);
    const t2 = run(s).turns[1]!;
    expect(known(t2.usage.vision)).toBe(100); // ceil(280/28)^2
    expect(known(t2.usage.cacheRead)).toBe(4000); // tools + system
    expect(t2.simulation).toMatchObject({
      cacheOutcome: "partial",
      invalidatedFrom: "messages",
      confidence: "documented",
    });
    expect(t2.triggeredEvent).toBe("image-change");
  });

  it("S10: a tools change invalidates everything", () => {
    const t2 = run(
      script([step(1), step(2, [{ type: "tools-changed", deltaTokens: 500 }])]),
    ).turns[1]!;
    expect(known(t2.usage.cacheRead)).toBe(0);
    expect(t2.simulation?.cacheOutcome).toBe("miss");
  });

  it("deferred tools keep the cache: a hit, tool-change tag, tools layer unchanged", () => {
    const [, t2, t3] = run(
      script([step(1), step(2), step(3, [{ type: "tools-deferred" }])]),
    ).turns;
    expect(known(t3!.usage.cacheRead)).toBe(
      known(t2!.usage.cacheRead) + known(t2!.usage.cacheWrite),
    );
    expect(t3!.simulation?.cacheOutcome).toBe("hit");
    expect(t3!.simulation?.invalidatedFrom).toBeUndefined();
    expect(t3!.triggeredEvent).toBe("tool-change");
  });

  it("S12: switching to the cheaper sibling starts an empty cache at its price", () => {
    const session = run(
      script([step(1), step(2, [{ type: "model-switch", toRole: "cheaper" }])]),
    );
    const t2 = session.turns[1]!;
    expect(t2.usage.model).toBe("claude-haiku-5.5");
    expect(known(t2.usage.cacheRead)).toBe(0);
    expect(t2.triggeredEvent).toBe("model-switch");
  });

  it("cheaperModelId sets the model the cheaper role uses, over the curated sibling", () => {
    const s = script([step(1), step(2, [{ type: "model-switch", toRole: "cheaper" }])]);
    const session = simulateScenario(s, {
      profile: anthropic,
      modelId: "claude-opus-5.5",
      cheaperModelId: "claude-haiku-4.5",
      harness: "claude-code",
      harnessCacheDefaults: false,
    });
    expect(session.model).toBe("claude-opus-5.5");
    expect(session.turns[1]!.usage.model).toBe("claude-haiku-4.5");
  });

  it("cheaperModelId lets a model with no curated sibling switch", () => {
    const s = script([step(1), step(2, [{ type: "model-switch", toRole: "cheaper" }])]);
    const session = simulateScenario(s, {
      profile: anthropic,
      modelId: "claude-haiku-4.5",
      cheaperModelId: "claude-opus-5.5",
      harness: "claude-code",
      harnessCacheDefaults: false,
    });
    expect(session.turns[1]!.usage.model).toBe("claude-opus-5.5");
  });

  it("reports the 1-hour writes inside cacheWrite as extendedCacheWrite", () => {
    const s = script([step(1, [{ type: "extended-ttl" }]), step(2)]);
    const [t1, t2] = run(s).turns;
    expect(known(t1!.usage.cacheWrite)).toBe(4500);
    expect(t1!.usage.extendedCacheWrite).toEqual({ known: true, value: 4500 });
    expect(t2!.usage.extendedCacheWrite).toEqual({ known: true, value: 600 });
  });

  it("reports extendedCacheWrite 0 when nothing is written with the 1-hour lifetime", () => {
    const [t1] = run(script([step(1)])).turns;
    expect(t1!.usage.extendedCacheWrite).toEqual({ known: true, value: 0 });
  });

  it("leaves extendedCacheWrite out when the turn's counts are unknown", () => {
    const s = script([step(1), step(2, [{ type: "image-added" }])]);
    const [, t2] = run(s, xai, "grok-4.7").turns;
    expect(t2!.usage.cacheWrite.known).toBe(false);
    expect(t2!.usage.extendedCacheWrite).toBeUndefined();
  });

  it("cheaperModelId must be in the profile", () => {
    expect(() =>
      simulateScenario(script([step(1)]), {
        profile: anthropic,
        modelId: "claude-opus-5.5",
        cheaperModelId: "gpt-nope",
        harness: "claude-code",
      }),
    ).toThrow(/Model "gpt-nope" is not in the anthropic profile/);
  });

  it("S13: compaction reads the warm prefix, then the summary restarts messages", () => {
    const s = script([
      step(1),
      step(2, [{ type: "compaction", summaryTokens: 400 }]),
      step(3),
    ]);
    const [, t2, t3] = run(s).turns;
    expect(t2!.simulation?.cacheOutcome).toBe("hit");
    expect(known(t3!.usage.cacheRead)).toBe(4000); // tools + system only
    expect(t3!.simulation?.invalidatedFrom).toBe("messages");
  });

  it("S14: clear drops messages but tools and system still hit", () => {
    const s = script([step(1), step(2), step(3, [{ type: "clear" }])]);
    const t3 = run(s).turns[2]!;
    expect(known(t3.usage.cacheRead)).toBe(4000);
    expect(known(t3.usage.cacheWrite)).toBe(500);
  });

  it("S15: rewind reuses the prefix up to the chosen step", () => {
    const s = script([
      step(1),
      step(2),
      step(3),
      step(4, [{ type: "rewind", toStep: 2 }]),
    ]);
    const t4 = run(s).turns[3]!;
    // after step 2: tools+system 4000 + (500+100) + (500+100) = 5200 cached
    expect(known(t4.usage.cacheRead)).toBe(5200);
    expect(known(t4.usage.cacheWrite)).toBe(500);
    expect(t4.simulation?.cacheOutcome).toBe("partial");
  });

  it("rejects a rewind or fork that points at a step not yet played", () => {
    expect(() =>
      run(
        script([
          step(1),
          step(2, [{ type: "fork", branch: "A", fromStep: 2 }]),
        ]),
      ),
    ).toThrow(/fromStep/);
    expect(() =>
      run(script([step(1), step(2, [{ type: "rewind", toStep: 5 }])])),
    ).toThrow(/toStep/);
  });

  it("S4: idle time past the TTL makes the next turn a miss (cache-expiry)", () => {
    const t2 = run(script([step(1), step(2, [], { idleMinutesBefore: 6 })]))
      .turns[1]!;
    expect(known(t2.usage.cacheRead)).toBe(0);
    expect(t2.simulation?.cacheOutcome).toBe("miss");
    expect(t2.triggeredEvent).toBe("cache-expiry");
  });

  it("S5: extended-ttl writes cost more and survive a long idle", () => {
    const s = script([
      step(1, [{ type: "extended-ttl" }]),
      step(2, [], { idleMinutesBefore: 30 }),
    ]);
    const [t1, t2] = run(s).turns;
    // 4500 at the 4.0/M extended write rate + 100 output at 10/M
    expect(known(t1!.usage.costAiCredits)).toBeCloseTo(1.9, 6);
    expect(t2!.simulation?.cacheOutcome).toBe("hit");
  });

  it("an unknown rule makes the turn's cache fields and cost unavailable, not zero", () => {
    const s = script([step(1), step(2, [{ type: "image-added" }])]);
    const t2 = run(s, xai, "grok-4.7").turns[1]!;
    expect(t2.simulation).toMatchObject({
      cacheOutcome: "unknown",
      confidence: "unknown",
      sourceIds: [],
    });
    expect(t2.usage.cacheRead.known).toBe(false);
    expect(t2.usage.cacheWrite.known).toBe(false);
    expect(t2.usage.costAiCredits.known).toBe(false);
  });

  describe("Google (Gemini 4 prompt order)", () => {
    // Turn 2 adds more than Gemini 4's 2,050-token trailing window, so the
    // whole of turn 1 is readable and only the invalidation limits the read.
    const longTurn = {
      newContent: {
        userTokens: 200,
        toolResultTokens: 2500,
        reasoningTokens: 0,
        outputTokens: 100,
      },
    };
    const runGoogle = (events: ScriptEvent[]) =>
      simulateScenario(
        script([step(1), step(2, events, longTurn)], {
          harnesses: ["vscode-local"],
        }),
        {
          profile: profile("google"),
          modelId: "gemini-4-carbon",
          harness: "vscode-local",
        },
      ).turns[1]!;

    it("a thinking change misses the whole prefix", () => {
      const t2 = runGoogle([{ type: "thinking-changed", enabled: true }]);
      expect(known(t2.usage.cacheRead)).toBe(0);
      expect(t2.simulation).toMatchObject({
        cacheOutcome: "miss",
        invalidatedFrom: "tools",
        confidence: "documented",
      });
    });

    it("a system change keeps the tools layer cached", () => {
      const t2 = runGoogle([
        { type: "system-changed", deltaTokens: 10, cause: "edit" },
      ]);
      expect(known(t2.usage.cacheRead)).toBe(3000); // tools only
      expect(t2.simulation).toMatchObject({
        cacheOutcome: "partial",
        invalidatedFrom: "system",
      });
    });
  });

  // A best-effort vendor with Gemini 4's documented minimum and trailing
  // window (S17), on xAI's prices so only the caching kind differs.
  describe("best-effort minimum and trailing window", () => {
    const windowed: VendorProfile = {
      ...xai,
      caching: {
        kind: "best-effort",
        note: "n",
        minCacheableTokens: 4096,
        trailingRecomputeTokens: 2050,
      },
    };
    const runOn = (p: VendorProfile, s: ScenarioScript) =>
      simulateScenario(s, {
        profile: p,
        modelId: "grok-4.7",
        harness: "claude-code",
      });

    it("S17: a short follow-up reads the previous prompt less the window", () => {
      // Turn 1: 4,500. Turn 2: 4,500 + 100 output + 500 new = 5,100.
      const t2 = runOn(windowed, script([step(1), step(2)])).turns[1]!;
      expect(known(t2.usage.cacheRead)).toBe(2450);
      expect(known(t2.usage.uncachedInput)).toBe(2650);
      expect(known(t2.usage.cacheWrite)).toBe(0);
      expect(t2.simulation?.cacheOutcome).toBe("hit");
    });

    it("S17: a turn below the minimum is a miss, not a cache expiry", () => {
      const small = script([step(1), step(2)], {
        staticPrefix: { toolsTokens: 1000, systemTokens: 1000 },
      });
      const t2 = runOn(windowed, small).turns[1]!;
      expect(known(t2.usage.cacheRead)).toBe(0);
      expect(known(t2.usage.uncachedInput)).toBe(3100);
      expect(t2.simulation?.cacheOutcome).toBe("miss");
      expect(t2.triggeredEvent).toBeUndefined();
      expect(t2.simulation?.note).toBe(
        "On Grok 4.7: cache miss, the 3,100-token prompt is below the 4,096-token caching minimum.",
      );
    });

    it("S17: the first turn above the minimum after short ones is a miss, not an expiry", () => {
      const s = script(
        [
          step(1),
          step(2, [], {
            newContent: {
              userTokens: 200,
              toolResultTokens: 3000,
              reasoningTokens: 0,
              outputTokens: 100,
            },
          }),
        ],
        { staticPrefix: { toolsTokens: 1000, systemTokens: 1000 } },
      );
      const t2 = runOn(windowed, s).turns[1]!;
      expect(t2.simulation?.cacheOutcome).toBe("miss");
      expect(t2.triggeredEvent).toBeUndefined();
    });

    it("S17: an idle lapse is still a cache expiry", () => {
      const s = script([step(1), step(2, [], { idleMinutesBefore: 6 })]);
      const t2 = runOn(windowed, s).turns[1]!;
      expect(known(t2.usage.cacheRead)).toBe(0);
      expect(t2.triggeredEvent).toBe("cache-expiry");
    });

    it("S17: without the fields (xAI) the same turn reads the whole previous prompt", () => {
      const t2 = runOn(xai, script([step(1), step(2)])).turns[1]!;
      expect(known(t2.usage.cacheRead)).toBe(4500);
      expect(known(t2.usage.uncachedInput)).toBe(600);
    });
  });

  it("a session with an unknown turn has an unavailable total", () => {
    const s = script([step(1), step(2, [{ type: "image-added" }])]);
    expect(run(s, xai, "grok-4.7").costAiCredits.known).toBe(false);
  });

  it("uses the harness-specific text when the script has it", () => {
    const s = script([step(1)], {
      harnesses: ["claude-code", "vscode-local"],
      textByHarness: {
        "vscode-local": { title: "VS Code title", explanations: ["vs e1"] },
      },
    });
    const session = simulateScenario(s, {
      profile: anthropic,
      modelId: "claude-sonnet-5.5",
      harness: "vscode-local",
    });
    expect(session.title).toBe("VS Code title");
    expect(session.turns[0]!.explanation).toBe("vs e1");
  });

  it("rejects a harness the script does not apply to", () => {
    expect(() =>
      simulateScenario(script([step(1)]), {
        profile: anthropic,
        modelId: "claude-sonnet-5.5",
        harness: "vscode-local",
      }),
    ).toThrow(/harness/);
  });

  describe("cache lifetime by harness (step 13.5a: Claude Code keeps its cache for an hour)", () => {
    const withBreak = (minutes: number, extra: Partial<ScenarioScript> = {}) =>
      script([step(1), step(2, [], { idleMinutesBefore: minutes })], {
        harnesses: ["claude-code", "vscode-local"],
        ...extra,
      });
    const outcomeAfterBreak = (s: ScenarioScript, harness: "claude-code" | "vscode-local", more = {}) =>
      simulateScenario(s, { profile: anthropic, modelId: "claude-sonnet-5.5", harness, ...more }).turns[1]!
        .simulation?.cacheOutcome;

    it("survives a 30-minute break on the Claude Code harness", () => {
      expect(outcomeAfterBreak(withBreak(30), "claude-code")).toBe("hit");
    });

    it("still lapses after more than an hour on the Claude Code harness", () => {
      expect(outcomeAfterBreak(withBreak(70), "claude-code")).toBe("miss");
    });

    it("keeps the 5-minute default on the Copilot harness", () => {
      expect(outcomeAfterBreak(withBreak(30), "vscode-local")).toBe("miss");
    });

    it("can be turned off, for docs that teach the vendor's default lifetime", () => {
      expect(outcomeAfterBreak(withBreak(30), "claude-code", { harnessCacheDefaults: false })).toBe("miss");
    });

    it("charges the 1-hour write rate on the Claude Code harness", () => {
      const cost = (harness: "claude-code" | "vscode-local") =>
        (simulateScenario(withBreak(1), { profile: anthropic, modelId: "claude-sonnet-5.5", harness }).turns[0]!.usage
          .costAiCredits as { value: number }).value;
      // 4500 written: 2.5/M for 5 minutes, 4.0/M for an hour (output is the same).
      expect(cost("claude-code") - cost("vscode-local")).toBeCloseTo((4500 * (4.0 - 2.5)) / 1e6 / 0.01, 6);
    });

    it("lets a script give a harness its own break length", () => {
      const s = withBreak(6, {
        textByHarness: { "claude-code": { idleMinutes: [null, 70] } },
      });
      expect(outcomeAfterBreak(s, "claude-code")).toBe("miss");
      expect(outcomeAfterBreak(s, "vscode-local")).toBe("miss");
      // 6 minutes lapses the 5-minute cache but not Claude Code's hour:
      expect(outcomeAfterBreak(withBreak(6), "claude-code")).toBe("hit");
    });
  });
});
