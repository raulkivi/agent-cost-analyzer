// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COLOR_MODE_STORAGE_KEY, PREFERS_MORE_CONTRAST_QUERY } from "./color-mode.js";
import { useColorMode } from "./use-color-mode.js";

type Listener = (event: { matches: boolean }) => void;

let prefersDark = false;
let prefersMoreContrast = false;
let listeners: Set<Listener>;

function notify() {
  for (const listener of listeners) listener({ matches: false });
}

// Either preference changing re-resolves Auto, as the OS does for both.
function setOsDark(value: boolean) {
  prefersDark = value;
  notify();
}

function setOsMoreContrast(value: boolean) {
  prefersMoreContrast = value;
  notify();
}

beforeEach(() => {
  prefersDark = false;
  prefersMoreContrast = false;
  listeners = new Set();
  window.localStorage.clear();
  delete document.documentElement.dataset.colorMode;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query === PREFERS_MORE_CONTRAST_QUERY ? prefersMoreContrast : prefersDark;
    },
    addEventListener: (_: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_: string, listener: Listener) => listeners.delete(listener),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useColorMode", () => {
  it("starts on auto and applies the OS scheme", () => {
    prefersDark = true;
    const { result } = renderHook(() => useColorMode());
    expect(result.current.preference).toBe("auto");
    expect(document.documentElement.dataset.colorMode).toBe("dark");
  });

  it("in auto follows an OS change", () => {
    const { result } = renderHook(() => useColorMode());
    expect(document.documentElement.dataset.colorMode).toBe("light");
    act(() => setOsDark(true));
    expect(document.documentElement.dataset.colorMode).toBe("dark");
    expect(result.current.preference).toBe("auto");
  });

  it("an explicit preference ignores OS changes", () => {
    const { result } = renderHook(() => useColorMode());
    act(() => result.current.setPreference("light"));
    act(() => setOsDark(true));
    expect(document.documentElement.dataset.colorMode).toBe("light");
    expect(listeners.size).toBe(0);
  });

  it("switching applies immediately and persists", () => {
    const { result } = renderHook(() => useColorMode());
    act(() => result.current.setPreference("dark"));
    expect(document.documentElement.dataset.colorMode).toBe("dark");
    expect(window.localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBe("dark");
  });

  it("reads the stored preference on mount", () => {
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, "dark");
    const { result } = renderHook(() => useColorMode());
    expect(result.current.preference).toBe("dark");
    expect(document.documentElement.dataset.colorMode).toBe("dark");
  });

  it("Paper and High contrast apply immediately, persist, and ignore the OS", () => {
    const { result } = renderHook(() => useColorMode());
    act(() => result.current.setPreference("paper"));
    expect(document.documentElement.dataset.colorMode).toBe("paper");
    expect(window.localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBe("paper");
    act(() => setOsMoreContrast(true));
    act(() => setOsDark(true));
    expect(document.documentElement.dataset.colorMode).toBe("paper");
    act(() => result.current.setPreference("contrast"));
    expect(document.documentElement.dataset.colorMode).toBe("contrast");
    expect(window.localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBe("contrast");
    act(() => result.current.setPreference("light"));
    expect(document.documentElement.dataset.colorMode).toBe("light");
    expect(listeners.size).toBe(0);
  });

  it("reads a stored Paper or High contrast preference on mount", () => {
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, "paper");
    const { result } = renderHook(() => useColorMode());
    expect(result.current.preference).toBe("paper");
    expect(document.documentElement.dataset.colorMode).toBe("paper");
  });

  it("in auto resolves to High contrast under prefers-contrast: more, and follows it live", () => {
    prefersMoreContrast = true;
    renderHook(() => useColorMode());
    expect(document.documentElement.dataset.colorMode).toBe("contrast");
    act(() => setOsMoreContrast(false));
    expect(document.documentElement.dataset.colorMode).toBe("light");
    act(() => setOsDark(true));
    expect(document.documentElement.dataset.colorMode).toBe("dark");
    act(() => setOsMoreContrast(true));
    expect(document.documentElement.dataset.colorMode).toBe("contrast");
  });

  it("does nothing when disabled (the VS Code webview)", () => {
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, "dark");
    renderHook(() => useColorMode(false));
    expect(document.documentElement.dataset.colorMode).toBeUndefined();
    expect(listeners.size).toBe(0);
  });
});
