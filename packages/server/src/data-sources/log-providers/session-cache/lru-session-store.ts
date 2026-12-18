// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

export const MAX_ENTRIES_LIMIT = 1_000_000;
export const MAX_WEIGHT_LIMIT = 9_007_199_254_740_991;
export const MAX_KEY_LENGTH = 4_096;
export const MAX_VERSION_LENGTH = 1_048_576;

export interface LruSessionStoreOptions {
  readonly maxEntries: number;
  readonly maxWeight: number;
}

interface StoreEntry<V> {
  readonly version: string;
  readonly value: V;
  readonly weight: number;
}

interface InFlightLoad<V> {
  readonly version: string;
  promise: Promise<V> | null;
}

const OPTIONS_MESSAGE = "options must be an object with maxEntries and maxWeight";
const MAX_ENTRIES_MESSAGE = "maxEntries must be an integer from 1 to 1000000";
const MAX_WEIGHT_MESSAGE = "maxWeight must be an integer from 1 to 9007199254740991";
const KEY_MESSAGE = "key must be a string of 1 to 4096 characters";
const VERSION_MESSAGE = "version must be a string of 1 to 1048576 characters";
const WEIGHT_MESSAGE = "weight must be an integer from 1 to 9007199254740991";

function assertKey(key: string): void {
  if (typeof key !== "string" || key.length < 1 || key.length > MAX_KEY_LENGTH) {
    throw new RangeError(KEY_MESSAGE);
  }
}

function assertVersion(version: string): void {
  if (
    typeof version !== "string" ||
    version.length < 1 ||
    version.length > MAX_VERSION_LENGTH
  ) {
    throw new RangeError(VERSION_MESSAGE);
  }
}

function isValidWeight(weight: number): boolean {
  return (
    typeof weight === "number" &&
    Number.isInteger(weight) &&
    weight >= 1 &&
    weight <= MAX_WEIGHT_LIMIT
  );
}

export class LruSessionStore<V> {
  readonly #maxEntries: number;
  readonly #maxWeight: number;
  // A Map keeps insertion order, so re-inserting a key moves it to the end
  // and the first key is always the least recently used.
  readonly #entries = new Map<string, StoreEntry<V>>();
  readonly #inFlight = new Map<string, InFlightLoad<V>>();
  #totalWeight = 0;

  constructor(options: LruSessionStoreOptions) {
    if (typeof options !== "object" || options === null) {
      throw new RangeError(OPTIONS_MESSAGE);
    }
    const maxEntries = options.maxEntries;
    if (
      typeof maxEntries !== "number" ||
      !Number.isInteger(maxEntries) ||
      maxEntries < 1 ||
      maxEntries > MAX_ENTRIES_LIMIT
    ) {
      throw new RangeError(MAX_ENTRIES_MESSAGE);
    }
    const maxWeight = options.maxWeight;
    if (
      typeof maxWeight !== "number" ||
      !Number.isInteger(maxWeight) ||
      maxWeight < 1 ||
      maxWeight > MAX_WEIGHT_LIMIT
    ) {
      throw new RangeError(MAX_WEIGHT_MESSAGE);
    }
    this.#maxEntries = maxEntries;
    this.#maxWeight = maxWeight;
  }

  get size(): number {
    return this.#entries.size;
  }

  get totalWeight(): number {
    return this.#totalWeight;
  }

  keys(): string[] {
    return Array.from(this.#entries.keys());
  }

  isLoading(key: string): boolean {
    assertKey(key);
    return this.#inFlight.has(key);
  }

  get(key: string, version: string): V | undefined {
    assertKey(key);
    assertVersion(version);
    const entry = this.#consume(key, version);
    return entry === undefined ? undefined : entry.value;
  }

  // The value held or being loaded for exactly this version, without loading
  // anything or dropping an entry of another version (unlike get and load).
  // A held entry becomes the most recent.
  find(key: string, version: string): Promise<V> | undefined {
    assertKey(key);
    assertVersion(version);
    const entry = this.#entries.get(key);
    if (entry !== undefined && entry.version === version) {
      this.#entries.delete(key);
      this.#entries.set(key, entry);
      return Promise.resolve(entry.value);
    }
    const registered = this.#inFlight.get(key);
    return registered !== undefined && registered.version === version && registered.promise !== null ? registered.promise : undefined;
  }

  // The number and total weight of the entries whose version matches.
  tally(matches: (version: string) => boolean): { entries: number; weight: number } {
    let entries = 0;
    let weight = 0;
    for (const entry of this.#entries.values()) {
      if (!matches(entry.version)) continue;
      entries += 1;
      weight += entry.weight;
    }
    return { entries, weight };
  }

  set(key: string, version: string, value: V, weight: number): boolean {
    assertKey(key);
    assertVersion(version);
    if (!isValidWeight(weight)) {
      throw new RangeError(WEIGHT_MESSAGE);
    }
    const existing = this.#entries.get(key);
    if (existing !== undefined) {
      this.#entries.delete(key);
      this.#totalWeight -= existing.weight;
    }
    if (weight > this.#maxWeight) {
      return false;
    }
    this.#entries.set(key, { version, value, weight });
    this.#totalWeight += weight;
    this.#enforceLimits(key);
    return true;
  }

  delete(key: string): boolean {
    assertKey(key);
    // The load, if any, is forgotten even when no entry exists: its result
    // must not land in the store after the caller asked for removal.
    this.#inFlight.delete(key);
    const entry = this.#entries.get(key);
    if (entry === undefined) {
      return false;
    }
    this.#entries.delete(key);
    this.#totalWeight -= entry.weight;
    return true;
  }

  clear(): void {
    this.#entries.clear();
    this.#inFlight.clear();
    this.#totalWeight = 0;
  }

  // Not async: argument errors must surface synchronously, before any
  // loader runs or any promise is handed out.
  load(
    key: string,
    version: string,
    loader: () => Promise<V>,
    weigh: (value: V) => number,
    keep: boolean,
  ): Promise<V> {
    assertKey(key);
    assertVersion(version);
    if (typeof loader !== "function") {
      throw new TypeError("loader must be a function");
    }
    if (typeof weigh !== "function") {
      throw new TypeError("weigh must be a function");
    }
    if (typeof keep !== "boolean") {
      throw new TypeError("keep must be a boolean");
    }

    const held = this.#consume(key, version);
    if (held !== undefined) {
      return Promise.resolve(held.value);
    }
    const registered = this.#inFlight.get(key);
    if (registered !== undefined && registered.version === version && registered.promise !== null) {
      return registered.promise;
    }

    let loaderResult: Promise<V>;
    try {
      loaderResult = Promise.resolve(loader());
    } catch (error) {
      loaderResult = Promise.reject(error);
    }

    const registration: InFlightLoad<V> = { version, promise: null };
    this.#inFlight.set(key, registration);
    const promise = loaderResult.then(
      (value) => {
        // The registration identity is the guard: a load that was replaced,
        // deleted or cleared stores nothing, but its own promise still
        // settles with this load's result.
        if (this.#inFlight.get(key) === registration) {
          this.#inFlight.delete(key);
          if (keep) {
            let weight = Number.NaN;
            try {
              weight = weigh(value);
            } catch {
              // A throwing weigh leaves weight as NaN, so nothing is stored.
            }
            if (isValidWeight(weight)) {
              this.set(key, version, value, weight);
            }
          }
        }
        return value;
      },
      (error: unknown) => {
        if (this.#inFlight.get(key) === registration) {
          this.#inFlight.delete(key);
        }
        throw error;
      },
    );
    // The executor above only runs in a microtask, so the registration is
    // always complete before any continuation can observe it.
    registration.promise = promise;
    return promise;
  }

  // Returns the entry when it matches the version (moved to most recent),
  // deletes a version-mismatched entry, and returns undefined for a miss.
  #consume(key: string, version: string): StoreEntry<V> | undefined {
    const entry = this.#entries.get(key);
    if (entry === undefined) {
      return undefined;
    }
    this.#entries.delete(key);
    if (entry.version !== version) {
      this.#totalWeight -= entry.weight;
      return undefined;
    }
    this.#entries.set(key, entry);
    return entry;
  }

  // Called only right after storing a new entry. The stored entry is the
  // most recent, so it is the last candidate and is protected outright.
  #enforceLimits(protectedKey: string): void {
    while (
      this.#entries.size > this.#maxEntries ||
      this.#totalWeight > this.#maxWeight
    ) {
      if (!this.#evictOldest(protectedKey)) {
        return;
      }
    }
  }

  #evictOldest(protectedKey: string): boolean {
    const iterator = this.#entries.keys();
    const first = iterator.next();
    if (first.done === true) {
      return false;
    }
    const oldestKey = first.value;
    if (oldestKey === protectedKey) {
      return false;
    }
    const entry = this.#entries.get(oldestKey);
    if (entry === undefined) {
      return false;
    }
    this.#entries.delete(oldestKey);
    this.#totalWeight -= entry.weight;
    return true;
  }
}