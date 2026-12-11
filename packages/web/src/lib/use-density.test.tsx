// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { DENSITY_STORAGE_KEY } from "./density.js";
import { useDensity } from "./use-density.js";

beforeEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.density;
});

describe("useDensity", () => {
  it("starts on dense and applies it", () => {
    const { result } = renderHook(() => useDensity());
    expect(result.current.preference).toBe("dense");
    expect(document.documentElement.dataset.density).toBe("dense");
  });

  it("switching applies immediately and persists", () => {
    const { result } = renderHook(() => useDensity());
    act(() => result.current.setPreference("comfortable"));
    expect(document.documentElement.dataset.density).toBe("comfortable");
    expect(window.localStorage.getItem(DENSITY_STORAGE_KEY)).toBe("comfortable");
  });

  it("reads the stored preference on mount", () => {
    window.localStorage.setItem(DENSITY_STORAGE_KEY, "comfortable");
    const { result } = renderHook(() => useDensity());
    expect(result.current.preference).toBe("comfortable");
    expect(document.documentElement.dataset.density).toBe("comfortable");
  });

  it("does nothing when disabled (VS Code webview, MCP Apps)", () => {
    window.localStorage.setItem(DENSITY_STORAGE_KEY, "comfortable");
    renderHook(() => useDensity(false));
    expect(document.documentElement.dataset.density).toBeUndefined();
  });
});
