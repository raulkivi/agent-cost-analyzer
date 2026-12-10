// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// Query-string-shaped input (the HTTP adapter passes req.query as-is): the
// feature routers parse it, so both transports validate the same way and
// report the same messages.
export type ApiQuery = Readonly<Record<string, unknown>>;
