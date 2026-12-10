// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { ConfigStatus } from "@agent-cost-analyzer/domain";
import { BadRequestError } from "../api-errors.js";
import { SettingsRouter, type SettingsRouterDeps } from "./settings-router.js";

// Ledger v2 task 6.1b: the settings router against fakes only. It reads the
// projects file through a catalog slice, not through the projects router.

const status = { warnings: ["w"] } as unknown as ConfigStatus;

function build(overrides: Partial<SettingsRouterDeps> = {}) {
  const thresholds: Array<number | undefined> = [];
  const writes: number[] = [];
  const router = new SettingsRouter({
    settings: { readMinRetainedSessionLogsThreshold: () => 7, writeMinRetainedSessionLogsThreshold: (v) => void writes.push(v) },
    checkConfig: (threshold) => (thresholds.push(threshold), status),
    ...overrides,
  });
  return { router, thresholds, writes };
}

describe("SettingsRouter", () => {
  it("checks the config against the stored threshold", async () => {
    const { router, thresholds } = build();
    expect(await router.getConfigStatus()).toBe(status);
    expect(thresholds).toEqual([7]);
  });

  it("adds no warning when the projects file is fine or the product has none", async () => {
    const ok = build({ projects: { load: () => ({ status: "ok", projects: [], problems: [] }) as never } });
    expect(await ok.router.getConfigStatus()).toEqual(status);
  });

  it("appends the projects file warning when the file is rejected", async () => {
    const { router } = build({
      projects: { load: () => ({ status: "invalid", file: { projects: [], aliases: {} }, location: "/x/projects.json", problems: [{ path: "p", message: "bad" }] }) as never },
    });
    const answer = await router.getConfigStatus();
    expect(answer.warnings.length).toBe(2);
    expect(answer.warnings[0]).toBe("w");
  });

  it("writes a positive integer threshold and returns the new status", async () => {
    const { router, writes } = build();
    expect(await router.setRetentionThreshold(5)).toBe(status);
    expect(writes).toEqual([5]);
  });

  it.each([0, -1, 1.5, "3", null, undefined, Number.NaN, Number.POSITIVE_INFINITY])("answers 400 for %s and writes nothing", async (value) => {
    const { router, writes } = build();
    await expect(router.setRetentionThreshold(value)).rejects.toBeInstanceOf(BadRequestError);
    expect(writes).toEqual([]);
  });
});
