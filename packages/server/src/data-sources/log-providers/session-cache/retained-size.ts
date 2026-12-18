// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { MAX_WEIGHT_LIMIT } from "./lru-session-store.js";

// The detail tier's weight (docs/plans/ledger-v2/session-cache.md §4): the heap
// a built value holds, estimated from its shape. Source bytes were the weight
// before; with subagent transcripts they overstated real Claude Code logs about
// 25 times and counted a shared database (VS Code's agent-traces.db) once per
// session, so entries that fit were evicted or never kept.
//
// The model follows V8 on 64-bit without pointer compression, rounded up:
// - an object is a header plus one slot per own property; an array, a header
//   plus one slot per element. A number, boolean, null or undefined lives in
//   its slot.
// - a string is a header plus two bytes per UTF-16 unit. V8 uses one byte per
//   unit for Latin-1 text, so this is an upper bound, and knowing which costs a
//   scan of every character.
// - an object reached twice counts once; a string is counted at each
//   reference, another upper bound (V8 shares only some strings).
// Hidden classes, hash tables in dictionary mode and boxed doubles are left
// out. One walk over the value; it allocates only a visited set and each
// object's list of values.

export const SLOT_BYTES = 8;
export const OBJECT_HEADER_BYTES = 24;
export const ARRAY_HEADER_BYTES = 32;
export const STRING_HEADER_BYTES = 16;
const BYTES_PER_UTF16_UNIT = 2;
const COLLECTION_HEADER_BYTES = 64;
/** A Map entry holds a key, a value and a chain link; a Set entry, a value and a link. */
const MAP_ENTRY_SLOTS = 3;
const SET_ENTRY_SLOTS = 2;
const OPAQUE_BYTES = 32;

const stringBytes = (value: string): number => STRING_HEADER_BYTES + BYTES_PER_UTF16_UNIT * value.length;

/**
 * Estimated heap bytes held by `value` and everything it reaches, as an
 * integer from 1 to `MAX_WEIGHT_LIMIT`. Deterministic: the same shape always
 * weighs the same.
 */
export function estimateRetainedBytes(value: unknown): number {
  let total = 0;
  const visited = new Set<object>();
  // An explicit stack: tool inputs can nest deeper than the call stack allows.
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const current = pending.pop();
    if (typeof current === "string") {
      total += stringBytes(current);
      continue;
    }
    if ((typeof current !== "object" && typeof current !== "function") || current === null) continue;
    if (visited.has(current)) continue;
    visited.add(current);

    if (Array.isArray(current)) {
      total += ARRAY_HEADER_BYTES + SLOT_BYTES * current.length;
      for (const element of current) pending.push(element);
    } else if (current instanceof Map) {
      total += COLLECTION_HEADER_BYTES + SLOT_BYTES * MAP_ENTRY_SLOTS * current.size;
      for (const [key, entry] of current) pending.push(key, entry);
    } else if (current instanceof Set) {
      total += COLLECTION_HEADER_BYTES + SLOT_BYTES * SET_ENTRY_SLOTS * current.size;
      for (const entry of current) pending.push(entry);
    } else if (ArrayBuffer.isView(current)) {
      total += OPAQUE_BYTES + current.byteLength;
    } else if (typeof current === "function" || current instanceof Date) {
      total += OPAQUE_BYTES;
    } else {
      const values = Object.values(current);
      total += OBJECT_HEADER_BYTES + SLOT_BYTES * values.length;
      for (const property of values) pending.push(property);
    }
  }
  return Math.min(Math.max(Math.ceil(total), 1), MAX_WEIGHT_LIMIT);
}
