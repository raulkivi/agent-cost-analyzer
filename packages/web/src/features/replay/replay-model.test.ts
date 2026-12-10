// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { parseRoute } from "../../routes/route.js";
import { REPLAY_PROFILES } from "../../test-support/replay-fixture.js";
import { makeReplay } from "../../test-support/replay-fixture.js";
import { offeredReplayModels, replayOptionsOf, replayVendorName, withReplayOptions, withoutReplayOptions } from "./replay-model.js";

describe("replayOptionsOf", () => {
  it("reads the options of a session route", () => {
    expect(replayOptionsOf(parseRoute("#/analyze/session/s1?replay=m&channel=api&compare=1"))).toEqual({ model: "m", channel: "api", compare: true });
  });

  it("reads the defaults from any other route", () => {
    expect(replayOptionsOf(parseRoute("#/analyze/rollup"))).toEqual({ channel: "session-channel", compare: false });
    expect(replayOptionsOf(parseRoute("#/learn/scenario/clear"))).toEqual({ channel: "session-channel", compare: false });
  });
});

describe("withReplayOptions", () => {
  it("changes only the replay options of a session route, and leaves the model out when it is null", () => {
    const route = parseRoute("#/analyze/session/s1/turn/2?provider=pi-agent&replay=m&compare=1");

    expect(withReplayOptions(route, { model: null })).toStrictEqual(parseRoute("#/analyze/session/s1/turn/2?provider=pi-agent&compare=1"));
    expect(withReplayOptions(route, { channel: "copilot" })).toStrictEqual(parseRoute("#/analyze/session/s1/turn/2?provider=pi-agent&replay=m&channel=copilot&compare=1"));
    expect(withReplayOptions(route, { model: "n", compare: false })).toStrictEqual(parseRoute("#/analyze/session/s1/turn/2?provider=pi-agent&replay=n"));
  });

  it("returns any other route as it is", () => {
    const route = parseRoute("#/analyze/rollup");

    expect(withReplayOptions(route, { model: "m" })).toBe(route);
  });
});

describe("withoutReplayOptions", () => {
  it("drops the model, the channel and the toggle", () => {
    expect(withoutReplayOptions(parseRoute("#/analyze/session/s1?replay=m&channel=api&compare=1"))).toStrictEqual(parseRoute("#/analyze/session/s1"));
  });
});

describe("offeredReplayModels", () => {
  it("lists the models the profiles simulate, not the ones they only list", () => {
    const offered = offeredReplayModels(REPLAY_PROFILES);

    expect(offered.has("claude-sonnet-5.5")).toBe(true);
    expect(offered.has("gpt-6.1-sol")).toBe(true);
    expect(offered.has("kimi-k3")).toBe(false);
    expect(offered.has("nope")).toBe(false);
  });
});

describe("replayVendorName", () => {
  it("is the profile's display name, else the vendor id", () => {
    expect(replayVendorName(makeReplay(), REPLAY_PROFILES)).toBe("Anthropic");
    expect(replayVendorName(makeReplay(), [])).toBe("anthropic");
  });
});
