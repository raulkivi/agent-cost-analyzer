// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { replayBarsModel } from "./replay-bars-model.js";

const BARS = [
  { key: "opus", label: "claude-opus-5.5", value: 4.79, isMeasuredModel: true },
  { key: "grok", label: "grok-4.7", value: null, isMeasuredModel: false, unknownReason: "replayed, but not priced" },
];

describe("replayBarsModel", () => {
  it("has a row per model, the own model tagged in its row label, an unknown total unknown with its reason", () => {
    const model = replayBarsModel({ title: "Simulated total per model", unit: "USD", bars: BARS, measured: 4.82 });
    expect(model.rows.map((row) => [row.key, row.label, row.datum.kind])).toEqual([["opus", "claude-opus-5.5 (measured model)", "known"], ["grok", "grok-4.7", "unknown"]]);
    expect(model.rows[1]!.datum).toMatchObject({ reason: "replayed, but not priced" });
  });

  it("makes the measured total a reference line, or a note when it is unknown", () => {
    expect(replayBarsModel({ title: "T", unit: "USD", bars: BARS, measured: 4.82 }).referenceLines).toEqual([{ key: "measured", label: "Measured", value: 4.82 }]);
    const unknownMeasured = replayBarsModel({ title: "T", unit: "USD", bars: BARS, measured: null });
    expect(unknownMeasured.referenceLines).toEqual([]);
    expect(unknownMeasured.notes).toEqual([{ key: "measured", header: "Measured", text: "unknown" }]);
  });
});
