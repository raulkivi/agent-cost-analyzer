// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { z } from "zod";
import type { PriceBookListing } from "@agent-cost-analyzer/domain";
import type { PriceBookReader } from "../../pricing/price-book.js";
import { isoDateBoundSchema } from "../../tool-audit/audit-query-params.js";
import { BadRequestError } from "../api-errors.js";
import type { ApiQuery } from "../api-query.js";

// Phase 15 step 15.5: the price book. Optional like projects: the extension
// has none yet and answers 404.
export const PRICE_BOOK_UNAVAILABLE_MESSAGE = "The price book is not available in this product.";

const priceBookQuerySchema = z.object({
  channel: z.string().min(1).optional(),
  model: z.string().min(1).optional(),
  at: isoDateBoundSchema.optional(),
});

// The price book feature (Ledger v2 task 6.1b). ApiService builds this router
// only when it has a price book, and answers 404 otherwise.
export class PriceBookRouter {
  constructor(private readonly priceBook: PriceBookReader) {}

  // GET /api/price-book?channel&model&at (plan §10): the same listing the
  // get_price_book MCP tool returns.
  async getPriceBook(query: ApiQuery): Promise<PriceBookListing> {
    const parsed = priceBookQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new BadRequestError(parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "));
    }
    return this.priceBook.list(parsed.data);
  }
}
