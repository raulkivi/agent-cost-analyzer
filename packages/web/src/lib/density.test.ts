// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  applyDensity,
  DENSITY_STORAGE_KEY,
  initDensity,
  readDensityPreference,
  writeDensityPreference,
  type DensityStorage,
} from "./density.js";

function memoryStorage(initial: Record<string, string> = {}): DensityStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const throwing: DensityStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("quota");
  },
};

describe("density preference storage", () => {
  it("uses the aca.density key", () => {
    expect(DENSITY_STORAGE_KEY).toBe("aca.density");
  });

  it("round-trips each preference", () => {
    const storage = memoryStorage();
    for (const preference of ["dense", "comfortable"] as const) {
      writeDensityPreference(storage, preference);
      expect(readDensityPreference(storage)).toBe(preference);
    }
  });

  it("falls back to dense for nothing stored, unknown values, null or throwing storage", () => {
    expect(readDensityPreference(memoryStorage())).toBe("dense");
    expect(readDensityPreference(memoryStorage({ [DENSITY_STORAGE_KEY]: "roomy" }))).toBe("dense");
    expect(readDensityPreference(null)).toBe("dense");
    expect(readDensityPreference(throwing)).toBe("dense");
  });

  it("does not throw when writing to null or throwing storage", () => {
    expect(() => writeDensityPreference(null, "comfortable")).not.toThrow();
    expect(() => writeDensityPreference(throwing, "comfortable")).not.toThrow();
  });
});

describe("applyDensity", () => {
  it("sets data-density on the root", () => {
    const root = document.createElement("html");
    applyDensity(root, "comfortable");
    expect(root.dataset.density).toBe("comfortable");
    applyDensity(root, "dense");
    expect(root.getAttribute("data-density")).toBe("dense");
  });
});

describe("initDensity (the pre-render step in main.tsx)", () => {
  it("applies the stored density when the host offers the setting", () => {
    const root = document.createElement("html");
    initDensity(true, root, memoryStorage({ [DENSITY_STORAGE_KEY]: "comfortable" }));
    expect(root.dataset.density).toBe("comfortable");
    initDensity(true, root, memoryStorage());
    expect(root.dataset.density).toBe("dense");
  });

  it("never touches the root where the host owns the layout", () => {
    const root = document.createElement("html");
    initDensity(false, root, memoryStorage({ [DENSITY_STORAGE_KEY]: "comfortable" }));
    expect(root.hasAttribute("data-density")).toBe(false);
  });
});

// index.html applies the density before first paint from an inline <head>
// script, the same way as the color mode; it must agree with
// readDensityPreference for every stored value.
describe("index.html's pre-paint density script", () => {
  const indexHtml = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "index.html"), "utf-8");
  const head = new DOMParser().parseFromString(indexHtml, "text/html").head;
  const inline = [...head.querySelectorAll("script:not([src])")].map((script) => script.textContent ?? "");
  const script = inline.find((text) => text.includes("aca.density"));

  function runInline(storage: DensityStorage | null): HTMLElement {
    const root = document.createElement("html");
    const fakeDocument = { documentElement: root };
    const localStorageGetter = storage ?? {
      getItem: () => {
        throw new Error("blocked");
      },
    };
    new Function("window", "document", "localStorage", script!)({}, fakeDocument, localStorageGetter);
    return root;
  }

  it("has an inline script for the density in <head>", () => {
    expect(script).toBeDefined();
  });

  it.each([undefined, "dense", "comfortable", "roomy"] as const)("stored %s matches readDensityPreference", (stored) => {
    const storage = memoryStorage(stored ? { [DENSITY_STORAGE_KEY]: stored } : {});
    expect(runInline(storage).dataset.density).toBe(readDensityPreference(storage));
  });

  it("falls back to dense when storage throws", () => {
    expect(runInline(null).dataset.density).toBe("dense");
  });
});
