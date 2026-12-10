// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { PriceBookListing } from "@agent-cost-analyzer/domain";
import { BadRequestError } from "../api-errors.js";
import { PRICE_BOOK_UNAVAILABLE_MESSAGE, PriceBookRouter } from "./price-book-router.js";

// Ledger v2 task 6.1b: the price-book router against a fake reader only. The
// 404 for a product without a price book is ApiService's requireFeature.

const listing = { versions: [] } as unknown as PriceBookListing;

describe("PriceBookRouter", () => {
  it("passes the parsed channel, model and time to the reader", async () => {
    const seen: unknown[] = [];
    const router = new PriceBookRouter({ list: (query) => (seen.push(query), listing) });
    expect(await router.getPriceBook({ channel: "c", model: "m", at: "2026-01-01" })).toBe(listing);
    expect(await router.getPriceBook({})).toBe(listing);
    expect(seen).toEqual([{ channel: "c", model: "m", at: "2026-01-01" }, {}]);
  });

  it("answers 400 naming the field for a bad query without reading", async () => {
    let reads = 0;
    const router = new PriceBookRouter({ list: () => (reads++, listing) });
    const error = await router.getPriceBook({ channel: "" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestError);
    expect((error as Error).message).toMatch(/^channel: /);
    await expect(router.getPriceBook({ at: "yesterday" })).rejects.toBeInstanceOf(BadRequestError);
    expect(reads).toBe(0);
  });

  it("words the unavailable message", () => {
    expect(PRICE_BOOK_UNAVAILABLE_MESSAGE).toBe("The price book is not available in this product.");
  });
});
