// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadScenarioScripts } from "../../data-sources/learn-scripts/loader.js";
import { loadVendorProfiles } from "../../data-sources/vendor-profiles/loader.js";
import { simulateScenario } from "./simulate-scenario.js";

const profiles = loadVendorProfiles(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../fixtures/vendor-profiles",
  ),
);
const anthropic = profiles.find((p) => p.vendorId === "anthropic")!;
const scripts = loadScenarioScripts();
const byId = (id: string) => scripts.find((s) => s.id === id)!;
const search = byId("mcp-tool-search");
const upfront = byId("mcp-tool-change");
const value = (c: unknown) => (c as { known: true; value: number }).value;
const simulate = (id: string) =>
  simulateScenario(byId(id), {
    profile: anthropic,
    modelId: "claude-sonnet-5.5",
    harness: "claude-code",
    harnessCacheDefaults: true,
  });

describe("mcp-tool-search script", () => {
  it("is offered under the Claude Code harness only", () => {
    expect(search.harnesses).toEqual(["claude-code"]);
    expect(search.sessionKind).toBe("main");
  });

  it("matches mcp-tool-change in prefix and turn sizes, except the on-demand load in turn 4", () => {
    expect(search.staticPrefix).toEqual(upfront.staticPrefix);
    expect(search.steps).toHaveLength(upfront.steps.length);
    search.steps.forEach((step, i) => {
      const other = upfront.steps[i]!;
      expect(step.newContent).toEqual(
        i === 3
          ? { ...other.newContent, toolResultTokens: 700 }
          : other.newContent,
      );
    });
  });

  it("changes the tools only in turn 3, as a deferred event", () => {
    expect(search.steps[2]!.events).toEqual([{ type: "tools-deferred" }]);
    expect(upfront.steps[2]!.events[0]!.type).toBe("tools-changed");
    expect(
      search.steps.filter((s, i) => i !== 2).flatMap((s) => s.events),
    ).toEqual([]);
  });
});

describe("mcp-tool-search simulated on Anthropic with Claude Code", () => {
  const withSearch = simulate("mcp-tool-search").turns;
  const withoutSearch = simulate("mcp-tool-change").turns;

  it("reads the whole previous cache in turn 3, tagged as a tool change", () => {
    const [, t2, t3] = withSearch;
    expect(value(t3!.usage.cacheRead)).toBe(
      value(t2!.usage.cacheRead) + value(t2!.usage.cacheWrite),
    );
    expect(t3!.simulation?.cacheOutcome).toBe("hit");
    expect(t3!.triggeredEvent).toBe("tool-change");
  });

  it("leaves the tools layer alone: usage equals the same script without the event", () => {
    const plain = simulateScenario(
      {
        ...search,
        steps: search.steps.map((step) => ({ ...step, events: [] })),
      },
      {
        profile: anthropic,
        modelId: "claude-sonnet-5.5",
        harness: "claude-code",
        harnessCacheDefaults: true,
      },
    ).turns;
    expect(withSearch.map((t) => t.usage)).toEqual(plain.map((t) => t.usage));
  });

  it("while the upfront-loading scenario reads nothing in turn 3", () => {
    expect(value(withoutSearch[2]!.usage.cacheRead)).toBe(0);
  });
});
