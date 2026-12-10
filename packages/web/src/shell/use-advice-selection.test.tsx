// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { adviceSessionsOf, useAdviceSelection } from "./use-advice-selection.js";

const one = { id: "one", turns: [] } as unknown as Session;
const two = { id: "two", turns: [] } as unknown as Session;
const three = { id: "three", turns: [] } as unknown as Session;

describe("useAdviceSelection", () => {
  it("starts with nothing selected and the dialog closed", () => {
    const { result } = renderHook(() => useAdviceSelection());
    expect([...result.current.selected]).toEqual([]);
    expect(result.current.dialogOpen).toBe(false);
  });

  it("toggles a session in and out of the selection", () => {
    const { result } = renderHook(() => useAdviceSelection());
    act(() => result.current.toggle(one));
    act(() => result.current.toggle(two));
    expect([...result.current.selected]).toEqual(["one", "two"]);
    act(() => result.current.toggle(one));
    expect([...result.current.selected]).toEqual(["two"]);
  });

  it("exports one session: it alone is selected and the dialog opens", () => {
    const { result } = renderHook(() => useAdviceSelection());
    act(() => result.current.toggle(one));
    act(() => result.current.exportOne("two"));
    expect([...result.current.selected]).toEqual(["two"]);
    expect(result.current.dialogOpen).toBe(true);
  });

  it("opens and closes the dialog without touching the selection", () => {
    const { result } = renderHook(() => useAdviceSelection());
    act(() => result.current.toggle(one));
    act(() => result.current.openDialog());
    expect(result.current.dialogOpen).toBe(true);
    act(() => result.current.closeDialog());
    expect(result.current.dialogOpen).toBe(false);
    expect([...result.current.selected]).toEqual(["one"]);
  });

  it("clears the selection and closes the dialog, as a change of mode does", () => {
    const { result } = renderHook(() => useAdviceSelection());
    act(() => result.current.toggle(one));
    act(() => result.current.openDialog());
    act(() => result.current.clear());
    expect([...result.current.selected]).toEqual([]);
    expect(result.current.dialogOpen).toBe(false);
  });
});

describe("adviceSessionsOf", () => {
  it("takes the selected sessions in the list's order", () => {
    expect(adviceSessionsOf([one, two, three], new Set(["three", "one"]), null)).toEqual([one, three]);
  });

  it("uses the fully loaded open session in place of its list summary", () => {
    const loaded = { ...two, turns: [{ index: 0 }] } as unknown as Session;
    const picked = adviceSessionsOf([one, two], new Set(["one", "two"]), loaded);
    expect(picked[0]).toBe(one);
    expect(picked[1]).toBe(loaded);
  });

  it("leaves out a selected id the list no longer has", () => {
    expect(adviceSessionsOf([one], new Set(["gone"]), null)).toEqual([]);
  });
});
