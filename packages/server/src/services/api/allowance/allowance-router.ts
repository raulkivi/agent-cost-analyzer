// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { allowanceSettingsWriteSchema, type MonthlyAllowanceAnswer } from "@agent-cost-analyzer/domain";
import type { MonthlyAllowanceQueries } from "../../monthly-allowance/monthly-allowance-service.js";
import { BadRequestError } from "../api-errors.js";

// MS4 (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/monthly-allowance-standalone.md §4.3): the allowance lives in the
// standalone app's settings.json; the extension keeps its own in VS Code
// settings and answers 404.
export const MONTHLY_ALLOWANCE_UNAVAILABLE_MESSAGE = "The monthly allowance is not available in this product.";

// The monthly allowance feature (Ledger v2 task 6.1b). Optional in a product:
// ApiService builds this router only when it has the allowance service, and
// answers 404 with the message above otherwise.
export class AllowanceRouter {
  constructor(private readonly allowance: MonthlyAllowanceQueries) {}

  async getMonthlyAllowance(): Promise<MonthlyAllowanceAnswer> {
    return this.allowance.get();
  }

  // Strict: the whole object or a 400 naming the fields; nothing is written.
  async setMonthlyAllowance(body: unknown): Promise<MonthlyAllowanceAnswer> {
    const parsed = allowanceSettingsWriteSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestError(parsed.error.issues.map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`).join("; "));
    }
    return this.allowance.save(parsed.data);
  }
}
