// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// Pure helpers for the adapter-completeness check (Ledger v2 phase 5, step 5):
// a host stylesheet must declare every role, because only the standalone app
// sets html[data-color-mode] and so gets tokens.css's values.

const MAX_NAME_LENGTH = 128;

interface NamedToken {
  name: string;
}

/** The part of tokens.json that decides what a role is. */
export interface RoleSource {
  color: { tokens: readonly NamedToken[] };
  shadow?: { tokens: readonly NamedToken[] };
}

/**
 * A role is a token whose value differs per theme: the emitter writes the
 * color and shadow groups under html[data-color-mode] and everything else
 * (spacing, radius, size, font families) once under :root. Only the themed
 * groups vanish in a host that never sets the attribute, so only they need an
 * adapter. tokens.json has no raw ramp steps; the old ramp names live in
 * theme.css and brand.css and are not roles.
 */
export function listRoles(source: RoleSource): string[] {
  const names = [...source.color.tokens, ...(source.shadow?.tokens ?? [])].map((token) => `--${token.name}`);
  return [...new Set(names)];
}

function validate(names: Iterable<unknown>): void {
  for (const name of names) {
    if (typeof name !== "string") {
      throw new TypeError(`custom property name must be a string, got ${typeof name}`);
    }
    // Length first, so a huge string is rejected without further work.
    if (name.length > MAX_NAME_LENGTH) {
      throw new RangeError(`custom property name is longer than ${MAX_NAME_LENGTH} characters`);
    }
    if (!name.startsWith("--")) {
      throw new RangeError(`custom property name must start with "--": ${name}`);
    }
  }
}

/** The roles absent from `declared`, in the order of `roles`, each once. */
export function unmappedRoles(roles: readonly string[], declared: ReadonlySet<string> | readonly string[]): string[] {
  validate(roles);
  validate(declared);
  const have = new Set<string>(declared);
  const seen = new Set<string>();
  const missing: string[] = [];
  for (const role of roles) {
    if (have.has(role) || seen.has(role)) continue;
    seen.add(role);
    missing.push(role);
  }
  return missing;
}
