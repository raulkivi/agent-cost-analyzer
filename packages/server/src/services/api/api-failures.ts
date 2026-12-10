// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { UnknownLogProviderIdError } from "../../data-sources/log-providers/registry.js";
import { BadRequestError, InternalError, NotFoundError } from "./api-errors.js";

// How a feature router's failures become the API's typed errors (Ledger v2
// task 6.1a). Shared by every router, so the wording both transports send
// stays in one place.

// A source read failed: 500, worded for the client, with the cause kept.
export function loadFailure(what: string, error: unknown): InternalError {
  return new InternalError(`Failed to load ${what}: ${(error as Error).message}`, { cause: error });
}

// Reads that take a ?provider=: an unknown provider id is the caller's
// mistake (400); anything else is a source failure (500).
export function providerFailure(what: string, error: unknown): BadRequestError | InternalError {
  return error instanceof UnknownLogProviderIdError ? new BadRequestError(error.message) : loadFailure(what, error);
}

// A feature this product doesn't have (no price book, no projects file)
// answers 404 with the product's message, before its input is read.
export function requireFeature<T>(feature: T | undefined, unavailableMessage: string): T {
  if (feature === undefined) throw new NotFoundError(unavailableMessage);
  return feature;
}
