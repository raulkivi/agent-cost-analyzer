// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { LruSessionStore } from "./lru-session-store.js";
import type { LruSessionStoreOptions } from "./lru-session-store.js";

// Message constants, repeated here on purpose: a test that copies the
// implementation's strings would keep passing if the implementation changed them.
const OPTIONS_MESSAGE = "options must be an object with maxEntries and maxWeight";
const MAX_ENTRIES_MESSAGE = "maxEntries must be an integer from 1 to 1000000";
const MAX_WEIGHT_MESSAGE = "maxWeight must be an integer from 1 to 9007199254740991";
const KEY_MESSAGE = "key must be a string of 1 to 4096 characters";
const VERSION_MESSAGE = "version must be a string of 1 to 1048576 characters";
const WEIGHT_MESSAGE = "weight must be an integer from 1 to 9007199254740991";
const LOADER_MESSAGE = "loader must be a function";
const WEIGH_MESSAGE = "weigh must be a function";
const KEEP_MESSAGE = "keep must be a boolean";

function expectError(fn: () => unknown, expected: ErrorConstructor, message: string): void {
  let caught: unknown = null;
  let threw = false;
  try {
    fn();
  } catch (error) {
    caught = error;
    threw = true;
  }
  expect(threw).toBe(true);
  expect(caught).toBeInstanceOf(expected);
  expect((caught as Error).message).toBe(message);
}

// A promise whose settlement the test controls; no timers anywhere.
function deferred<T>() {
  let resolve: (value: T) => void = () => {
    // Replaced by the promise executor below.
  };
  let reject: (error: unknown) => void = () => {
    // Replaced by the promise executor below.
  };
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeStore(maxEntries: number, maxWeight: number): LruSessionStore<object> {
  return new LruSessionStore<object>({ maxEntries, maxWeight });
}

const weigh = (): number => 1;

describe("LruSessionStore construction", () => {
  it("LS1 constructs the boundary-limit stores", () => {
    expect(
      new LruSessionStore({ maxEntries: 1, maxWeight: 1 }),
    ).toBeInstanceOf(LruSessionStore);
    expect(
      new LruSessionStore({ maxEntries: 1000000, maxWeight: 9007199254740991 }),
    ).toBeInstanceOf(LruSessionStore);
  });

  it("LS2 rejects an invalid maxEntries", () => {
    const badValues: unknown[] = [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 1000001, 1e20, "10"];
    for (const maxEntries of badValues) {
      expectError(
        () =>
          new LruSessionStore({
            maxEntries: maxEntries as number,
            maxWeight: 1,
          }),
        RangeError,
        MAX_ENTRIES_MESSAGE,
      );
    }
  });

  it("LS3 rejects an invalid maxWeight", () => {
    const badValues: unknown[] = [0, 1.5, Number.NaN, 9007199254740992, 1e20];
    for (const maxWeight of badValues) {
      expectError(
        () =>
          new LruSessionStore({
            maxEntries: 1,
            maxWeight: maxWeight as number,
          }),
        RangeError,
        MAX_WEIGHT_MESSAGE,
      );
    }
  });

  it("LS4 rejects a non-object options argument", () => {
    expectError(
      () => new LruSessionStore(null as unknown as LruSessionStoreOptions),
      RangeError,
      OPTIONS_MESSAGE,
    );
    expectError(
      () => new LruSessionStore(undefined as unknown as LruSessionStoreOptions),
      RangeError,
      OPTIONS_MESSAGE,
    );
  });
});

describe("LruSessionStore entries", () => {
  it("LS5 a new store is empty", () => {
    const store = makeStore(10, 10);
    expect(store.size).toBe(0);
    expect(store.totalWeight).toBe(0);
    expect(store.keys()).toEqual([]);
  });

  it("LS6 set then get returns the same value object", () => {
    const store = makeStore(10, 10);
    const value = { tag: "a" };
    expect(store.set("a", "v1", value, 3)).toBe(true);
    expect(store.get("a", "v1")).toBe(value);
    expect(store.size).toBe(1);
    expect(store.totalWeight).toBe(3);
  });

  it("LS7 a version mismatch drops the entry", () => {
    const store = makeStore(10, 10);
    store.set("a", "v1", {}, 3);
    expect(store.get("a", "v2")).toBeUndefined();
    expect(store.size).toBe(0);
    expect(store.totalWeight).toBe(0);
  });

  it("LS8 a missing key changes nothing", () => {
    const store = makeStore(10, 10);
    store.set("a", "v1", {}, 1);
    expect(store.get("missing", "v1")).toBeUndefined();
    expect(store.keys()).toEqual(["a"]);
  });

  it("LS9 a successful get makes the entry most recent", () => {
    const store = makeStore(3, 10);
    store.set("a", "v1", {}, 1);
    store.set("b", "v1", {}, 1);
    store.set("c", "v1", {}, 1);
    store.get("a", "v1");
    expect(store.keys()).toEqual(["b", "c", "a"]);
    store.set("d", "v1", {}, 1);
    expect(store.keys()).toEqual(["c", "a", "d"]);
  });

  it("LS10 over-capacity sets evict the least recent", () => {
    const store = makeStore(2, 10);
    store.set("a", "v1", {}, 1);
    store.set("b", "v1", {}, 1);
    store.set("c", "v1", {}, 1);
    expect(store.keys()).toEqual(["b", "c"]);
  });

  it("LS11 re-setting a key replaces its entry at the new recency", () => {
    const store = makeStore(10, 10);
    const first = { tag: "first" };
    const second = { tag: "second" };
    store.set("a", "v1", first, 2);
    store.set("b", "v1", {}, 1);
    store.set("a", "v2", second, 5);
    expect(store.keys()).toEqual(["b", "a"]);
    expect(store.totalWeight).toBe(6);
    expect(store.get("a", "v2")).toBe(second);
  });

  it("LS12 weight eviction removes only what it must", () => {
    const store = makeStore(100, 10);
    store.set("a", "v1", {}, 4);
    store.set("b", "v1", {}, 4);
    store.set("c", "v1", {}, 5);
    expect(store.keys()).toEqual(["b", "c"]);
    expect(store.totalWeight).toBe(9);
  });

  it("LS13 weight eviction continues until the weight fits", () => {
    const store = makeStore(100, 10);
    store.set("a", "v1", {}, 3);
    store.set("b", "v1", {}, 3);
    store.set("c", "v1", {}, 10);
    expect(store.keys()).toEqual(["c"]);
    expect(store.totalWeight).toBe(10);
  });

  it("LS14 an over-limit weight removes the old entry and stores nothing", () => {
    const store = makeStore(100, 10);
    store.set("a", "v1", {}, 2);
    store.set("b", "v1", {}, 2);
    expect(store.set("a", "v2", {}, 11)).toBe(false);
    expect(store.keys()).toEqual(["b"]);
    expect(store.totalWeight).toBe(2);
  });

  it("LS15 a weight equal to the limit is stored", () => {
    const store = makeStore(100, 10);
    expect(store.set("a", "v1", {}, 10)).toBe(true);
    expect(store.keys()).toEqual(["a"]);
  });

  it("LS16 an invalid weight throws and leaves the store unchanged", () => {
    const store = makeStore(10, 10);
    const held = { tag: "held" };
    store.set("a", "v1", held, 2);
    const badWeights: unknown[] = [0, -1, 2.5, Number.NaN, 1e20, 9007199254740992];
    for (const weight of badWeights) {
      expectError(
        () => store.set("a", "v2", {}, weight as number),
        RangeError,
        WEIGHT_MESSAGE,
      );
    }
    expect(store.get("a", "v1")).toBe(held);
  });

  it("LS17 every method rejects an invalid key", () => {
    const store = makeStore(10, 10);
    const loader = (): Promise<object> => Promise.resolve({});
    const badKeys: string[] = ["", "k".repeat(4097), 5 as unknown as string];
    for (const key of badKeys) {
      expectError(() => store.get(key, "v1"), RangeError, KEY_MESSAGE);
      expectError(() => store.set(key, "v1", {}, 1), RangeError, KEY_MESSAGE);
      expectError(() => store.delete(key), RangeError, KEY_MESSAGE);
      expectError(
        () => store.load(key, "v1", loader, weigh, true),
        RangeError,
        KEY_MESSAGE,
      );
    }
  });

  it("LS18 a key of exactly 4096 characters is accepted", () => {
    const store = makeStore(10, 10);
    const key = "k".repeat(4096);
    const value = { tag: "big-key" };
    expect(store.set(key, "v1", value, 1)).toBe(true);
    expect(store.get(key, "v1")).toBe(value);
  });

  it("LS19 version lengths are bounded", () => {
    const store = makeStore(10, 10);
    expectError(() => store.set("a", "", {}, 1), RangeError, VERSION_MESSAGE);
    expectError(
      () => store.set("a", "v".repeat(1048577), {}, 1),
      RangeError,
      VERSION_MESSAGE,
    );
    const longVersion = "v".repeat(1048576);
    expect(store.set("a", longVersion, {}, 1)).toBe(true);
    expect(store.get("a", longVersion)).toBeDefined();
  });

  it("LS20 delete removes the entry and its weight", () => {
    const store = makeStore(10, 10);
    store.set("a", "v1", {}, 2);
    store.set("b", "v1", {}, 3);
    expect(store.delete("a")).toBe(true);
    expect(store.delete("a")).toBe(false);
    expect(store.totalWeight).toBe(3);
  });

  it("LS21 clear empties the store", () => {
    const store = makeStore(10, 10);
    store.set("a", "v1", {}, 1);
    store.set("b", "v1", {}, 2);
    store.set("c", "v1", {}, 3);
    store.clear();
    expect(store.size).toBe(0);
    expect(store.totalWeight).toBe(0);
    expect(store.keys()).toEqual([]);
  });

  it("LS22 a one-entry store keeps only the newest", () => {
    const store = makeStore(1, 10);
    store.set("a", "v1", {}, 1);
    store.set("b", "v1", {}, 1);
    expect(store.keys()).toEqual(["b"]);
  });
});

describe("LruSessionStore load", () => {
  it("LS23 a miss stores the loaded value with the weighed weight", async () => {
    const store = makeStore(10, 10);
    const value = { tag: "loaded" };
    let loaderCalls = 0;
    const loader = (): Promise<object> => {
      loaderCalls += 1;
      return Promise.resolve(value);
    };
    const weighCalls: object[] = [];
    const weighValue = (weighed: object): number => {
      weighCalls.push(weighed);
      return 4;
    };
    const result = await store.load("a", "v1", loader, weighValue, true);
    expect(result).toBe(value);
    expect(loaderCalls).toBe(1);
    expect(weighCalls).toEqual([value]);
    expect(store.get("a", "v1")).toBe(value);
    expect(store.totalWeight).toBe(4);
  });

  it("LS24 a held version is a hit and becomes most recent", async () => {
    const store = makeStore(10, 10);
    const held = { tag: "held" };
    store.set("a", "v1", held, 1);
    store.set("b", "v1", {}, 1);
    let loaderCalls = 0;
    const loader = (): Promise<object> => {
      loaderCalls += 1;
      return Promise.resolve({});
    };
    const result = await store.load("a", "v1", loader, weigh, true);
    expect(result).toBe(held);
    expect(loaderCalls).toBe(0);
    expect(store.keys()).toEqual(["b", "a"]);
  });

  it("LS25 concurrent loads of one key share a single loader call and promise", async () => {
    const store = makeStore(10, 10);
    const gate = deferred<object>();
    let loaderCalls = 0;
    const loader = (): Promise<object> => {
      loaderCalls += 1;
      return gate.promise;
    };
    const first = store.load("a", "v1", loader, weigh, true);
    const second = store.load("a", "v1", loader, weigh, true);
    expect(second).toBe(first);
    expect(loaderCalls).toBe(1);
    gate.resolve({ tag: "shared" });
    await first;
    expect(store.size).toBe(1);
  });

  it("LS26 a rejected load stores nothing and can be retried", async () => {
    const store = makeStore(10, 10);
    const boom = new Error("boom");
    let firstCalls = 0;
    const failingLoader = (): Promise<object> => {
      firstCalls += 1;
      return Promise.reject(boom);
    };
    const pending = store.load("a", "v1", failingLoader, weigh, true);
    let caught: unknown = null;
    try {
      await pending;
    } catch (error) {
      caught = error;
    }
    expect(caught).toBe(boom);
    expect(store.size).toBe(0);
    expect(store.isLoading("a")).toBe(false);
    const retryValue = { tag: "retry" };
    const retried = await store.load("a", "v1", (): Promise<object> => Promise.resolve(retryValue), weigh, true);
    expect(retried).toBe(retryValue);
    expect(firstCalls).toBe(1);
  });

  it("LS27 a synchronous loader throw becomes a rejection", async () => {
    const store = makeStore(10, 10);
    const boom = new Error("sync boom");
    const throwingLoader = (): Promise<object> => {
      throw boom;
    };
    const pending = store.load("a", "v1", throwingLoader, weigh, true);
    let caught: unknown = null;
    try {
      await pending;
    } catch (error) {
      caught = error;
    }
    expect(caught).toBe(boom);
  });

  it("LS28 a rejected load leaves other entries untouched", async () => {
    const store = makeStore(10, 10);
    store.set("a", "v1", {}, 1);
    store.set("b", "v1", {}, 1);
    const boom = new Error("nope");
    const pending = store.load("c", "v1", (): Promise<object> => Promise.reject(boom), weigh, true);
    let caught: unknown = null;
    try {
      await pending;
    } catch (error) {
      caught = error;
    }
    expect(caught).toBe(boom);
    expect(store.keys()).toEqual(["a", "b"]);
  });

  it("LS29 keep=false stores nothing and never weighs", async () => {
    const store = makeStore(10, 10);
    const value = { tag: "temporary" };
    let weighCalls = 0;
    const countingWeigh = (): number => {
      weighCalls += 1;
      return 1;
    };
    const result = await store.load("a", "v1", (): Promise<object> => Promise.resolve(value), countingWeigh, false);
    expect(result).toBe(value);
    expect(store.size).toBe(0);
    expect(weighCalls).toBe(0);
  });

  it("LS30 the first registration decides keep for a shared load", async () => {
    const store = makeStore(10, 10);
    const gate = deferred<object>();
    let loaderCalls = 0;
    const loader = (): Promise<object> => {
      loaderCalls += 1;
      return gate.promise;
    };
    const first = store.load("a", "v1", loader, weigh, false);
    const second = store.load("a", "v1", loader, weigh, true);
    expect(second).toBe(first);
    expect(loaderCalls).toBe(1);
    gate.resolve({ tag: "shared" });
    await first;
    await second;
    expect(store.size).toBe(0);
  });

  it("LS31 a replaced registration never stores, but its promise still settles", async () => {
    const store = makeStore(10, 10);
    const gate1 = deferred<object>();
    const gate2 = deferred<object>();
    const firstValue = { tag: "first" };
    const secondValue = { tag: "second" };
    let loaderCalls = 0;
    const loader1 = (): Promise<object> => {
      loaderCalls += 1;
      return gate1.promise;
    };
    const loader2 = (): Promise<object> => {
      loaderCalls += 1;
      return gate2.promise;
    };
    const first = store.load("k", "v1", loader1, weigh, true);
    const second = store.load("k", "v2", loader2, weigh, true);
    gate2.resolve(secondValue);
    await second;
    expect(store.get("k", "v2")).toBe(secondValue);
    gate1.resolve(firstValue);
    const firstResult = await first;
    expect(firstResult).toBe(firstValue);
    expect(loaderCalls).toBe(2);
    expect(store.keys()).toEqual(["k"]);
    expect(store.get("k", "v2")).toBe(secondValue);
  });

  it("LS32 a superseded load stays in flight until it settles", async () => {
    const store = makeStore(10, 10);
    const gate1 = deferred<object>();
    const gate2 = deferred<object>();
    const firstValue = { tag: "first" };
    const secondValue = { tag: "second" };
    const loader1 = (): Promise<object> => gate1.promise;
    const loader2 = (): Promise<object> => gate2.promise;
    const first = store.load("k", "v1", loader1, weigh, true);
    const second = store.load("k", "v2", loader2, weigh, true);
    gate1.resolve(firstValue);
    const firstResult = await first;
    expect(firstResult).toBe(firstValue);
    expect(store.size).toBe(0);
    expect(store.isLoading("k")).toBe(true);
    gate2.resolve(secondValue);
    await second;
    expect(store.get("k", "v2")).toBe(secondValue);
  });

  it("LS33 delete forgets a pending load without stopping its promise", async () => {
    const store = makeStore(10, 10);
    const gate = deferred<object>();
    const value = { tag: "late" };
    const pending = store.load("a", "v1", (): Promise<object> => gate.promise, weigh, true);
    expect(store.isLoading("a")).toBe(true);
    store.delete("a");
    expect(store.isLoading("a")).toBe(false);
    gate.resolve(value);
    expect(await pending).toBe(value);
    expect(store.size).toBe(0);
  });

  it("LS34 clear forgets a pending load without stopping its promise", async () => {
    const store = makeStore(10, 10);
    const gate = deferred<object>();
    const value = { tag: "late" };
    const pending = store.load("a", "v1", (): Promise<object> => gate.promise, weigh, true);
    store.clear();
    gate.resolve(value);
    expect(await pending).toBe(value);
    expect(store.size).toBe(0);
  });

  it("LS35 an invalid weighed weight stores nothing", async () => {
    const store = makeStore(10, 10);
    const badWeights: unknown[] = [0, 2.5, 1e20];
    for (const badWeight of badWeights) {
      const value = { weight: badWeight };
      const badWeigh = (): number => badWeight as number;
      const result = await store.load("a", "v1", (): Promise<object> => Promise.resolve(value), badWeigh, true);
      expect(result).toBe(value);
      expect(store.size).toBe(0);
    }
  });

  it("LS36 a throwing weigh stores nothing but the value still resolves", async () => {
    const store = makeStore(10, 10);
    const value = { tag: "safe" };
    const throwingWeigh = (): number => {
      throw new Error("weigh failed");
    };
    const result = await store.load("a", "v1", (): Promise<object> => Promise.resolve(value), throwingWeigh, true);
    expect(result).toBe(value);
    expect(store.size).toBe(0);
  });

  it("LS37 a weight above maxWeight stores nothing", async () => {
    const store = makeStore(100, 10);
    const value = { tag: "heavy" };
    const heavyWeigh = (): number => 11;
    const result = await store.load("a", "v1", (): Promise<object> => Promise.resolve(value), heavyWeigh, true);
    expect(result).toBe(value);
    expect(store.size).toBe(0);
  });

  it("LS38 invalid loader, weigh or keep throw TypeErrors synchronously", () => {
    const store = makeStore(10, 10);
    const loader = (): Promise<object> => Promise.resolve({});
    const notAFunction = 5 as unknown as () => Promise<object>;
    const notAWeigh = "x" as unknown as (value: object) => number;
    const notABoolean = 1 as unknown as boolean;
    expectError(
      () => store.load("a", "v1", notAFunction, weigh, true),
      TypeError,
      LOADER_MESSAGE,
    );
    expectError(
      () => store.load("a", "v1", loader, notAWeigh, true),
      TypeError,
      WEIGH_MESSAGE,
    );
    expectError(
      () => store.load("a", "v1", loader, weigh, notABoolean),
      TypeError,
      KEEP_MESSAGE,
    );
    expect(store.isLoading("a")).toBe(false);
  });

  it("LS39 an invalid key throws before the loader runs", () => {
    const store = makeStore(10, 10);
    let loaderCalls = 0;
    const loader = (): Promise<object> => {
      loaderCalls += 1;
      return Promise.resolve({});
    };
    expectError(() => store.load("", "v1", loader, weigh, true), RangeError, KEY_MESSAGE);
    expect(loaderCalls).toBe(0);
  });

  it("LS40 get never sees a pending load's value", async () => {
    const store = makeStore(10, 10);
    const gate = deferred<object>();
    const pending = store.load("a", "v1", (): Promise<object> => gate.promise, weigh, true);
    expect(store.get("a", "v1")).toBeUndefined();
    gate.resolve({ tag: "later" });
    await pending;
  });

  it("LS41 a version-mismatched load drops the stale entry first", async () => {
    const store = makeStore(10, 10);
    store.set("a", "v1", { tag: "held" }, 2);
    const gate = deferred<object>();
    let loaderCalls = 0;
    const loader = (): Promise<object> => {
      loaderCalls += 1;
      return gate.promise;
    };
    const pending = store.load("a", "v2", loader, weigh, true);
    expect(store.size).toBe(0);
    expect(store.totalWeight).toBe(0);
    expect(loaderCalls).toBe(1);
    gate.resolve({ tag: "fresh" });
    await pending;
  });

  it("LS42 a stored load evicts the least recent entry", async () => {
    const store = makeStore(2, 10);
    store.set("a", "v1", {}, 1);
    store.set("b", "v1", {}, 1);
    const value = { tag: "c" };
    const result = await store.load("c", "v1", (): Promise<object> => Promise.resolve(value), weigh, true);
    expect(result).toBe(value);
    expect(store.keys()).toEqual(["b", "c"]);
  });

  it("LS43 a load hit refreshes recency before a later set evicts", async () => {
    const store = makeStore(2, 10);
    const held = { tag: "held" };
    store.set("a", "v1", held, 1);
    store.set("b", "v1", {}, 1);
    let loaderCalls = 0;
    const loader = (): Promise<object> => {
      loaderCalls += 1;
      return Promise.resolve({});
    };
    const result = await store.load("a", "v1", loader, weigh, true);
    expect(result).toBe(held);
    expect(loaderCalls).toBe(0);
    store.set("c", "v1", {}, 1);
    expect(store.keys()).toEqual(["a", "c"]);
  });

  it("LS44 a set during a pending load does not touch the load", async () => {
    const store = makeStore(10, 10);
    const gate = deferred<object>();
    const lateValue = { tag: "late" };
    const pending = store.load("a", "v2", (): Promise<object> => gate.promise, weigh, true);
    expect(store.set("a", "v1", { tag: "set" }, 1)).toBe(true);
    gate.resolve(lateValue);
    const result = await pending;
    expect(result).toBe(lateValue);
    expect(store.get("a", "v2")).toBe(lateValue);
    expect(store.keys()).toEqual(["a"]);
  });
});
// Session cache §13: a cost read may be served by the full value held for the
// same file, so the store can be asked what it holds without loading, or
// dropping what it holds for another version.
describe("LruSessionStore find", () => {
  it("LS45 find returns the held value for the version and makes it most recent", async () => {
    const store = makeStore(2, 10);
    const held = { tag: "held" };
    store.set("a", "v1", held, 1);
    store.set("b", "v1", {}, 1);
    await expect(store.find("a", "v1")).resolves.toBe(held);
    store.set("c", "v1", {}, 1);
    expect(store.keys()).toEqual(["a", "c"]);
  });

  it("LS46 find for another version returns undefined and keeps the entry", () => {
    const store = makeStore(10, 10);
    const held = { tag: "held" };
    store.set("a", "v1", held, 3);
    expect(store.find("a", "v2")).toBeUndefined();
    expect(store.find("missing", "v1")).toBeUndefined();
    expect(store.get("a", "v1")).toBe(held);
    expect(store.totalWeight).toBe(3);
  });

  it("LS47 find shares a pending load of the same version, never another version's", async () => {
    const store = makeStore(10, 10);
    const gate = deferred<object>();
    const value = { tag: "loaded" };
    const pending = store.load("a", "v1", (): Promise<object> => gate.promise, weigh, true);
    expect(store.find("a", "v2")).toBeUndefined();
    const found = store.find("a", "v1");
    expect(found).toBeDefined();
    gate.resolve(value);
    await expect(found).resolves.toBe(value);
    await pending;
    expect(store.get("a", "v1")).toBe(value);
  });

  it("LS48 find rejects an invalid key or version", () => {
    const store = makeStore(10, 10);
    expectError(() => store.find("", "v1"), RangeError, KEY_MESSAGE);
    expectError(() => store.find("a", ""), RangeError, VERSION_MESSAGE);
  });
});

describe("LruSessionStore tally", () => {
  it("LS49 tally counts the entries and weight whose version matches", () => {
    const store = makeStore(10, 100);
    store.set("a", "v1|cost", {}, 3);
    store.set("b", "v1", {}, 5);
    store.set("c", "v2|cost", {}, 7);
    expect(store.tally((version) => version.endsWith("|cost"))).toEqual({ entries: 2, weight: 10 });
    expect(store.tally(() => false)).toEqual({ entries: 0, weight: 0 });
    expect(store.tally(() => true)).toEqual({ entries: store.size, weight: store.totalWeight });
  });
});
