// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { UnknownLogProviderIdError } from "../../data-sources/log-providers/registry.js";
import { BadRequestError, InternalError, NotFoundError } from "./api-errors.js";
import { loadFailure, providerFailure, requireFeature } from "./api-failures.js";

// The error mapping every feature router shares (Ledger v2 task 6.1a), so
// the wording stays in one place as the routers move out of ApiService.

describe("loadFailure", () => {
  it("words a source failure as an InternalError that keeps its cause", () => {
    const cause = new Error("store is corrupt");

    const error = loadFailure('session "x"', cause);

    expect(error).toBeInstanceOf(InternalError);
    expect(error.message).toBe('Failed to load session "x": store is corrupt');
    expect(error.cause).toBe(cause);
  });
});

describe("providerFailure", () => {
  it("makes an unknown provider id the caller's mistake", () => {
    const error = providerFailure("audit rollup", new UnknownLogProviderIdError("nope"));

    expect(error).toBeInstanceOf(BadRequestError);
    expect(error.message).toBe('Unknown log provider id "nope"');
  });

  it("words any other failure as a load failure", () => {
    const error = providerFailure("insights", new Error("disk gone"));

    expect(error).toBeInstanceOf(InternalError);
    expect(error.message).toBe("Failed to load insights: disk gone");
  });
});

describe("requireFeature", () => {
  it("returns a feature the product has", () => {
    const feature = { name: "replay" };

    expect(requireFeature(feature, "Not here.")).toBe(feature);
  });

  it("answers not found, with the product's message, for a feature it lacks", () => {
    expect(() => requireFeature(undefined, "Session replay is not available in this product.")).toThrow(NotFoundError);
    expect(() => requireFeature(undefined, "Session replay is not available in this product.")).toThrow(
      "Session replay is not available in this product.",
    );
  });
});
