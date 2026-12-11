// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { listRoles, unmappedRoles } from "./adapter-roles.js";

const here = dirname(fileURLToPath(import.meta.url));
const tokens = JSON.parse(readFileSync(join(here, "tokens.json"), "utf8")) as Parameters<typeof listRoles>[0];

describe("unmappedRoles", () => {
  it("returns the roles missing from declared, in the order of roles", () => {
    expect(unmappedRoles(["--c", "--a", "--b"], new Set(["--a"]))).toEqual(["--c", "--b"]);
  });

  it("accepts declared as an array too", () => {
    expect(unmappedRoles(["--a", "--b"], ["--b"])).toEqual(["--a"]);
  });

  it("returns [] for empty roles", () => {
    expect(unmappedRoles([], ["--a"])).toEqual([]);
  });

  it("returns every role, deduplicated and in order, when declared is empty", () => {
    expect(unmappedRoles(["--b", "--a", "--b"], new Set())).toEqual(["--b", "--a"]);
  });

  it("reports a role listed twice at most once", () => {
    expect(unmappedRoles(["--a", "--a", "--a"], [])).toEqual(["--a"]);
  });

  it("returns [] when everything is declared, extra declarations are fine", () => {
    expect(unmappedRoles(["--a"], ["--a", "--z"])).toEqual([]);
  });

  it("compares exactly and case-sensitively, including the leading dashes", () => {
    expect(unmappedRoles(["--Color-Bg"], ["--color-bg"])).toEqual(["--Color-Bg"]);
  });

  it("throws TypeError for a non-string entry in roles or declared", () => {
    expect(() => unmappedRoles(["--a", 1 as unknown as string], [])).toThrow(TypeError);
    expect(() => unmappedRoles(["--a"], [null as unknown as string])).toThrow(TypeError);
    expect(() => unmappedRoles(["--a"], new Set([undefined as unknown as string]))).toThrow(TypeError);
  });

  it("throws RangeError for a name without the -- prefix, in roles or declared", () => {
    expect(() => unmappedRoles(["color-bg"], [])).toThrow(RangeError);
    expect(() => unmappedRoles(["--a"], ["-a"])).toThrow(RangeError);
    expect(() => unmappedRoles([""], [])).toThrow(RangeError);
  });

  it("throws RangeError for a name longer than 128 characters, accepts exactly 128", () => {
    const ok = `--${"a".repeat(126)}`;
    expect(ok).toHaveLength(128);
    expect(unmappedRoles([ok], [])).toEqual([ok]);
    expect(() => unmappedRoles([`${ok}a`], [])).toThrow(RangeError);
    expect(() => unmappedRoles(["--a"], [`--${"a".repeat(1e5)}`])).toThrow(RangeError);
  });

  it("validates every entry before comparing, so a late bad entry throws even when the result is clear", () => {
    expect(() => unmappedRoles(["--a", "bad"], ["--a"])).toThrow(RangeError);
    expect(() => unmappedRoles(["--a"], ["--a", 5 as unknown as string])).toThrow(TypeError);
  });

  it("does not mutate its inputs", () => {
    const roles = ["--b", "--a", "--b"];
    const declared = ["--a"];
    unmappedRoles(roles, declared);
    expect(roles).toEqual(["--b", "--a", "--b"]);
    expect(declared).toEqual(["--a"]);
    const set = new Set(["--a"]);
    unmappedRoles(roles, set);
    expect([...set]).toEqual(["--a"]);
  });
});

describe("listRoles", () => {
  it("lists every themed token as a custom property name, in source order", () => {
    // A wider object than RoleSource: the real file carries the other groups.
    const source = {
      color: { tokens: [{ name: "color-bg" }, { name: "color-text" }] },
      shadow: { tokens: [{ name: "shadow-overlay" }] },
      spacing: { tokens: [{ name: "space-1" }] },
      radius: { tokens: [{ name: "radius-sm" }] },
      size: { tokens: [{ name: "size-row" }] },
    };
    const roles = listRoles(source);
    expect(roles).toEqual(["--color-bg", "--color-text", "--shadow-overlay"]);
  });

  it("works without a shadow group", () => {
    expect(listRoles({ color: { tokens: [{ name: "color-bg" }] } })).toEqual(["--color-bg"]);
  });

  it("leaves out spacing, radius, size and font tokens of the real source", () => {
    const roles = listRoles(tokens);
    expect(roles.length).toBeGreaterThan(40);
    expect(roles).toContain("--color-surface-sunken");
    expect(roles).toContain("--shadow-overlay");
    expect(roles.filter((name) => /^--(space|radius|size|font)-/.test(name))).toEqual([]);
  });

  it("gives names unmappedRoles accepts, with no duplicates", () => {
    const roles = listRoles(tokens);
    expect(new Set(roles).size).toBe(roles.length);
    expect(unmappedRoles(roles, roles)).toEqual([]);
  });
});
