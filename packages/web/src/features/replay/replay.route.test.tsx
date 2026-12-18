// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Task 3.6: the replay model, price channel and Compare models toggle live in
// the route (route-grammar.md §2, §4.2, §7, §8). The feature alone over an
// in-memory route and transport.
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { comparison, full } from "../../test-support/replay-expectations.js";
import { makeReplay, REPLAY_PROFILES } from "../../test-support/replay-fixture.js";
import { ReplayInTurns } from "../../test-support/replay-shell.js";
import { renderFeature } from "../../test-support/feature-harness.js";

const piSession: Session = { ...full, providerId: "pi" };

function mount(hash: string, { session = full, enabled = true, profiles = REPLAY_PROFILES } = {}) {
  return renderFeature((open) => <ReplayInTurns open={open} profiles={profiles} enabled={enabled} />, {
    hash,
    answers: {
      getSession: session,
      getSessionReplay: (params: unknown) => makeReplay({ model: (params as { model: string }).model }),
      compareSessionReplay: comparison,
    },
  });
}

const replayCalls = (calls: { method: string; params: unknown }[]) => calls.filter((call) => call.method === "getSessionReplay").map((call) => call.params);
const BASE = "#/analyze/session/s1?provider=claude-code";

describe("replay options in the route", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens a route with a model and a channel with that model chosen, and asks for that replay", async () => {
    const { transport } = mount(`${BASE}&replay=claude-sonnet-5.5&channel=copilot`);
    await screen.findByRole("region", { name: "Replay summary" });

    expect(screen.getByLabelText("Replay on")).toHaveValue("claude-sonnet-5.5");
    expect(replayCalls(transport.calls)).toEqual([{ sessionId: "s1", model: "claude-sonnet-5.5", pricing: "copilot", provider: "claude-code" }]);
  });

  it("opens a route with compare=1 on Compare models, with the toggle pressed", async () => {
    mount(`${BASE}&compare=1`);

    await screen.findByRole("table", { name: /Simulated cost of this session/ });
    expect(screen.getByRole("button", { name: "Compare models" })).toHaveAttribute("aria-pressed", "true");
  });

  it("choosing a model replaces the current history entry, and Off removes the parameter", async () => {
    const { source, user } = mount(BASE);
    await user.selectOptions(await screen.findByLabelText("Replay on"), "claude-sonnet-5.5");
    await screen.findByRole("region", { name: "Replay summary" });

    expect(source.entries).toEqual([`${BASE}&replay=claude-sonnet-5.5`]);

    await user.selectOptions(screen.getByLabelText("Replay on"), "");

    expect(source.entries).toEqual([BASE]);
  });

  it("the Compare models toggle replaces the entry with compare=1, and again without it", async () => {
    const { source, user } = mount(BASE);
    const toggle = await screen.findByRole("button", { name: "Compare models" });

    await user.click(toggle);
    expect(source.entries).toEqual([`${BASE}&compare=1`]);

    await user.click(screen.getByRole("button", { name: "Compare models" }));
    expect(source.entries).toEqual([BASE]);
  });

  it("switching the price channel in the summary panel replaces the entry and asks for the new replay", async () => {
    const { source, user, transport } = mount(`${BASE}&replay=claude-sonnet-5.5`);
    await user.click(await screen.findByRole("button", { name: "Replay summary" }));
    const dialog = await screen.findByRole("dialog");

    await user.click(within(dialog).getByRole("radio", { name: "GitHub Copilot" }));

    expect(source.entries).toEqual([`${BASE}&replay=claude-sonnet-5.5&channel=copilot`]);
    await waitFor(() => expect(replayCalls(transport.calls).at(-1)).toEqual({ sessionId: "s1", model: "claude-sonnet-5.5", pricing: "copilot", provider: "claude-code" }));
  });

  it("Back restores the model of the entry before: the view follows the route", async () => {
    const { source } = mount(`${BASE}&replay=claude-sonnet-5.5`);
    await screen.findByRole("region", { name: "Replay summary" });
    act(() => source.push(`${BASE}&replay=claude-haiku-5.5`));
    await waitFor(() => expect(screen.getByLabelText("Replay on")).toHaveValue("claude-haiku-5.5"));

    act(() => source.back());

    await waitFor(() => expect(screen.getByLabelText("Replay on")).toHaveValue("claude-sonnet-5.5"));
  });

  it("uses the defaults for a channel outside its enumeration (§4.1), asking for the session's own channel", async () => {
    const { transport } = mount(`${BASE}&replay=claude-sonnet-5.5&channel=nope`);
    await screen.findByRole("region", { name: "Replay summary" });

    expect(replayCalls(transport.calls)).toEqual([{ sessionId: "s1", model: "claude-sonnet-5.5", provider: "claude-code" }]);
  });

  it("drops replay, channel and compare when no vendor profile offers the model (§4.2), never asking for it", async () => {
    const { source, transport } = mount(`${BASE}&replay=nope&channel=api&compare=1`);

    await waitFor(() => expect(source.current()).toBe(BASE));
    expect(source.length).toBe(1);
    expect(screen.getByLabelText("Replay on")).toHaveValue("");
    expect(replayCalls(transport.calls)).toEqual([]);
  });

  it("drops them for a model the profiles list but cannot simulate", async () => {
    const { source } = mount(`${BASE}&replay=kimi-k3`);

    await waitFor(() => expect(source.current()).toBe(BASE));
  });

  it("keeps the options until the vendor profiles have loaded", async () => {
    const { source, transport } = mount(`${BASE}&replay=claude-sonnet-5.5`, { profiles: [] });
    await screen.findByRole("heading", { name: "Refactor the loader" });

    expect(source.current()).toBe(`${BASE}&replay=claude-sonnet-5.5`);
    expect(replayCalls(transport.calls)).toEqual([]);
  });

  it("drops them when the session's provider cannot be replayed (§4.2), and asks for nothing", async () => {
    const { source, transport } = mount("#/analyze/session/s1?provider=pi&replay=claude-sonnet-5.5&compare=1", { session: piSession });

    await waitFor(() => expect(source.current()).toBe("#/analyze/session/s1?provider=pi"));
    expect(source.length).toBe(1);
    expect(screen.getByLabelText("Replay on")).toBeDisabled();
    expect(replayCalls(transport.calls)).toEqual([]);
  });

  it("leaves the route as it is when the product has no session replay", async () => {
    const { source } = mount(`${BASE}&replay=claude-sonnet-5.5`, { enabled: false });
    await screen.findByRole("heading", { name: "Refactor the loader" });

    expect(screen.queryByLabelText("Replay on")).not.toBeInTheDocument();
    expect(source.current()).toBe(`${BASE}&replay=claude-sonnet-5.5`);
  });

  it("keeps the summary panel out of the route", async () => {
    const { source, user } = mount(`${BASE}&replay=claude-sonnet-5.5`);
    await user.click(await screen.findByRole("button", { name: "Replay summary" }));
    await screen.findByRole("dialog");

    expect(source.current()).toBe(`${BASE}&replay=claude-sonnet-5.5`);
  });
});

// A model GitHub retired from Copilot stays known (a past session on it
// replays) but is no longer a choice for a session priced on Copilot.
describe("replay picker and models GitHub retired from Copilot", () => {
  const retirements = [{ channel: "github-copilot", retiredOn: "2026-12-14" }];
  const profilesWithRetired = REPLAY_PROFILES.map((profile) =>
    profile.vendorId === "anthropic"
      ? { ...profile, models: [...profile.models, { modelId: "claude-fable-5", displayName: "Claude Fable 5", simulated: true, retirements }] }
      : profile,
  );
  const copilotSession: Session = { ...full, providerId: "vscode" };
  const optionsOf = () => screen.getAllByRole("option").map((option) => option.textContent);

  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("leaves a retired model out of a Copilot session's picker", async () => {
    mount("#/analyze/session/s1?provider=vscode", { session: copilotSession, profiles: profilesWithRetired });
    await screen.findByLabelText("Replay on");

    expect(optionsOf()).not.toContain("Claude Fable 5");
    expect(optionsOf()).toContain("claude-sonnet-5.5");
  });

  it("keeps it in a Claude Code session's picker, where the Anthropic API still serves it", async () => {
    mount(BASE, { profiles: profilesWithRetired });
    await screen.findByLabelText("Replay on");

    expect(optionsOf()).toContain("Claude Fable 5");
  });

  it("keeps the session's own retired model, marked as the session's", async () => {
    const own: Session = { ...copilotSession, model: "claude-fable-5" };
    mount("#/analyze/session/s1?provider=vscode", { session: own, profiles: profilesWithRetired });
    await screen.findByLabelText("Replay on");

    expect(optionsOf()).toContain("Claude Fable 5 (this session)");
  });

  it("drops a replay=<retired model> a Copilot session's route names, as for any model not offered", async () => {
    const { source } = mount("#/analyze/session/s1?provider=vscode&replay=claude-fable-5", { session: copilotSession, profiles: profilesWithRetired });
    await screen.findByLabelText("Replay on");

    await waitFor(() => expect(source.entries.at(-1)).not.toContain("replay="));
  });

  it("leaves it out of Compare models' Add model list too, while a Claude Code session still lists it", async () => {
    mount("#/analyze/session/s1?provider=vscode&compare=1", { session: copilotSession, profiles: profilesWithRetired });
    const add = await screen.findByLabelText("Add model");
    expect(within(add).queryByRole("option", { name: "Claude Fable 5" })).toBeNull();
  });

  it("lists it in Compare models' Add model list for a Claude Code session", async () => {
    mount(`${BASE}&compare=1`, { profiles: profilesWithRetired });
    const add = await screen.findByLabelText("Add model");
    expect(within(add).getByRole("option", { name: "Claude Fable 5" })).toBeInTheDocument();
  });
});
