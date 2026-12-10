// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { ProductProfile } from "@agent-cost-analyzer/domain";
import { ProductRouter } from "./product-router.js";

// Ledger v2 task 6.1b: the product router against plain values only, no
// ApiService and no transport.

const profile = { id: "standalone" } as unknown as ProductProfile;

describe("ProductRouter", () => {
  it("reports ok with the app version", async () => {
    const router = new ProductRouter({ appVersion: "1.2.3", productProfile: profile });
    expect(await router.getHealth()).toEqual({ status: "ok", version: "1.2.3" });
  });

  it("returns the product profile it was given", async () => {
    const router = new ProductRouter({ appVersion: "1.2.3", productProfile: profile });
    expect(await router.getProductProfile()).toBe(profile);
  });
});
