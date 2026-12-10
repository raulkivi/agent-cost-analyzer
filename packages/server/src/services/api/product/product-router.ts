// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ProductProfile } from "@agent-cost-analyzer/domain";

export interface HealthStatus {
  status: "ok";
  version: string;
}

export interface ProductRouterDeps {
  appVersion: string;
  productProfile: ProductProfile;
}

// The product feature (Ledger v2 task 6.1b): the health probe and the
// product profile that tells the UI which features this product has.
export class ProductRouter {
  constructor(private readonly deps: ProductRouterDeps) {}

  async getHealth(): Promise<HealthStatus> {
    return { status: "ok", version: this.deps.appVersion };
  }

  async getProductProfile(): Promise<ProductProfile> {
    return this.deps.productProfile;
  }
}
