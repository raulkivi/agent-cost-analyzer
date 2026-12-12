// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { declaredProperties } from "./css-rules.js";

export const themeCss = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../theme.css"), "utf-8");

/** What theme.css declares for one selector (merged over the rules that list it). */
export const declared = (selector: string): Map<string, string> => declaredProperties(themeCss, selector);

/** The same as a plain object, for toMatchObject. */
export const declarationsOf = (selector: string): Record<string, string> => Object.fromEntries(declared(selector));
