// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { changedPaths, formatChanges, redactChanges, tildePath } from "./settings-fingerprint.mjs";

const HOME = "/home/owner";

describe("changedPaths (which fingerprinted path moved)", () => {
  it("reports nothing when every path keeps its value", () => {
    const before = new Map([["/home/owner/.claude.json", "aa"], ["/home/owner/app/settings.json", "bb"]]);
    expect(changedPaths(before, new Map(before))).toEqual([]);
  });

  it("names a rewritten file as modified, and leaves the others out", () => {
    const before = new Map([["/home/owner/.claude.json", "aa"], ["/home/owner/app/settings.json", "bb"]]);
    const after = new Map([["/home/owner/.claude.json", "cc"], ["/home/owner/app/settings.json", "bb"]]);
    expect(changedPaths(before, after)).toEqual([{ path: "/home/owner/.claude.json", change: "modified" }]);
  });

  it("treats a file that appears or disappears as added or removed, not modified", () => {
    const before = new Map([["/x/settings.json", "absent"], ["/x/old.json", "dd"]]);
    const after = new Map([["/x/settings.json", "ee"], ["/x/old.json", "absent"]]);
    expect(changedPaths(before, after)).toEqual([
      { path: "/x/old.json", change: "removed" },
      { path: "/x/settings.json", change: "added" },
    ]);
  });

  it("reports a directory that goes away as removed, and a path only in the later map as added", () => {
    const before = new Map([["/x/config", "present"], ["/x/config/a.json", "aa"]]);
    const after = new Map([["/x/config", "absent"], ["/x/new.json", "bb"]]);
    expect(changedPaths(before, after)).toEqual([
      { path: "/x/config", change: "removed" },
      { path: "/x/config/a.json", change: "removed" },
      { path: "/x/new.json", change: "added" },
    ]);
  });

  it("sorts by path, so the printed list is the same on every run", () => {
    const before = new Map([["/b", "1"], ["/a", "1"]]);
    const after = new Map([["/b", "2"], ["/a", "2"]]);
    expect(changedPaths(before, after).map((c) => c.path)).toEqual(["/a", "/b"]);
  });
});

describe("tildePath (no absolute home path in the output)", () => {
  it("replaces the home prefix with ~", () => {
    expect(tildePath("/home/owner/.claude.json", HOME)).toBe("~/.claude.json");
    expect(tildePath("/home/owner", HOME)).toBe("~");
  });

  it("leaves other paths alone, including a sibling folder that only starts with the same letters", () => {
    expect(tildePath("/home/ownerlike/x", HOME)).toBe("/home/ownerlike/x");
    expect(tildePath("/srv/data", HOME)).toBe("/srv/data");
  });
});

describe("redactChanges and formatChanges (the line and the assertion show the same paths)", () => {
  const changes = [
    { path: "/home/owner/.claude.json", change: "modified" as const },
    { path: "/home/owner/.config/app/settings.json", change: "added" as const },
  ];

  it("redacts every path and keeps the change kind", () => {
    expect(redactChanges(changes, HOME)).toEqual([
      { path: "~/.claude.json", change: "modified" },
      { path: "~/.config/app/settings.json", change: "added" },
    ]);
  });

  it("formats the redacted list for a summary line", () => {
    expect(formatChanges(redactChanges(changes, HOME))).toBe("~/.claude.json (modified), ~/.config/app/settings.json (added)");
  });
});
