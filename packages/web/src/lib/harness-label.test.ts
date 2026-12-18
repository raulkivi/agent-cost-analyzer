// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { HARNESS_LABELS, onlyHarnessTag } from "./harness-label.js";

describe("onlyHarnessTag", () => {
  it("names the one harness a scenario is limited to, with an explanatory title", () => {
    expect(onlyHarnessTag({ onlyHarness: "claude-code" })).toEqual({
      text: "Claude Code",
      title: "Applies to Claude Code only",
    });
  });

  it("gives nothing for a scenario that applies to several harnesses", () => {
    expect(onlyHarnessTag({})).toBeUndefined();
  });

  it("has a display name for every harness", () => {
    expect(Object.keys(HARNESS_LABELS).sort()).toEqual(["claude-code", "copilot-agent-host", "vscode-local"]);
  });
});
