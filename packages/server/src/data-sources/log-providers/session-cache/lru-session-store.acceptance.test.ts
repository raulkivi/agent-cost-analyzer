// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  LruSessionStore,
  MAX_ENTRIES_LIMIT,
  MAX_KEY_LENGTH,
  MAX_VERSION_LENGTH,
  MAX_WEIGHT_LIMIT,
  type LruSessionStoreOptions,
} from "./lru-session-store.js";

interface Item {
  readonly id: string;
}

const KEY_MSG = "key must be a string of 1 to 4096 characters";
const VERSION_MSG = "version must be a string of 1 to 1048576 characters";
const WEIGHT_MSG = "weight must be an integer from 1 to 9007199254740991";
const ENTRIES_MSG = "maxEntries must be an integer from 1 to 1000000";
const MAX_WEIGHT_MSG = "maxWeight must be an integer from 1 to 9007199254740991";
const OPTIONS_MSG = "options must be an object with maxEntries and maxWeight";

function item(id: string): Item {
  return { id };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Counts calls so tests need no mocking library.
function countingLoader<T>(promise: Promise<T>) {
  const state = { calls: 0 };
  const loader = (): Promise<T> => {
    state.calls += 1;
    return promise;
  };
  return { state, loader };
}

function makeStore(maxEntries: number, maxWeight: number): LruSessionStore<Item> {
  return new LruSessionStore<Item>({ maxEntries, maxWeight });
}

function put(
  store: LruSessionStore<Item>,
  key: string,
  weight: number,
  version = "v1",
): Item {
  const value = item(`${key}-${version}`);
  store.set(key, version, value, weight);
  return value;
}

function expectError(
  fn: () => unknown,
  type: ErrorConstructor,
  message: string,
): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(type);
  expect(caught instanceof Error ? caught.message : undefined).toBe(message);
}

function expectRange(fn: () => unknown, message: string): void {
  expectError(fn, RangeError, message);
}

function badOptions(value: unknown): LruSessionStoreOptions {
  return value as LruSessionStoreOptions;
}

function asString(value: unknown): string {
  return value as string;
}

function asNumber(value: unknown): number {
  return value as number;
}

function asLoader(value: unknown): () => Promise<Item> {
  return value as () => Promise<Item>;
}

function asWeigh(value: unknown): (value: Item) => number {
  return value as (value: Item) => number;
}

function asBoolean(value: unknown): boolean {
  return value as boolean;
}

const okLoader = (): Promise<Item> => Promise.resolve(item("x"));
const okWeigh = (): number => 1;

describe("constants", () => {
  it("exports the documented limits", () => {
    expect(MAX_ENTRIES_LIMIT).toBe(1000000);
    expect(MAX_WEIGHT_LIMIT).toBe(9007199254740991);
    expect(MAX_KEY_LENGTH).toBe(4096);
    expect(MAX_VERSION_LENGTH).toBe(1048576);
  });
});

describe("constructor", () => {
  it("LS1 accepts the smallest and the largest options", () => {
    expect(() => makeStore(1, 1)).not.toThrow();
    expect(() => makeStore(1000000, 9007199254740991)).not.toThrow();
  });

  it("LS4 rejects options null and undefined", () => {
    expectRange(() => new LruSessionStore(badOptions(null)), OPTIONS_MSG);
    expectRange(() => new LruSessionStore(badOptions(undefined)), OPTIONS_MSG);
  });

  it.each([5, "options", true])("rejects non-object options %s", (options) => {
    expectRange(() => new LruSessionStore(badOptions(options)), OPTIONS_MSG);
  });

  it("rejects a missing maxEntries and a missing maxWeight", () => {
    expectRange(() => new LruSessionStore(badOptions({ maxWeight: 5 })), ENTRIES_MSG);
    expectRange(
      () => new LruSessionStore(badOptions({ maxEntries: 5 })),
      MAX_WEIGHT_MSG,
    );
  });

  it("checks maxEntries before maxWeight", () => {
    expectRange(
      () => new LruSessionStore(badOptions({ maxEntries: 0, maxWeight: 0 })),
      ENTRIES_MSG,
    );
  });
});

describe("constructor argument table", () => {
  it.each([
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    1000001,
    1e20,
    -1e20,
    "10",
    10n,
    null,
    undefined,
  ])("LS2 maxEntries %s", (maxEntries) => {
    expectRange(
      () => new LruSessionStore(badOptions({ maxEntries, maxWeight: 10 })),
      ENTRIES_MSG,
    );
  });

  it.each([
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    9007199254740992,
    1e20,
    -1e20,
    "10",
    10n,
    null,
    undefined,
  ])("LS3 maxWeight %s", (maxWeight) => {
    expectRange(
      () => new LruSessionStore(badOptions({ maxEntries: 5, maxWeight })),
      MAX_WEIGHT_MSG,
    );
  });
});

describe("basic state", () => {
  it("LS5 starts empty", () => {
    const store = makeStore(3, 10);
    expect(store.size).toBe(0);
    expect(store.totalWeight).toBe(0);
    expect(store.keys()).toEqual([]);
  });

  it("LS6 stores and returns the same reference", () => {
    const store = makeStore(3, 10);
    const obj = item("o");
    expect(store.set("a", "v1", obj, 3)).toBe(true);
    expect(store.get("a", "v1")).toBe(obj);
    expect(store.size).toBe(1);
    expect(store.totalWeight).toBe(3);
  });

  it("LS7 get with another version drops the entry", () => {
    const store = makeStore(3, 10);
    put(store, "a", 3);
    expect(store.get("a", "v2")).toBeUndefined();
    expect(store.size).toBe(0);
    expect(store.totalWeight).toBe(0);
    expect(store.get("a", "v1")).toBeUndefined();
  });

  it("LS8 get of a missing key changes nothing", () => {
    const store = makeStore(3, 10);
    put(store, "a", 1);
    put(store, "b", 1);
    expect(store.get("missing", "v1")).toBeUndefined();
    expect(store.keys()).toEqual(["a", "b"]);
    expect(store.totalWeight).toBe(2);
  });

  it("keys() returns a new array each time", () => {
    const store = makeStore(3, 10);
    put(store, "a", 1);
    const first = store.keys();
    first.push("zzz");
    expect(store.keys()).toEqual(["a"]);
    expect(store.keys()).not.toBe(store.keys());
  });

  it("LS20 delete returns true then false and releases the weight", () => {
    const store = makeStore(3, 10);
    put(store, "a", 4);
    put(store, "b", 2);
    expect(store.delete("a")).toBe(true);
    expect(store.totalWeight).toBe(2);
    expect(store.delete("a")).toBe(false);
    expect(store.totalWeight).toBe(2);
    expect(store.keys()).toEqual(["b"]);
  });

  it("LS21 clear empties the store", () => {
    const store = makeStore(5, 100);
    put(store, "a", 1);
    put(store, "b", 2);
    put(store, "c", 3);
    store.clear();
    expect(store.size).toBe(0);
    expect(store.totalWeight).toBe(0);
    expect(store.keys()).toEqual([]);
  });

  it("accepts the largest weight into a store with the largest budget", () => {
    const store = makeStore(2, 9007199254740991);
    expect(store.set("a", "v1", item("a"), 9007199254740991)).toBe(true);
    expect(store.totalWeight).toBe(9007199254740991);
    expect(store.keys()).toEqual(["a"]);
  });
});

describe("recency and eviction", () => {
  it("LS9 a get that returns a value moves the entry to most recent", () => {
    const store = makeStore(3, 100);
    put(store, "a", 1);
    put(store, "b", 1);
    put(store, "c", 1);
    expect(store.get("a", "v1")).toEqual(item("a-v1"));
    expect(store.keys()).toEqual(["b", "c", "a"]);
    put(store, "d", 1);
    expect(store.keys()).toEqual(["c", "a", "d"]);
  });

  it("a get that returns undefined does not move anything", () => {
    const store = makeStore(3, 100);
    put(store, "a", 1);
    put(store, "b", 1);
    store.get("c", "v1");
    expect(store.keys()).toEqual(["a", "b"]);
  });

  it("LS10 evicts the oldest first when over the entry count", () => {
    const store = makeStore(2, 100);
    put(store, "a", 1);
    put(store, "b", 1);
    put(store, "c", 1);
    expect(store.keys()).toEqual(["b", "c"]);
  });

  it("LS11 overwriting a key moves it to most recent with the new weight", () => {
    const store = makeStore(5, 100);
    put(store, "a", 2, "v1");
    put(store, "b", 1);
    const replacement = item("new");
    store.set("a", "v2", replacement, 5);
    expect(store.keys()).toEqual(["b", "a"]);
    expect(store.totalWeight).toBe(6);
    expect(store.get("a", "v2")).toBe(replacement);
    expect(store.get("a", "v1")).toBeUndefined();
  });

  it("overwriting with the same version also moves the key to the end", () => {
    const store = makeStore(3, 100);
    put(store, "a", 1);
    put(store, "b", 1);
    put(store, "c", 1);
    put(store, "a", 1);
    expect(store.keys()).toEqual(["b", "c", "a"]);
    expect(store.size).toBe(3);
  });

  it("LS12 evicts by weight, oldest first", () => {
    const store = makeStore(10, 10);
    put(store, "a", 4);
    put(store, "b", 4);
    put(store, "c", 5);
    expect(store.keys()).toEqual(["b", "c"]);
    expect(store.totalWeight).toBe(9);
  });

  it("LS13 a stored entry at the whole budget evicts everything else", () => {
    const store = makeStore(10, 10);
    put(store, "a", 3);
    put(store, "b", 3);
    put(store, "c", 10);
    expect(store.keys()).toEqual(["c"]);
    expect(store.totalWeight).toBe(10);
  });

  it("LS14 an entry heavier than the budget is refused and its old entry removed", () => {
    const store = makeStore(10, 10);
    put(store, "a", 2);
    put(store, "b", 2);
    expect(store.set("a", "v2", item("x"), 11)).toBe(false);
    expect(store.keys()).toEqual(["b"]);
    expect(store.totalWeight).toBe(2);
    expect(store.get("a", "v2")).toBeUndefined();
  });

  it("LS15 an entry exactly at the budget is stored", () => {
    const store = makeStore(10, 10);
    expect(store.set("a", "v1", item("x"), 10)).toBe(true);
    expect(store.keys()).toEqual(["a"]);
  });

  it("LS22 maxEntries 1 keeps only the latest", () => {
    const store = makeStore(1, 100);
    put(store, "a", 1);
    put(store, "b", 1);
    expect(store.keys()).toEqual(["b"]);
  });

  it("one set can evict several entries for both limits at once", () => {
    const store = makeStore(3, 10);
    put(store, "a", 1);
    put(store, "b", 1);
    put(store, "c", 1);
    put(store, "d", 9);
    expect(store.keys()).toEqual(["c", "d"]);
    expect(store.totalWeight).toBe(10);
  });

  it("entry count binds before weight when weights are small", () => {
    const store = makeStore(2, 1000);
    put(store, "a", 1);
    put(store, "b", 1);
    put(store, "c", 1);
    expect(store.size).toBe(2);
    expect(store.totalWeight).toBe(2);
  });

  it("weight binds before entry count when entries are few", () => {
    const store = makeStore(100, 5);
    put(store, "a", 3);
    put(store, "b", 3);
    expect(store.keys()).toEqual(["b"]);
    expect(store.totalWeight).toBe(3);
  });

  it("recency from a get decides who is evicted by weight", () => {
    const store = makeStore(10, 6);
    put(store, "a", 3);
    put(store, "b", 3);
    store.get("a", "v1");
    put(store, "c", 3);
    expect(store.keys()).toEqual(["a", "c"]);
  });

  it("a stale get that deletes releases weight so nothing else is evicted", () => {
    const store = makeStore(10, 6);
    put(store, "a", 3);
    put(store, "b", 3);
    store.get("a", "v2");
    put(store, "c", 3);
    expect(store.keys()).toEqual(["b", "c"]);
  });
});

describe("argument checks", () => {
  type Call = (store: LruSessionStore<Item>, key: string) => unknown;
  const keyCalls: readonly [string, Call][] = [
    ["get", (s, k) => s.get(k, "v1")],
    ["set", (s, k) => s.set(k, "v1", item("x"), 1)],
    ["delete", (s, k) => s.delete(k)],
    ["isLoading", (s, k) => s.isLoading(k)],
    ["load", (s, k) => s.load(k, "v1", okLoader, okWeigh, true)],
  ];
  const badKeys: readonly [string, unknown][] = [
    ["empty", ""],
    ["4097 characters", "k".repeat(4097)],
    ["number 5", 5],
    ["null", null],
    ["undefined", undefined],
  ];
  const keyCases = keyCalls.flatMap(([method, call]) =>
    badKeys.map(([label, key]) => ({ title: `${method} with key ${label}`, call, key })),
  );

  it.each(keyCases)("LS17 $title throws the key message", ({ call, key }) => {
    const store = makeStore(3, 10);
    expectRange(() => call(store, asString(key)), KEY_MSG);
    expect(store.size).toBe(0);
  });

  it.each(keyCalls)("LS18 %s accepts a key of 4096 characters", async (_m, call) => {
    const store = makeStore(3, 10);
    const result = call(store, "k".repeat(4096));
    if (result instanceof Promise) {
      await result;
    }
    expect(store.size).toBeLessThanOrEqual(1);
  });

  it("LS18 a 4096-character key can be stored and read back", () => {
    const store = makeStore(3, 10);
    const key = "k".repeat(4096);
    const value = item("long");
    expect(store.set(key, "v1", value, 1)).toBe(true);
    expect(store.get(key, "v1")).toBe(value);
    expect(store.keys()).toEqual([key]);
  });

  type VersionCall = (store: LruSessionStore<Item>, version: string) => unknown;
  const versionCalls: readonly [string, VersionCall][] = [
    ["get", (s, v) => s.get("a", v)],
    ["set", (s, v) => s.set("a", v, item("x"), 1)],
    ["load", (s, v) => s.load("a", v, okLoader, okWeigh, true)],
  ];
  const badVersions: readonly [string, unknown][] = [
    ["empty", ""],
    ["1048577 characters", "v".repeat(1048577)],
    ["number 5", 5],
    ["null", null],
    ["undefined", undefined],
  ];
  const versionCases = versionCalls.flatMap(([method, call]) =>
    badVersions.map(([label, version]) => ({
      title: `${method} with version ${label}`,
      call,
      version,
    })),
  );

  it.each(versionCases)(
    "LS19 $title throws the version message",
    ({ call, version }) => {
      const store = makeStore(3, 10);
      expectRange(() => call(store, asString(version)), VERSION_MSG);
    },
  );

  it.each(versionCalls)(
    "LS19 %s accepts a version of 1048576 characters",
    async (_m, call) => {
      const store = makeStore(3, 10);
      const result = call(store, "v".repeat(1048576));
      if (result instanceof Promise) {
        await result;
      }
      expect(store.size).toBeLessThanOrEqual(1);
    },
  );

  it.each([
    0,
    -1,
    2.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    1e20,
    -1e20,
    9007199254740992,
    "3",
    3n,
    null,
    undefined,
  ])("LS16 set rejects weight %s and leaves the store unchanged", (weight) => {
    const store = makeStore(5, 10);
    const old = put(store, "a", 2);
    put(store, "b", 1);
    expectRange(() => store.set("a", "v2", item("y"), asNumber(weight)), WEIGHT_MSG);
    expect(store.get("a", "v1")).toBe(old);
    expect(store.totalWeight).toBe(3);
    expect(store.keys()).toEqual(["b", "a"]);
  });

  it("set accepts weight 1", () => {
    const store = makeStore(5, 10);
    expect(store.set("a", "v1", item("x"), 1)).toBe(true);
  });

  it("an invalid argument to get does not change the entry or recency", () => {
    const store = makeStore(5, 10);
    put(store, "a", 1);
    put(store, "b", 1);
    expectRange(() => store.get("a", ""), VERSION_MSG);
    expect(store.keys()).toEqual(["a", "b"]);
    expect(store.get("a", "v1")).toEqual(item("a-v1"));
  });

  it("checks key before version", () => {
    const store = makeStore(5, 10);
    expectRange(() => store.get("", ""), KEY_MSG);
    expectRange(() => store.set("", "", item("x"), 0), KEY_MSG);
  });

  it("set checks version before weight", () => {
    const store = makeStore(5, 10);
    expectRange(() => store.set("a", "", item("x"), 0), VERSION_MSG);
  });

  it("load checks key, then version, then loader, weigh and keep", () => {
    const store = makeStore(5, 10);
    expectRange(
      () => store.load("", "v1", asLoader(5), asWeigh("x"), asBoolean(1)),
      KEY_MSG,
    );
    expectRange(
      () => store.load("a", "", asLoader(5), asWeigh("x"), asBoolean(1)),
      VERSION_MSG,
    );
    expectError(
      () => store.load("a", "v1", asLoader(5), asWeigh("x"), asBoolean(1)),
      TypeError,
      "loader must be a function",
    );
    expectError(
      () => store.load("a", "v1", okLoader, asWeigh("x"), asBoolean(1)),
      TypeError,
      "weigh must be a function",
    );
    expectError(
      () => store.load("a", "v1", okLoader, okWeigh, asBoolean(1)),
      TypeError,
      "keep must be a boolean",
    );
    expect(store.isLoading("a")).toBe(false);
  });

  it.each([5, "f", null, undefined, {}])(
    "LS38 load rejects loader %s with a TypeError",
    (loader) => {
      const store = makeStore(5, 10);
      expectError(
        () => store.load("a", "v1", asLoader(loader), okWeigh, true),
        TypeError,
        "loader must be a function",
      );
      expect(store.isLoading("a")).toBe(false);
    },
  );

  it.each(["x", 5, null, undefined, {}])(
    "LS38 load rejects weigh %s with a TypeError",
    (weigh) => {
      const store = makeStore(5, 10);
      expectError(
        () => store.load("a", "v1", okLoader, asWeigh(weigh), true),
        TypeError,
        "weigh must be a function",
      );
      expect(store.isLoading("a")).toBe(false);
    },
  );

  it.each([1, 0, "true", null, undefined])(
    "LS38 load rejects keep %s with a TypeError",
    (keep) => {
      const store = makeStore(5, 10);
      expectError(
        () => store.load("a", "v1", okLoader, okWeigh, asBoolean(keep)),
        TypeError,
        "keep must be a boolean",
      );
      expect(store.isLoading("a")).toBe(false);
    },
  );

  it("load validates weigh even when keep is false", () => {
    const store = makeStore(5, 10);
    expectError(
      () => store.load("a", "v1", okLoader, asWeigh("x"), false),
      TypeError,
      "weigh must be a function",
    );
  });

  it("LS39 load with an invalid key throws synchronously and never calls the loader", () => {
    const store = makeStore(5, 10);
    const state = { calls: 0 };
    const loader = (): Promise<Item> => {
      state.calls += 1;
      return Promise.resolve(item("x"));
    };
    expectRange(() => store.load("", "v1", loader, okWeigh, true), KEY_MSG);
    expect(state.calls).toBe(0);
  });

  it("an invalid load argument does not touch a held entry's recency", () => {
    const store = makeStore(5, 10);
    put(store, "a", 1);
    put(store, "b", 1);
    expectError(
      () => store.load("a", "v1", asLoader(5), okWeigh, true),
      TypeError,
      "loader must be a function",
    );
    expect(store.keys()).toEqual(["a", "b"]);
  });
});

describe("load", () => {
  it("LS23 loads, weighs once and stores", async () => {
    const store = makeStore(5, 10);
    const obj = item("o");
    const loaded = countingLoader(Promise.resolve(obj));
    const weighed: Item[] = [];
    const result = await store.load(
      "a",
      "v1",
      loaded.loader,
      (value) => {
        weighed.push(value);
        return 4;
      },
      true,
    );
    expect(loaded.state.calls).toBe(1);
    expect(result).toBe(obj);
    expect(weighed).toHaveLength(1);
    expect(weighed[0]).toBe(obj);
    expect(store.get("a", "v1")).toBe(obj);
    expect(store.totalWeight).toBe(4);
    expect(store.isLoading("a")).toBe(false);
  });

  it("LS24 a hit does not call the loader and refreshes recency", async () => {
    const store = makeStore(5, 10);
    const held = put(store, "a", 1);
    put(store, "b", 1);
    const loaded = countingLoader(Promise.resolve(item("other")));
    const result = await store.load("a", "v1", loaded.loader, okWeigh, true);
    expect(loaded.state.calls).toBe(0);
    expect(result).toBe(held);
    expect(store.keys()).toEqual(["b", "a"]);
  });

  it("a hit does not call weigh", async () => {
    const store = makeStore(5, 10);
    put(store, "a", 1);
    const seen: Item[] = [];
    await store.load(
      "a",
      "v1",
      okLoader,
      (value) => {
        seen.push(value);
        return 1;
      },
      true,
    );
    expect(seen).toHaveLength(0);
  });

  it("LS25 concurrent callers share one load and one promise", async () => {
    const store = makeStore(5, 10);
    const d = deferred<Item>();
    const loaded = countingLoader(d.promise);
    const p1 = store.load("a", "v1", loaded.loader, okWeigh, true);
    const p2 = store.load("a", "v1", loaded.loader, okWeigh, true);
    expect(loaded.state.calls).toBe(1);
    expect(p2).toBe(p1);
    expect(store.isLoading("a")).toBe(true);
    const obj = item("o");
    d.resolve(obj);
    expect(await p1).toBe(obj);
    expect(await p2).toBe(obj);
    expect(store.size).toBe(1);
    expect(store.isLoading("a")).toBe(false);
  });

  it("a second caller with a different loader still gets the first load's promise", async () => {
    const store = makeStore(5, 10);
    const d = deferred<Item>();
    const first = countingLoader(d.promise);
    const second = countingLoader(Promise.resolve(item("never")));
    const p1 = store.load("a", "v1", first.loader, okWeigh, true);
    const p2 = store.load("a", "v1", second.loader, okWeigh, true);
    expect(p2).toBe(p1);
    expect(second.state.calls).toBe(0);
    d.resolve(item("o"));
    await p1;
    expect(store.get("a", "v1")).toEqual(item("o"));
  });

  it("LS26 a rejection is not cached and the next load calls the loader again", async () => {
    const store = makeStore(5, 10);
    const e = new Error("boom");
    const d = deferred<Item>();
    const first = countingLoader(d.promise);
    const p = store.load("a", "v1", first.loader, okWeigh, true);
    const assertion = expect(p).rejects.toBe(e);
    d.reject(e);
    await assertion;
    expect(store.size).toBe(0);
    expect(store.isLoading("a")).toBe(false);
    const second = countingLoader(Promise.resolve(item("ok")));
    const result = await store.load("a", "v1", second.loader, okWeigh, true);
    expect(second.state.calls).toBe(1);
    expect(result).toEqual(item("ok"));
    expect(store.get("a", "v1")).toEqual(item("ok"));
  });

  it("LS27 a synchronous throw becomes a rejected promise", async () => {
    const store = makeStore(5, 10);
    const e = new Error("sync");
    // A synchronous throw from load itself would fail the test here.
    const promise = store.load(
      "a",
      "v1",
      () => {
        throw e;
      },
      okWeigh,
      true,
    );
    await expect(promise).rejects.toBe(e);
    expect(store.size).toBe(0);
    expect(store.isLoading("a")).toBe(false);
  });

  it("LS28 a failed load does not change recency", async () => {
    const store = makeStore(5, 10);
    put(store, "a", 1);
    put(store, "b", 1);
    const e = new Error("no");
    const p = store.load("c", "v1", () => Promise.reject(e), okWeigh, true);
    await expect(p).rejects.toBe(e);
    expect(store.keys()).toEqual(["a", "b"]);
  });

  it("LS29 keep false resolves the value and stores nothing", async () => {
    const store = makeStore(5, 10);
    const obj = item("o");
    const weighed: Item[] = [];
    const result = await store.load(
      "a",
      "v1",
      () => Promise.resolve(obj),
      (value) => {
        weighed.push(value);
        return 1;
      },
      false,
    );
    expect(result).toBe(obj);
    expect(store.size).toBe(0);
    expect(weighed).toHaveLength(0);
  });

  it("LS30 a later caller joining a keep-false load does not make it store", async () => {
    const store = makeStore(5, 10);
    const d = deferred<Item>();
    const loaded = countingLoader(d.promise);
    const p1 = store.load("a", "v1", loaded.loader, okWeigh, false);
    const p2 = store.load("a", "v1", loaded.loader, okWeigh, true);
    expect(p2).toBe(p1);
    expect(loaded.state.calls).toBe(1);
    d.resolve(item("o"));
    await p1;
    expect(store.size).toBe(0);
  });

  it("a later keep-false caller joining a keep-true load does not stop it storing", async () => {
    const store = makeStore(5, 10);
    const d = deferred<Item>();
    const p1 = store.load("a", "v1", () => d.promise, okWeigh, true);
    const p2 = store.load("a", "v1", () => d.promise, okWeigh, false);
    expect(p2).toBe(p1);
    d.resolve(item("o"));
    await p1;
    expect(store.size).toBe(1);
  });

  it("LS31 a newer version supersedes an older in-flight load", async () => {
    const store = makeStore(5, 10);
    const d1 = deferred<Item>();
    const d2 = deferred<Item>();
    const shared = { calls: 0 };
    const p1 = store.load(
      "k",
      "v1",
      () => {
        shared.calls += 1;
        return d1.promise;
      },
      okWeigh,
      true,
    );
    const p2 = store.load(
      "k",
      "v2",
      () => {
        shared.calls += 1;
        return d2.promise;
      },
      okWeigh,
      true,
    );
    expect(shared.calls).toBe(2);
    expect(p2).not.toBe(p1);
    const x1 = item("X1");
    const x2 = item("X2");
    d2.resolve(x2);
    expect(await p2).toBe(x2);
    expect(store.get("k", "v2")).toBe(x2);
    d1.resolve(x1);
    expect(await p1).toBe(x1);
    expect(store.keys()).toEqual(["k"]);
    expect(store.get("k", "v2")).toBe(x2);
    expect(store.get("k", "v1")).toBeUndefined();
  });

  it("LS32 the older load finishing first stores nothing and leaves the newer registered", async () => {
    const store = makeStore(5, 10);
    const d1 = deferred<Item>();
    const d2 = deferred<Item>();
    const p1 = store.load("k", "v1", () => d1.promise, okWeigh, true);
    const p2 = store.load("k", "v2", () => d2.promise, okWeigh, true);
    const x1 = item("X1");
    const x2 = item("X2");
    d1.resolve(x1);
    expect(await p1).toBe(x1);
    expect(store.size).toBe(0);
    expect(store.isLoading("k")).toBe(true);
    d2.resolve(x2);
    expect(await p2).toBe(x2);
    expect(store.get("k", "v2")).toBe(x2);
    expect(store.isLoading("k")).toBe(false);
  });

  it("a superseded load's result does not change recency", async () => {
    const store = makeStore(5, 100);
    put(store, "x", 1);
    const d1 = deferred<Item>();
    const d2 = deferred<Item>();
    const p1 = store.load("k", "v1", () => d1.promise, okWeigh, true);
    const p2 = store.load("k", "v2", () => d2.promise, okWeigh, true);
    d2.resolve(item("X2"));
    await p2;
    put(store, "y", 1);
    expect(store.keys()).toEqual(["x", "k", "y"]);
    d1.resolve(item("X1"));
    await p1;
    expect(store.keys()).toEqual(["x", "k", "y"]);
  });

  it("a superseded load that fails does not unregister the newer load", async () => {
    const store = makeStore(5, 10);
    const d1 = deferred<Item>();
    const d2 = deferred<Item>();
    const e = new Error("old");
    const p1 = store.load("k", "v1", () => d1.promise, okWeigh, true);
    const p2 = store.load("k", "v2", () => d2.promise, okWeigh, true);
    const assertion = expect(p1).rejects.toBe(e);
    d1.reject(e);
    await assertion;
    expect(store.isLoading("k")).toBe(true);
    d2.resolve(item("X2"));
    await p2;
    expect(store.get("k", "v2")).toEqual(item("X2"));
  });

  it("re-requesting the older version after supersession starts a new load", async () => {
    const store = makeStore(5, 10);
    const d1 = deferred<Item>();
    const d2 = deferred<Item>();
    const d3 = deferred<Item>();
    const shared = { calls: 0 };
    const make = (d: { promise: Promise<Item> }) => () => {
      shared.calls += 1;
      return d.promise;
    };
    const p1 = store.load("k", "v1", make(d1), okWeigh, true);
    const p2 = store.load("k", "v2", make(d2), okWeigh, true);
    const p3 = store.load("k", "v1", make(d3), okWeigh, true);
    expect(shared.calls).toBe(3);
    expect(p3).not.toBe(p1);
    expect(p3).not.toBe(p2);
    d3.resolve(item("X3"));
    await p3;
    expect(store.get("k", "v1")).toEqual(item("X3"));
    d1.resolve(item("X1"));
    d2.resolve(item("X2"));
    await Promise.all([p1, p2]);
    expect(store.get("k", "v1")).toEqual(item("X3"));
    expect(store.get("k", "v2")).toBeUndefined();
  });

  it("different keys load independently", async () => {
    const store = makeStore(5, 10);
    const da = deferred<Item>();
    const db = deferred<Item>();
    const pa = store.load("a", "v1", () => da.promise, okWeigh, true);
    const pb = store.load("b", "v1", () => db.promise, okWeigh, true);
    expect(pa).not.toBe(pb);
    db.resolve(item("B"));
    await pb;
    expect(store.keys()).toEqual(["b"]);
    expect(store.isLoading("a")).toBe(true);
    da.resolve(item("A"));
    await pa;
    expect(store.keys()).toEqual(["b", "a"]);
  });

  it("LS33 delete forgets the in-flight load", async () => {
    const store = makeStore(5, 10);
    const d = deferred<Item>();
    const p = store.load("a", "v1", () => d.promise, okWeigh, true);
    expect(store.isLoading("a")).toBe(true);
    expect(store.delete("a")).toBe(false);
    expect(store.isLoading("a")).toBe(false);
    const obj = item("o");
    d.resolve(obj);
    expect(await p).toBe(obj);
    expect(store.size).toBe(0);
  });

  it("delete of a held key during a load removes both", async () => {
    const store = makeStore(5, 10);
    const d = deferred<Item>();
    const p = store.load("a", "v2", () => d.promise, okWeigh, true);
    put(store, "a", 1, "v1");
    expect(store.delete("a")).toBe(true);
    expect(store.isLoading("a")).toBe(false);
    d.resolve(item("o"));
    await p;
    expect(store.size).toBe(0);
  });

  it("a load started after delete is the one that counts, not the forgotten one", async () => {
    const store = makeStore(5, 10);
    const d1 = deferred<Item>();
    const d2 = deferred<Item>();
    const p1 = store.load("a", "v1", () => d1.promise, okWeigh, true);
    store.delete("a");
    const p2 = store.load("a", "v1", () => d2.promise, okWeigh, true);
    expect(p2).not.toBe(p1);
    d1.resolve(item("old"));
    await p1;
    expect(store.size).toBe(0);
    expect(store.isLoading("a")).toBe(true);
    d2.resolve(item("new"));
    await p2;
    expect(store.get("a", "v1")).toEqual(item("new"));
  });

  it("LS34 clear forgets every in-flight load", async () => {
    const store = makeStore(5, 10);
    const da = deferred<Item>();
    const db = deferred<Item>();
    const pa = store.load("a", "v1", () => da.promise, okWeigh, true);
    const pb = store.load("b", "v1", () => db.promise, okWeigh, true);
    store.clear();
    expect(store.isLoading("a")).toBe(false);
    expect(store.isLoading("b")).toBe(false);
    const oa = item("A");
    const ob = item("B");
    da.resolve(oa);
    db.resolve(ob);
    expect(await pa).toBe(oa);
    expect(await pb).toBe(ob);
    expect(store.size).toBe(0);
  });

  it.each([
    ["LS35 weight 0", 0],
    ["LS35 weight 2.5", 2.5],
    ["LS35 weight 1e20", 1e20],
    ["weight -1", -1],
    ["weight NaN", Number.NaN],
    ["weight Infinity", Number.POSITIVE_INFINITY],
  ])("%s from weigh stores nothing but resolves the value", async (_n, weight) => {
    const store = makeStore(5, 10);
    const obj = item("o");
    const result = await store.load("a", "v1", () => Promise.resolve(obj), () => weight, true);
    expect(result).toBe(obj);
    expect(store.size).toBe(0);
    expect(store.totalWeight).toBe(0);
  });

  it("LS35 invalid weights in sequence on the same key", async () => {
    const store = makeStore(5, 10);
    for (const weight of [0, 2.5, 1e20]) {
      const obj = item(`o${weight}`);
      const result = await store.load("a", "v1", () => Promise.resolve(obj), () => weight, true);
      expect(result).toBe(obj);
      expect(store.size).toBe(0);
    }
  });

  it("LS36 a throwing weigh resolves the value and stores nothing", async () => {
    const store = makeStore(5, 10);
    const obj = item("o");
    const result = await store.load(
      "a",
      "v1",
      () => Promise.resolve(obj),
      () => {
        throw new Error("weigh failed");
      },
      true,
    );
    expect(result).toBe(obj);
    expect(store.size).toBe(0);
    expect(store.isLoading("a")).toBe(false);
  });

  it("LS37 a weight above maxWeight resolves the value and stores nothing", async () => {
    const store = makeStore(5, 10);
    const obj = item("o");
    const result = await store.load("a", "v1", () => Promise.resolve(obj), () => 11, true);
    expect(result).toBe(obj);
    expect(store.size).toBe(0);
  });

  it("a weight exactly at maxWeight is stored", async () => {
    const store = makeStore(5, 10);
    await store.load("a", "v1", () => Promise.resolve(item("o")), () => 10, true);
    expect(store.keys()).toEqual(["a"]);
    expect(store.totalWeight).toBe(10);
  });

  it("LS40 get never returns an in-flight value", () => {
    const store = makeStore(5, 10);
    const d = deferred<Item>();
    store.load("a", "v1", () => d.promise, okWeigh, true);
    expect(store.get("a", "v1")).toBeUndefined();
    expect(store.size).toBe(0);
  });

  it("LS41 a load of a new version drops the stale entry at once", () => {
    const store = makeStore(5, 10);
    put(store, "a", 2, "v1");
    const d = deferred<Item>();
    const loaded = countingLoader(d.promise);
    store.load("a", "v2", loaded.loader, okWeigh, true);
    expect(store.size).toBe(0);
    expect(store.totalWeight).toBe(0);
    expect(loaded.state.calls).toBe(1);
  });

  it("LS42 a load that stores evicts the oldest entry", async () => {
    const store = makeStore(2, 100);
    put(store, "a", 1);
    put(store, "b", 1);
    await store.load("c", "v1", () => Promise.resolve(item("c")), okWeigh, true);
    expect(store.keys()).toEqual(["b", "c"]);
  });

  it("LS43 a load hit counts as a use for eviction", async () => {
    const store = makeStore(2, 100);
    put(store, "a", 1);
    put(store, "b", 1);
    await store.load("a", "v1", okLoader, okWeigh, true);
    put(store, "c", 1);
    expect(store.keys()).toEqual(["a", "c"]);
  });

  it("LS44 a set during a load does not cancel it", async () => {
    const store = makeStore(5, 10);
    const d = deferred<Item>();
    const p = store.load("a", "v2", () => d.promise, okWeigh, true);
    store.set("a", "v1", item("y"), 1);
    expect(store.isLoading("a")).toBe(true);
    const x = item("X");
    d.resolve(x);
    await p;
    expect(store.get("a", "v2")).toBe(x);
    expect(store.keys()).toEqual(["a"]);
    expect(store.get("a", "v1")).toBeUndefined();
  });

  it("a settled load is no longer in flight, so the next miss loads again", async () => {
    const store = makeStore(5, 10);
    const first = countingLoader(Promise.resolve(item("one")));
    await store.load("a", "v1", first.loader, okWeigh, false);
    const second = countingLoader(Promise.resolve(item("two")));
    const result = await store.load("a", "v1", second.loader, okWeigh, false);
    expect(first.state.calls).toBe(1);
    expect(second.state.calls).toBe(1);
    expect(result).toEqual(item("two"));
  });

  it("a stored load result is visible as soon as its promise settles", async () => {
    const store = makeStore(5, 10);
    const d = deferred<Item>();
    const p = store.load("a", "v1", () => d.promise, () => 7, true);
    d.resolve(item("o"));
    await p;
    expect(store.totalWeight).toBe(7);
    expect(store.get("a", "v1")).toEqual(item("o"));
  });
});

describe("properties", () => {
  it("constructor accepts exactly the documented ranges", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1000000 }),
        fc.integer({ min: 1, max: 1_000_000_000 }),
        (maxEntries, maxWeight) => {
          expect(() => makeStore(maxEntries, maxWeight)).not.toThrow();
        },
      ),
      { numRuns: 100 },
    );
    fc.assert(
      fc.property(fc.integer({ min: 1000001, max: 2_000_000_000 }), (maxEntries) => {
        expectRange(() => makeStore(maxEntries, 10), ENTRIES_MSG);
      }),
      { numRuns: 100 },
    );
    fc.assert(
      fc.property(fc.integer({ min: -2_000_000_000, max: 0 }), (maxEntries) => {
        expectRange(() => makeStore(maxEntries, 10), ENTRIES_MSG);
      }),
      { numRuns: 100 },
    );
  });

  type Op =
    | { kind: "set"; key: string; version: string; weight: number }
    | { kind: "get"; key: string; version: string }
    | { kind: "delete"; key: string }
    | { kind: "clear" }
    | { kind: "load"; key: string; version: string; keep: boolean; weight: number };

  const keyArb = fc.constantFrom("a", "b", "c", "d", "e");
  const versionArb = fc.constantFrom("v1", "v2");
  const opArb: fc.Arbitrary<Op> = fc.oneof(
    fc.record({
      kind: fc.constant("set" as const),
      key: keyArb,
      version: versionArb,
      weight: fc.integer({ min: 1, max: 8 }),
    }),
    fc.record({ kind: fc.constant("get" as const), key: keyArb, version: versionArb }),
    fc.record({ kind: fc.constant("delete" as const), key: keyArb }),
    fc.constant({ kind: "clear" as const }),
    fc.record({
      kind: fc.constant("load" as const),
      key: keyArb,
      version: versionArb,
      keep: fc.boolean(),
      weight: fc.integer({ min: 0, max: 8 }),
    }),
  );

  interface ModelEntry {
    version: string;
    id: string;
    weight: number;
  }

  function modelTotal(model: Map<string, ModelEntry>): number {
    let total = 0;
    for (const entry of model.values()) {
      total += entry.weight;
    }
    return total;
  }

  function modelSet(
    model: Map<string, ModelEntry>,
    maxEntries: number,
    maxWeight: number,
    key: string,
    entry: ModelEntry,
  ): boolean {
    model.delete(key);
    if (entry.weight > maxWeight) {
      return false;
    }
    model.set(key, entry);
    while (model.size > maxEntries || modelTotal(model) > maxWeight) {
      const first = model.keys().next();
      if (first.done === true) {
        break;
      }
      model.delete(first.value);
    }
    return true;
  }

  // Returns the id of the entry a get would return, applying its effects.
  function modelGet(
    model: Map<string, ModelEntry>,
    key: string,
    version: string,
  ): string | undefined {
    const entry = model.get(key);
    if (entry === undefined) {
      return undefined;
    }
    model.delete(key);
    if (entry.version !== version) {
      return undefined;
    }
    model.set(key, entry);
    return entry.id;
  }

  it("matches a reference model and never exceeds its bounds", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 1, max: 12 }),
        fc.array(opArb, { maxLength: 60 }),
        async (maxEntries, maxWeight, ops) => {
          const store = makeStore(maxEntries, maxWeight);
          const model = new Map<string, ModelEntry>();
          let counter = 0;
          for (const op of ops) {
            counter += 1;
            const id = `i${counter}`;
            if (op.kind === "set") {
              const stored = modelSet(model, maxEntries, maxWeight, op.key, {
                version: op.version,
                id,
                weight: op.weight,
              });
              expect(store.set(op.key, op.version, item(id), op.weight)).toBe(stored);
            } else if (op.kind === "get") {
              const expected = modelGet(model, op.key, op.version);
              expect(store.get(op.key, op.version)?.id).toBe(expected);
            } else if (op.kind === "delete") {
              const had = model.delete(op.key);
              expect(store.delete(op.key)).toBe(had);
            } else if (op.kind === "clear") {
              model.clear();
              store.clear();
            } else {
              const hit = modelGet(model, op.key, op.version);
              if (hit === undefined && op.keep && op.weight >= 1) {
                modelSet(model, maxEntries, maxWeight, op.key, {
                  version: op.version,
                  id,
                  weight: op.weight,
                });
              }
              const result = await store.load(
                op.key,
                op.version,
                () => Promise.resolve(item(id)),
                () => op.weight,
                op.keep,
              );
              expect(result.id).toBe(hit ?? id);
              expect(store.isLoading(op.key)).toBe(false);
            }
            expect(store.keys()).toEqual([...model.keys()]);
            expect(store.size).toBe(model.size);
            expect(store.totalWeight).toBe(modelTotal(model));
            expect(store.size).toBeLessThanOrEqual(maxEntries);
            expect(store.totalWeight).toBeLessThanOrEqual(maxWeight);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
