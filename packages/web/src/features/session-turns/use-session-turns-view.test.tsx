// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ALL_TURN_COLUMNS } from "../../lib/turn-columns.js";
import { memoryViewStateStorage } from "../../state/view-state-storage.js";
import { useSessionTurnsView } from "./use-session-turns-view.js";

describe("useSessionTurnsView", () => {
  it("starts with every column when none is stored, and the details drawer closed", () => {
    const { result } = renderHook(() => useSessionTurnsView(memoryViewStateStorage()));

    expect(result.current.columns).toEqual(ALL_TURN_COLUMNS);
    expect(result.current.detailsOpen).toBe(false);
  });

  it("starts with the stored columns", () => {
    const storage = memoryViewStateStorage();
    storage.set("turnColumns", ["turn", "aiCredits", "replayCost"]);

    const { result } = renderHook(() => useSessionTurnsView(storage));

    expect(result.current.columns).toEqual(["turn", "aiCredits", "replayCost"]);
  });

  it("ignores a stored value that is not a column list", () => {
    const storage = memoryViewStateStorage();
    storage.set("turnColumns", "everything");

    const { result } = renderHook(() => useSessionTurnsView(storage));

    expect(result.current.columns).toEqual(ALL_TURN_COLUMNS);
  });

  it("keeps the chosen columns between visits", () => {
    const storage = memoryViewStateStorage();
    const { result } = renderHook(() => useSessionTurnsView(storage));

    act(() => result.current.setColumns(["turn", "model", "replayCost"]));

    expect(result.current.columns).toEqual(["turn", "model", "replayCost"]);
    expect(storage.get("turnColumns")).toEqual(["turn", "model", "replayCost"]);
    expect(renderHook(() => useSessionTurnsView(storage)).result.current.columns).toEqual(["turn", "model", "replayCost"]);
  });

  it("opens, toggles and closes the details drawer", () => {
    const { result } = renderHook(() => useSessionTurnsView(memoryViewStateStorage()));

    act(() => result.current.openDetails());
    expect(result.current.detailsOpen).toBe(true);
    act(() => result.current.toggleDetails());
    expect(result.current.detailsOpen).toBe(false);
    act(() => result.current.toggleDetails());
    act(() => result.current.closeDetails());
    expect(result.current.detailsOpen).toBe(false);
  });
});
