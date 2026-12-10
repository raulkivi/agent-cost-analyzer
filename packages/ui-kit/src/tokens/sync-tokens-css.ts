// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
// The .ts extension is deliberate: the CLI runs this module with Node's own
// TypeScript support, which does not map ".js" to ".ts".
import { emitTokensCss } from "./emit-tokens-css.ts";

export interface SyncResult {
  isCurrent: boolean;
  file: string;
}

const JSON_FILE = "tokens.json";
const CSS_FILE = "tokens.css";

/**
 * Compares or rewrites `tokens.css` in `dir` from the `tokens.json` beside it.
 * `check` never writes. `write` leaves the file current, so `isCurrent` there
 * means "was already current, or is now".
 */
export function syncTokensCss(dir: string, mode: "check" | "write"): SyncResult {
  const generated = emitTokensCss(JSON.parse(readFileSync(join(dir, JSON_FILE), "utf8")));
  const path = join(dir, CSS_FILE);
  const current = existsSync(path) ? readFileSync(path, "utf8") : undefined;
  if (current === generated) {
    return { isCurrent: true, file: CSS_FILE };
  }
  if (mode === "write") {
    writeFileSync(path, generated);
    return { isCurrent: true, file: CSS_FILE };
  }
  return { isCurrent: false, file: CSS_FILE };
}
