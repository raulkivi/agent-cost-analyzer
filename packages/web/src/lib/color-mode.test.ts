// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  applyColorMode,
  initColorMode,
  COLOR_MODE_STORAGE_KEY,
  PREFERS_DARK_QUERY,
  PREFERS_MORE_CONTRAST_QUERY,
  readColorModePreference,
  readSystemPreferences,
  writeColorModePreference,
  type ColorModeStorage,
} from "./color-mode.js";
import { parseThemePreference, resolveThemeMode, THEME_PREFERENCES } from "./theme-mode.js";

function memoryStorage(initial: Record<string, string> = {}): ColorModeStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const throwing: ColorModeStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("quota");
  },
};

describe("readSystemPreferences", () => {
  const matching = (queries: string[]) => (query: string) => ({ matches: queries.includes(query) });

  it("reads both the color scheme and the contrast preference", () => {
    expect(readSystemPreferences(matching([PREFERS_DARK_QUERY]))).toEqual({ prefersDark: true, prefersMoreContrast: false });
    expect(readSystemPreferences(matching([PREFERS_MORE_CONTRAST_QUERY]))).toEqual({ prefersDark: false, prefersMoreContrast: true });
    expect(readSystemPreferences(matching([]))).toEqual({ prefersDark: false, prefersMoreContrast: false });
  });

  it("treats a missing matchMedia (jsdom, very old webviews) as no preference", () => {
    expect(readSystemPreferences(undefined)).toEqual({ prefersDark: false, prefersMoreContrast: false });
  });

  it("asks for prefers-contrast: more", () => {
    expect(PREFERS_MORE_CONTRAST_QUERY).toBe("(prefers-contrast: more)");
  });
});

describe("colour-mode preference storage", () => {
  it("uses the aca.colorMode key", () => {
    expect(COLOR_MODE_STORAGE_KEY).toBe("aca.colorMode");
  });

  it("round-trips each preference", () => {
    const storage = memoryStorage();
    for (const pref of THEME_PREFERENCES) {
      writeColorModePreference(storage, pref);
      expect(readColorModePreference(storage)).toBe(pref);
    }
  });

  it("keeps a preference stored before Paper and High contrast existed", () => {
    for (const legacy of ["auto", "light", "dark"]) {
      expect(readColorModePreference(memoryStorage({ [COLOR_MODE_STORAGE_KEY]: legacy }))).toBe(legacy);
    }
  });

  it("reads Paper and High contrast back from the same key", () => {
    expect(readColorModePreference(memoryStorage({ [COLOR_MODE_STORAGE_KEY]: "paper" }))).toBe("paper");
    expect(readColorModePreference(memoryStorage({ [COLOR_MODE_STORAGE_KEY]: "contrast" }))).toBe("contrast");
  });

  it("falls back to auto for nothing stored, bad values, null or throwing storage", () => {
    expect(readColorModePreference(memoryStorage())).toBe("auto");
    expect(readColorModePreference(memoryStorage({ [COLOR_MODE_STORAGE_KEY]: "purple" }))).toBe("auto");
    expect(readColorModePreference(null)).toBe("auto");
    expect(readColorModePreference(throwing)).toBe("auto");
  });

  it("does not throw when writing to null or throwing storage", () => {
    expect(() => writeColorModePreference(null, "dark")).not.toThrow();
    expect(() => writeColorModePreference(throwing, "dark")).not.toThrow();
  });
});

describe("applyColorMode", () => {
  it("sets data-color-mode on the root", () => {
    const root = document.createElement("html");
    applyColorMode(root, "dark");
    expect(root.dataset.colorMode).toBe("dark");
    applyColorMode(root, "light");
    expect(root.getAttribute("data-color-mode")).toBe("light");
    applyColorMode(root, "paper");
    expect(root.dataset.colorMode).toBe("paper");
    applyColorMode(root, "contrast");
    expect(root.dataset.colorMode).toBe("contrast");
  });
});

describe("initColorMode (the pre-render step in main.tsx)", () => {
  it("applies the stored or OS-derived mode when the host offers the switch", () => {
    const root = document.createElement("html");
    initColorMode(true, root, memoryStorage(), { prefersDark: true, prefersMoreContrast: false });
    expect(root.dataset.colorMode).toBe("dark");
    initColorMode(true, root, memoryStorage({ [COLOR_MODE_STORAGE_KEY]: "light" }), { prefersDark: true, prefersMoreContrast: false });
    expect(root.dataset.colorMode).toBe("light");
  });

  it("applies Paper and High contrast, and resolves Auto to High contrast under prefers-contrast: more", () => {
    const root = document.createElement("html");
    initColorMode(true, root, memoryStorage({ [COLOR_MODE_STORAGE_KEY]: "paper" }), { prefersDark: true, prefersMoreContrast: false });
    expect(root.dataset.colorMode).toBe("paper");
    initColorMode(true, root, memoryStorage({ [COLOR_MODE_STORAGE_KEY]: "contrast" }), { prefersDark: false, prefersMoreContrast: false });
    expect(root.dataset.colorMode).toBe("contrast");
    initColorMode(true, root, memoryStorage(), { prefersDark: false, prefersMoreContrast: true });
    expect(root.dataset.colorMode).toBe("contrast");
  });

  it("never touches the root in the VS Code webview", () => {
    const root = document.createElement("html");
    initColorMode(false, root, memoryStorage({ [COLOR_MODE_STORAGE_KEY]: "dark" }), { prefersDark: true, prefersMoreContrast: true });
    expect(root.hasAttribute("data-color-mode")).toBe(false);
  });
});

// L6: main.tsx runs after the stylesheet has painted, so index.html applies
// the mode first from an inline <head> script (only the standalone app loads
// index.html; the VS Code webview builds its own page). It must agree with
// theme-mode.ts (parseThemePreference, resolveThemeMode) for every stored
// value and every system preference, including prefers-contrast: more.
describe("index.html's pre-paint colour-mode script", () => {
  const indexHtml = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "index.html"), "utf-8");
  // Parsed, not regex-matched: an HTML parser handles tag case and attributes.
  const head = new DOMParser().parseFromString(indexHtml, "text/html").head;
  const inline = [...head.querySelectorAll("script:not([src])")].map((script) => script.textContent ?? "");

  function runInline(storage: ColorModeStorage | null, prefersDark: boolean, prefersMoreContrast = false): HTMLElement {
    const root = document.createElement("html");
    const matchMedia = (query: string) => ({
      matches: (query === PREFERS_DARK_QUERY && prefersDark) || (query === PREFERS_MORE_CONTRAST_QUERY && prefersMoreContrast),
    });
    const fakeWindow = { matchMedia };
    const fakeDocument = { documentElement: root };
    const localStorageGetter = storage ?? {
      getItem: () => {
        throw new Error("blocked");
      },
    };
    new Function("window", "document", "localStorage", "matchMedia", inline[0]!)(fakeWindow, fakeDocument, localStorageGetter, matchMedia);
    return root;
  }

  it("has one inline script in <head>", () => {
    expect(inline).toHaveLength(1);
  });

  it("reads the storage key the module writes", () => {
    expect(inline[0]).toContain(`"${COLOR_MODE_STORAGE_KEY}"`);
  });

  const stored = [undefined, ...THEME_PREFERENCES, "purple", "Paper", " dark"] as const;
  const systems = [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ] as const;

  it.each(stored.flatMap((value) => systems.map(([dark, contrast]) => [value, dark, contrast] as const)))(
    "stored %s with prefersDark=%s and prefersMoreContrast=%s matches resolveThemeMode",
    (value, prefersDark, prefersMoreContrast) => {
      const storage = memoryStorage(value ? { [COLOR_MODE_STORAGE_KEY]: value } : {});
      const expected = resolveThemeMode(parseThemePreference(value ?? null), { prefersDark, prefersMoreContrast });
      expect(runInline(storage, prefersDark, prefersMoreContrast).dataset.colorMode).toBe(expected);
    },
  );

  it("falls back to Auto when storage throws", () => {
    expect(runInline(null, true).dataset.colorMode).toBe("dark");
    expect(runInline(null, true, true).dataset.colorMode).toBe("contrast");
  });

  it("falls back to light when matchMedia is missing", () => {
    const root = document.createElement("html");
    new Function("window", "document", "localStorage", inline[0]!)({}, { documentElement: root }, { getItem: () => null });
    expect(root.dataset.colorMode).toBe("light");
  });
});
