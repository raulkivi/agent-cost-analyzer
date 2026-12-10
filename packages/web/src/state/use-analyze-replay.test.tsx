// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { makeReplay } from "../test-support/replay-fixture.js";
import { useAnalyzeReplay, type AnalyzeReplaySession, type ReplayViewOptions } from "./use-analyze-replay.js";

const claude: AnalyzeReplaySession = { id: "s1", providerId: "claude-code" };
const OFF: ReplayViewOptions = { model: null, pricing: "session-channel", compareOpen: false };

// The caller owns the options (the route, in the app): the hook shows what it
// is given and reports what the person chose.
function setup(session: AnalyzeReplaySession | null, options: ReplayViewOptions = OFF, enabled = true) {
  const load = vi.fn().mockResolvedValue(makeReplay());
  const onOptionsChange = vi.fn();
  const hook = renderHook((props: { session: AnalyzeReplaySession | null; options: ReplayViewOptions; enabled: boolean }) => useAnalyzeReplay({ ...props, onOptionsChange, load }), {
    initialProps: { session, options, enabled },
  });
  return { ...hook, load, onOptionsChange };
}

describe("useAnalyzeReplay (step 14.7, controlled in task 3.6)", () => {
  it("replays the model it is given, and shows Off again when the model goes", async () => {
    const { result, load, rerender } = setup(claude, { ...OFF, model: "claude-sonnet-5.5" });
    await waitFor(() => expect(result.current.replay).toBeDefined());
    expect(load).toHaveBeenCalledWith("s1", { model: "claude-sonnet-5.5", provider: "claude-code" }, expect.any(AbortSignal));

    rerender({ session: claude, options: OFF, enabled: true });

    expect(result.current.replay).toBeUndefined();
    expect(result.current.load.status).toBe("idle");
  });

  it("reports the person's choices instead of keeping them", () => {
    const { result, onOptionsChange } = setup(claude);

    act(() => result.current.setModel("claude-sonnet-5.5"));
    act(() => result.current.setPricing("copilot"));
    act(() => result.current.setCompareOpen(true));

    expect(onOptionsChange.mock.calls).toEqual([[{ model: "claude-sonnet-5.5" }], [{ pricing: "copilot" }], [{ compareOpen: true }]]);
    expect(result.current.model).toBeNull();
    expect(result.current.compareOpen).toBe(false);
  });

  it("shares one pricing between the strip, the panel and Compare models", async () => {
    const { result, load } = setup(claude, { model: "claude-sonnet-5.5", pricing: "copilot", compareOpen: false });

    expect(result.current.pricing).toBe("copilot");
    await waitFor(() => expect(load).toHaveBeenLastCalledWith("s1", { model: "claude-sonnet-5.5", pricing: "copilot", provider: "claude-code" }, expect.any(AbortSignal)));
  });

  it("keeps the summary panel itself, closed again for another session", () => {
    const { result, rerender } = setup(claude);
    act(() => result.current.setSummaryOpen(true));
    expect(result.current.summaryOpen).toBe(true);

    rerender({ session: { id: "s2", providerId: "claude-code" }, options: OFF, enabled: true });

    expect(result.current.summaryOpen).toBe(false);
  });

  it("asks for nothing when the product has no session replay, or the provider can't replay", () => {
    const off = setup(claude, { ...OFF, model: "claude-sonnet-5.5" }, false);
    expect(off.load).not.toHaveBeenCalled();

    const pi = setup({ id: "p1", providerId: "pi" }, { ...OFF, model: "claude-sonnet-5.5" });
    expect(pi.result.current.unavailableReason).toBe("This provider's logs can't be replayed yet.");
    expect(pi.load).not.toHaveBeenCalled();
  });
});
