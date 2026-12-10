// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { turnsBarsModel, turnsDatum } from "./bars-model.js";

describe("turnsDatum (charts-core §7, W21 to W23)", () => {
  it("is known with no coverage line when every turn is known", () => {
    expect(turnsDatum(12, { knownTurns: 3, turns: 3 }, "x")).toEqual({ kind: "known", value: 12, estimated: false, simulated: false });
  });

  it("is partial with its coverage when some turns are unknown, never the known sum as if complete", () => {
    expect(turnsDatum(12, { knownTurns: 2, turns: 3 }, "x")).toMatchObject({ kind: "partial", value: 12, coverage: { known: 2, total: 3 } });
  });

  it("is unknown, with the reason, when no turn is known, even if a 0 is passed", () => {
    expect(turnsDatum(0, { knownTurns: 0, turns: 3 }, "No cost")).toMatchObject({ kind: "unknown", reason: "No cost" });
  });

  it("builds one-series rows in the order given", () => {
    const model = turnsBarsModel({
      title: "Cost by vendor",
      series: { id: "value", label: "USD", color: "c" },
      unit: "USD",
      rows: [
        { key: "a", label: "A", datum: turnsDatum(5, { knownTurns: 1, turns: 1 }, "x") },
        { key: "b", label: "B", datum: turnsDatum(null, { knownTurns: 0, turns: 2 }, "No cost") },
      ],
    });
    expect(model.rows.map((row) => [row.key, row.datum.kind])).toEqual([
      ["a", "known"],
      ["b", "unknown"],
    ]);
  });
});
