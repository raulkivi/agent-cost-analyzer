// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

export class TokensError extends Error {
  readonly path: string;
  readonly reason: string;

  constructor(path: string, reason: string) {
    super(`tokens: ${path}: ${reason}`);
    this.name = "TokensError";
    this.path = path;
    this.reason = reason;
  }
}

export type TokenValue = string | Record<string, string>;

export interface TokenEntry {
  name: string;
  value: TokenValue;
  usage?: string;
}

export interface TokensInput {
  name?: string;
  version: number;
  meta?: unknown;
  color: { themes: { id: string; name?: string }[]; tokens: TokenEntry[] };
  shadow?: { tokens: TokenEntry[] };
  spacing?: { note?: string; tokens: TokenEntry[] };
  radius?: { tokens: TokenEntry[] };
  size?: { tokens: TokenEntry[] };
  type?: { fonts?: unknown; families?: Record<string, string>; groups?: unknown };
}

const IDENTIFIER = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
// A whole-value alias: curly braces around a token name and nothing else.
const ALIAS = /^\{([^{}]*)\}$/;
const IDENT_REASON = "must be a lowercase identifier (letters, digits and single hyphens, starting with a letter)";
const TOP_LEVEL_KEYS = new Set(["name", "version", "meta", "color", "shadow", "spacing", "radius", "size", "type"]);

interface ReadToken {
  name: string;
  value: TokenValue;
}

interface ReadState {
  version: number;
  themeIds: string[];
  baseId: string;
  colorTokens: ReadToken[];
  shadowTokens: ReadToken[];
  spacingTokens: ReadToken[];
  radiusTokens: ReadToken[];
  sizeTokens: ReadToken[];
  families: { key: string; value: string }[];
  tokenNames: Set<string>;
  aliasTokens: Set<string>;
  aliases: { target: string; path: string }[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function has(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

export function emitTokensCss(input: unknown): string {
  return render(read(input));
}

function read(input: unknown): ReadState {
  if (!isObject(input)) {
    throw new TokensError("$", "must be an object");
  }
  for (const key of Object.keys(input)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      throw new TokensError(`$.${key}`, "unknown key");
    }
  }
  const version = input["version"];
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1 || version > 1000) {
    throw new TokensError("$.version", "must be an integer from 1 to 1000");
  }
  const color = input["color"];
  if (!isObject(color)) {
    throw new TokensError("$.color", "is required and must be an object");
  }
  const themesRaw = color["themes"];
  if (!Array.isArray(themesRaw) || themesRaw.length === 0) {
    throw new TokensError("$.color.themes", "must be a non-empty array");
  }
  const themeIds: string[] = [];
  for (let index = 0; index < themesRaw.length; index += 1) {
    const theme = themesRaw[index];
    // A theme entry that is not an object counts as a missing id.
    const id = isObject(theme) ? theme["id"] : undefined;
    if (typeof id !== "string" || !IDENTIFIER.test(id)) {
      throw new TokensError(`$.color.themes[${index}].id`, IDENT_REASON);
    }
    if (themeIds.includes(id)) {
      throw new TokensError(`$.color.themes[${index}].id`, `duplicate theme id "${id}"`);
    }
    themeIds.push(id);
  }
  const state: ReadState = {
    version,
    themeIds,
    baseId: themeIds[0] ?? "",
    colorTokens: [],
    shadowTokens: [],
    spacingTokens: [],
    radiusTokens: [],
    sizeTokens: [],
    families: [],
    tokenNames: new Set<string>(),
    aliasTokens: new Set<string>(),
    aliases: [],
  };
  state.colorTokens = readTokens("color", color["tokens"], true, state);
  const groupTargets: Record<string, ReadToken[]> = {
    shadow: state.shadowTokens,
    spacing: state.spacingTokens,
    radius: state.radiusTokens,
    size: state.sizeTokens,
  };
  for (const group of ["shadow", "spacing", "radius", "size"]) {
    const groupValue = input[group];
    if (groupValue === undefined) continue;
    if (!isObject(groupValue)) {
      throw new TokensError(`$.${group}`, "must be an object");
    }
    const tokens = readTokens(group, groupValue["tokens"], group === "shadow", state);
    const target = groupTargets[group];
    if (target) {
      target.push(...tokens);
    }
  }
  readType(input["type"], state);
  checkAliases(state);
  return state;
}

function readTokens(group: string, tokensRaw: unknown, themed: boolean, state: ReadState): ReadToken[] {
  if (!Array.isArray(tokensRaw)) {
    throw new TokensError(`$.${group}.tokens`, "must be an array");
  }
  const tokens: ReadToken[] = [];
  for (let index = 0; index < tokensRaw.length; index += 1) {
    const path = `$.${group}.tokens[${index}]`;
    const entry = tokensRaw[index];
    if (!isObject(entry)) {
      throw new TokensError(path, "must be an object");
    }
    const name = entry["name"];
    if (typeof name !== "string" || !IDENTIFIER.test(name)) {
      throw new TokensError(`${path}.name`, IDENT_REASON);
    }
    const value = readValue(entry["value"], `${path}.value`, themed, state, name);
    // The duplicate check runs only after the entry's name and value passed.
    if (state.tokenNames.has(name)) {
      throw new TokensError(`${path}.name`, `duplicate token name "${name}"`);
    }
    state.tokenNames.add(name);
    tokens.push({ name, value });
  }
  return tokens;
}

function readValue(value: unknown, path: string, themed: boolean, state: ReadState, tokenName: string): TokenValue {
  if (typeof value === "string") {
    checkStringValue(value, path, state, tokenName);
    return value;
  }
  if (isObject(value)) {
    if (!themed) {
      throw new TokensError(path, "must be a string (this group has no themes)");
    }
    const members: Record<string, string> = {};
    for (const key of Object.keys(value)) {
      if (!state.themeIds.includes(key)) {
        throw new TokensError(`${path}.${key}`, "is not a declared theme");
      }
      const member = value[key];
      if (typeof member !== "string") {
        throw new TokensError(`${path}.${key}`, "must be a string");
      }
      checkStringValue(member, `${path}.${key}`, state, tokenName);
      members[key] = member;
    }
    if (!has(members, state.baseId)) {
      throw new TokensError(path, `has no value for base theme "${state.baseId}"`);
    }
    return members;
  }
  throw new TokensError(path, "must be a string or an object of strings");
}

function checkStringValue(value: string, path: string, state: ReadState, tokenName: string): void {
  if (value.trim() === "") {
    throw new TokensError(path, "is empty");
  }
  if (value !== value.trim()) {
    throw new TokensError(path, "has leading or trailing whitespace");
  }
  const alias = ALIAS.exec(value);
  if (alias) {
    // An alias stops all further checks on this string; the target is resolved
    // after the whole input has been read, so it may point at a later token.
    state.aliases.push({ target: alias[1] ?? "", path });
    state.aliasTokens.add(tokenName);
    return;
  }
  const lowered = value.toLowerCase();
  if (lowered.includes("var(")) {
    throw new TokensError(path, 'must not contain "var("');
  }
  if (lowered.includes("color-mix(")) {
    throw new TokensError(path, 'must not contain "color-mix("');
  }
  if (value.includes(";")) {
    throw new TokensError(path, 'must not contain ";"');
  }
  if (value.includes("{")) {
    throw new TokensError(path, 'must not contain "{"');
  }
  if (value.includes("}")) {
    throw new TokensError(path, 'must not contain "}"');
  }
  if (value.includes("/*")) {
    throw new TokensError(path, 'must not contain "/*"');
  }
  if (value.includes("\n") || value.includes("\r")) {
    throw new TokensError(path, "must not contain a line break");
  }
}

function readType(typeRaw: unknown, state: ReadState): void {
  if (typeRaw === undefined) return;
  if (!isObject(typeRaw)) {
    throw new TokensError("$.type", "must be an object");
  }
  const families = typeRaw["families"];
  if (families === undefined) return;
  if (!isObject(families)) {
    throw new TokensError("$.type.families", "must be an object");
  }
  for (const key of Object.keys(families)) {
    const path = `$.type.families.${key}`;
    if (!IDENTIFIER.test(key)) {
      throw new TokensError(path, IDENT_REASON);
    }
    const value = families[key];
    if (typeof value !== "string") {
      throw new TokensError(path, "must be a string");
    }
    const tokenName = `font-${key}`;
    checkStringValue(value, path, state, tokenName);
    if (state.tokenNames.has(tokenName)) {
      throw new TokensError(path, `duplicate token name "${tokenName}"`);
    }
    state.tokenNames.add(tokenName);
    state.families.push({ key, value });
  }
}

function checkAliases(state: ReadState): void {
  for (const alias of state.aliases) {
    if (!state.tokenNames.has(alias.target)) {
      throw new TokensError(alias.path, `refers to unknown token "${alias.target}"`);
    }
    if (state.aliasTokens.has(alias.target)) {
      throw new TokensError(alias.path, `refers to "${alias.target}", which is itself an alias`);
    }
  }
}

function banner(version: number): string {
  return [
    "/* SPDX-FileCopyrightText: 2026 Raul Kivi",
    "   SPDX-License-Identifier: MIT",
    "*/",
    `/* Generated from tokens.json (version ${version}) by emit-tokens-css. Do not edit by hand. */`,
    "",
  ].join("\n");
}

function renderValue(value: string): string {
  const alias = ALIAS.exec(value);
  // A value that passed validation can only match ALIAS when it is an alias:
  // every other value was rejected for containing braces.
  if (alias) {
    return `var(--${alias[1] ?? ""})`;
  }
  return value;
}

function resolveThemeValue(token: ReadToken, themeId: string, baseId: string): string {
  const value = token.value;
  if (typeof value === "string") {
    return value;
  }
  if (has(value, themeId)) {
    return value[themeId] ?? "";
  }
  // The base theme's value is guaranteed present by validation; the fallback keeps the type total.
  return value[baseId] ?? "";
}

function plainValue(value: TokenValue): string {
  // readValue rejects object values for unthemed groups, so this is always a string.
  if (typeof value !== "string") {
    throw new TokensError("$", "must be a string");
  }
  return value;
}

function render(state: ReadState): string {
  const blocks: string[] = [];
  for (const themeId of state.themeIds) {
    let block = `html[data-color-mode="${themeId}"] {\n`;
    for (const token of [...state.colorTokens, ...state.shadowTokens]) {
      block += `  --${token.name}:${renderValue(resolveThemeValue(token, themeId, state.baseId))};\n`;
    }
    blocks.push(`${block}}\n`);
  }
  let rootLines = "";
  for (const token of [...state.spacingTokens, ...state.radiusTokens, ...state.sizeTokens]) {
    rootLines += `  --${token.name}:${renderValue(plainValue(token.value))};\n`;
  }
  for (const family of state.families) {
    rootLines += `  --font-${family.key}:${renderValue(family.value)};\n`;
  }
  if (rootLines !== "") {
    blocks.push(`:root {\n${rootLines}}\n`);
  }
  return banner(state.version) + blocks.join("\n");
}