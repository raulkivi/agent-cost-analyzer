// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkEdges } from "./package-dependencies.mjs";

const clone = (value) => JSON.parse(JSON.stringify(value));

const srcEdge = (file, specifier, overrides = {}) => ({
  from: "apps",
  to: "web",
  file,
  specifier,
  kind: "package",
  scope: "src",
  ...overrides,
});

const E1 = srcEdge("packages/apps/src/a.ts", "@x/web/ui/Tag");
const E2 = srcEdge("packages/apps/src/b.ts", "@x/web/charts/Waterfall");
const E3 = srcEdge("packages/apps/src/c.ts", "@x/web/charts/Waterfall");

const violationOf = (edge, rule = "forbidden") => ({
  rule,
  from: edge.from,
  to: edge.to,
  file: edge.file,
  specifier: edge.specifier,
});

const known = (specifier) => ({
  rule: "forbidden",
  from: "apps",
  to: "web",
  specifier,
});

const K_any = { rule: "forbidden", from: "apps", to: "web" };
const K_specific = known("@x/web/ui/Missing");

describe("checkEdges known entries with a specifier", () => {
  it("1. a specific entry makes only violations with that specifier known", () => {
    const entry = known("@x/web/charts/Waterfall");
    const result = checkEdges({ edges: [E1, E2, E3], allowed: [], known: [entry] });
    assert.deepStrictEqual(result.violations, [violationOf(E1)]);
    assert.deepStrictEqual(result.knownViolations, [violationOf(E2), violationOf(E3)]);
    assert.deepStrictEqual(result.stale, []);
  });

  it("2. a specific entry no violation carries is stale and the pair still fails", () => {
    const entry = known("@x/web/charts/Waterfall");
    const result = checkEdges({ edges: [E1], allowed: [], known: [entry] });
    assert.deepStrictEqual(result.violations, [violationOf(E1)]);
    assert.deepStrictEqual(result.knownViolations, []);
    assert.deepStrictEqual(result.stale, [entry]);
  });

  it("3. entry order does not matter (specific first)", () => {
    const result = checkEdges({ edges: [E1, E2], allowed: [], known: [K_specific, K_any] });
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.knownViolations, [violationOf(E1), violationOf(E2)]);
    assert.deepStrictEqual(result.stale, [K_specific]);
  });

  it("3. entry order does not matter (specific last)", () => {
    const result = checkEdges({ edges: [E1, E2], allowed: [], known: [K_any, K_specific] });
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.knownViolations, [violationOf(E1), violationOf(E2)]);
    assert.deepStrictEqual(result.stale, [K_specific]);
  });

  it("3. the matching entry may come last among several non-matching ones", () => {
    const entries = [
      known("@x/web/ui/Missing"),
      known("@x/web/ui/Other"),
      { rule: "undeclared", from: "apps", to: "web", specifier: "@x/web/ui/Tag" },
      { rule: "forbidden", from: "apps", to: "other", specifier: "@x/web/ui/Tag" },
      { rule: "forbidden", from: "apps", to: "web", specifier: "@x/web/ui/Tag" },
    ];
    const result = checkEdges({ edges: [E1], allowed: [], known: entries });
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.knownViolations, [violationOf(E1)]);
    assert.deepStrictEqual(result.stale, entries.slice(0, 4));
  });

  it("4. a prefix of the specifier does not match", () => {
    const entry = known("@x/web/charts");
    const result = checkEdges({ edges: [E2], allowed: [], known: [entry] });
    assert.deepStrictEqual(result.violations, [violationOf(E2)]);
    assert.deepStrictEqual(result.knownViolations, []);
    assert.deepStrictEqual(result.stale, [entry]);
  });

  it("4. matching is case-sensitive", () => {
    const entry = known("@x/web/charts/waterfall");
    const result = checkEdges({ edges: [E2], allowed: [], known: [entry] });
    assert.deepStrictEqual(result.violations, [violationOf(E2)]);
    assert.deepStrictEqual(result.knownViolations, []);
    assert.deepStrictEqual(result.stale, [entry]);
  });

  it("4. several stale entries keep the order of known", () => {
    const stale1 = known("@x/web/zzz");
    const matching = known("@x/web/charts/Waterfall");
    const stale2 = { rule: "undeclared", from: "apps", to: "web" };
    const stale3 = known("@x/web/aaa");
    const result = checkEdges({
      edges: [E2],
      allowed: [],
      known: [stale1, matching, stale2, stale3],
    });
    assert.deepStrictEqual(result.knownViolations, [violationOf(E2)]);
    assert.equal(result.stale.length, 3);
    assert.equal(result.stale[0], stale1);
    assert.equal(result.stale[1], stale2);
    assert.equal(result.stale[2], stale3);
  });

  it("5. knownViolations follow the order of edges, not of known", () => {
    const result = checkEdges({
      edges: [E2, E1],
      allowed: [],
      known: [known("@x/web/ui/Tag"), known("@x/web/charts/Waterfall")],
    });
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.knownViolations, [violationOf(E2), violationOf(E1)]);
    assert.deepStrictEqual(result.stale, []);
  });

  it("5. stale returns the same objects, with and without specifier", () => {
    const withSpecifier = known("@x/web/ui/Missing");
    const without = { rule: "undeclared", from: "apps", to: "web" };
    const result = checkEdges({ edges: [E1], allowed: [], known: [withSpecifier, without] });
    assert.equal(result.stale.length, 2);
    assert.equal(result.stale[0], withSpecifier);
    assert.equal(result.stale[1], without);
    assert.equal(result.stale[0].specifier, "@x/web/ui/Missing");
  });

  it("6. a specific entry with the other rule does not match", () => {
    const entry = { rule: "undeclared", from: "apps", to: "web", specifier: "@x/web/charts/Waterfall" };
    const result = checkEdges({ edges: [E2], allowed: [], known: [entry] });
    assert.deepStrictEqual(result.violations, [violationOf(E2)]);
    assert.deepStrictEqual(result.knownViolations, []);
    assert.deepStrictEqual(result.stale, [entry]);
  });

  it("6. a specific entry with another from or to does not match", () => {
    const wrongFrom = { rule: "forbidden", from: "lib", to: "web", specifier: "@x/web/ui/Tag" };
    const wrongTo = { rule: "forbidden", from: "apps", to: "core", specifier: "@x/web/ui/Tag" };
    const result = checkEdges({ edges: [E1], allowed: [], known: [wrongFrom, wrongTo] });
    assert.deepStrictEqual(result.violations, [violationOf(E1)]);
    assert.deepStrictEqual(result.knownViolations, []);
    assert.equal(result.stale[0], wrongFrom);
    assert.equal(result.stale[1], wrongTo);
  });

  it("6. a specific entry matches an undeclared violation of its own rule", () => {
    const edge = srcEdge("packages/apps/src/d.ts", "@x/web/ui/Tag");
    const entry = { rule: "undeclared", from: "apps", to: "web", specifier: "@x/web/ui/Tag" };
    const other = { rule: "undeclared", from: "apps", to: "web", specifier: "@x/web/ui/Other" };
    const result = checkEdges({
      edges: [edge],
      allowed: [{ from: "apps", to: "web" }],
      known: [entry, other],
    });
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.knownViolations, [violationOf(edge, "undeclared")]);
    assert.equal(result.stale.length, 1);
    assert.equal(result.stale[0], other);
  });

  it("7. an explicit undefined specifier behaves like no specifier", () => {
    const entry = known(undefined);
    const result = checkEdges({ edges: [E1, E2], allowed: [], known: [entry] });
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.knownViolations, [violationOf(E1), violationOf(E2)]);
    assert.deepStrictEqual(result.stale, []);
  });

  it("7. an explicit undefined specifier entry is stale when nothing matches the pair", () => {
    const entry = known(undefined);
    const result = checkEdges({ edges: [], allowed: [], known: [entry] });
    assert.equal(result.stale.length, 1);
    assert.equal(result.stale[0], entry);
  });

  it("8. a declared edge matches a known entry with its specifier", () => {
    const declared = {
      from: "apps",
      to: "web",
      file: "packages/apps/package.json",
      specifier: "@x/web",
      kind: "declared",
      scope: "manifest",
    };
    const result = checkEdges({ edges: [declared], allowed: [], known: [known("@x/web")] });
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.knownViolations, [violationOf(declared)]);
    assert.deepStrictEqual(result.stale, []);
  });

  it("8. a declared edge does not match a known entry with another specifier", () => {
    const declared = {
      from: "apps",
      to: "web",
      file: "packages/apps/package.json",
      specifier: "@x/web",
      kind: "declared",
      scope: "manifest",
    };
    const entry = known("@x/web/ui/Tag");
    const result = checkEdges({ edges: [declared], allowed: [], known: [entry] });
    assert.deepStrictEqual(result.violations, [violationOf(declared)]);
    assert.deepStrictEqual(result.knownViolations, []);
    assert.deepStrictEqual(result.stale, [entry]);
  });
});

describe("checkEdges rejects invalid known specifiers", () => {
  const bad = [
    ["42", 42],
    ["null", null],
    ["{}", {}],
    ["empty string", ""],
  ];
  for (const [label, value] of bad) {
    it(`9. specifier ${label} throws TypeError with empty edges`, () => {
      assert.throws(
        () => checkEdges({ edges: [], allowed: [], known: [known(value)] }),
        TypeError,
      );
    });

    it(`9. specifier ${label} throws TypeError with valid edges and allowed`, () => {
      assert.throws(
        () => checkEdges({ edges: [E1, E2], allowed: [], known: [known(value)] }),
        TypeError,
      );
    });

    it(`9. specifier ${label} in a later entry throws although earlier entries are fine`, () => {
      assert.throws(
        () =>
          checkEdges({
            edges: [E1, E2],
            allowed: [],
            known: [K_any, known("@x/web/ui/Tag"), known(value)],
          }),
        TypeError,
      );
    });
  }

  it("9. the example from the spec throws", () => {
    assert.throws(
      () =>
        checkEdges({
          edges: [],
          allowed: [],
          known: [{ rule: "forbidden", from: "a", to: "b", specifier: 42 }],
        }),
      TypeError,
    );
  });

  it("9. a bad specifier throws even when the entry could not match any violation", () => {
    assert.throws(
      () =>
        checkEdges({
          edges: [E1],
          allowed: [{ from: "apps", to: "web" }],
          known: [{ rule: "undeclared", from: "x", to: "y", specifier: false }],
        }),
      TypeError,
    );
  });
});

describe("checkEdges output shape and inputs", () => {
  it("6. violations keep exactly the keys rule, from, to, file, specifier", () => {
    const result = checkEdges({
      edges: [E1, E2],
      allowed: [],
      known: [known("@x/web/charts/Waterfall")],
    });
    const keys = ["file", "from", "rule", "specifier", "to"];
    assert.deepStrictEqual(Object.keys(result.violations[0]).sort(), keys);
    assert.deepStrictEqual(Object.keys(result.knownViolations[0]).sort(), keys);
  });

  it("11. inputs are not mutated", () => {
    const edges = [E1, E2, E3];
    const allowed = [{ from: "lib", to: "core" }];
    const entries = [known("@x/web/charts/Waterfall"), K_any, known("@x/web/ui/Missing")];
    const edgesBefore = clone(edges);
    const allowedBefore = clone(allowed);
    const knownBefore = clone(entries);
    checkEdges({ edges, allowed, known: entries });
    assert.deepStrictEqual(edges, edgesBefore);
    assert.deepStrictEqual(allowed, allowedBefore);
    assert.deepStrictEqual(entries, knownBefore);
  });
});

describe("checkEdges behavior without specifier is unchanged", () => {
  it("12. an entry without specifier matches any violation of its rule, from and to", () => {
    const result = checkEdges({ edges: [E1, E2, E3], allowed: [], known: [K_any] });
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.knownViolations, [
      violationOf(E1),
      violationOf(E2),
      violationOf(E3),
    ]);
    assert.deepStrictEqual(result.stale, []);
  });

  it("12. an entry without specifier is stale and the same object when nothing matches", () => {
    const entry = { rule: "forbidden", from: "apps", to: "core" };
    const result = checkEdges({ edges: [E1], allowed: [], known: [entry] });
    assert.deepStrictEqual(result.violations, [violationOf(E1)]);
    assert.deepStrictEqual(result.knownViolations, []);
    assert.equal(result.stale.length, 1);
    assert.equal(result.stale[0], entry);
  });

  it("12. omitted known behaves as an empty list", () => {
    const result = checkEdges({ edges: [E1, E2], allowed: [] });
    assert.deepStrictEqual(result.violations, [violationOf(E1), violationOf(E2)]);
    assert.deepStrictEqual(result.knownViolations, []);
    assert.deepStrictEqual(result.stale, []);
    assert.deepStrictEqual(result.unjudged, []);
  });

  it("12. an empty known list behaves the same", () => {
    const result = checkEdges({ edges: [E1], allowed: [], known: [] });
    assert.deepStrictEqual(result.violations, [violationOf(E1)]);
    assert.deepStrictEqual(result.stale, []);
  });

  it("12. undeclared violations are reported and can be known by pair", () => {
    const edge = srcEdge("packages/apps/src/d.ts", "@x/web/ui/Tag");
    const allowed = [{ from: "apps", to: "web" }];
    const plain = checkEdges({ edges: [edge], allowed });
    assert.deepStrictEqual(plain.violations, [violationOf(edge, "undeclared")]);
    const entry = { rule: "undeclared", from: "apps", to: "web" };
    const withKnown = checkEdges({ edges: [edge], allowed, known: [entry] });
    assert.deepStrictEqual(withKnown.violations, []);
    assert.deepStrictEqual(withKnown.knownViolations, [violationOf(edge, "undeclared")]);
    assert.deepStrictEqual(withKnown.stale, []);
  });

  it("12. a declared pair makes an allowed package edge compliant", () => {
    const declared = {
      from: "apps",
      to: "web",
      file: "packages/apps/package.json",
      specifier: "@x/web",
      kind: "declared",
      scope: "manifest",
    };
    const result = checkEdges({
      edges: [E1, declared],
      allowed: [{ from: "apps", to: "web" }],
    });
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.knownViolations, []);
  });

  it("12. unjudged edges are untouched by known entries", () => {
    const other = srcEdge("packages/apps/test/t.ts", "@x/web/ui/Tag", { scope: "other" });
    const entry = known("@x/web/ui/Tag");
    const result = checkEdges({ edges: [other, E1], allowed: [], known: [entry] });
    assert.equal(result.unjudged.length, 1);
    assert.equal(result.unjudged[0], other);
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.knownViolations, [violationOf(E1)]);
    assert.deepStrictEqual(result.stale, []);
  });

  it("12. an unjudged edge alone never satisfies a known entry", () => {
    const other = srcEdge("packages/apps/test/t.ts", "@x/web/ui/Tag", { scope: "other" });
    const entry = known("@x/web/ui/Tag");
    const result = checkEdges({ edges: [other], allowed: [], known: [entry] });
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.knownViolations, []);
    assert.equal(result.stale[0], entry);
    assert.equal(result.unjudged[0], other);
  });

  it("12. violations stay in input order", () => {
    const result = checkEdges({ edges: [E3, E1, E2], allowed: [] });
    assert.deepStrictEqual(result.violations, [
      violationOf(E3),
      violationOf(E1),
      violationOf(E2),
    ]);
  });

  it("12. the throw for non-array edges or allowed stays", () => {
    assert.throws(() => checkEdges({ edges: null, allowed: [] }), TypeError);
    assert.throws(() => checkEdges({ edges: [], allowed: null }), TypeError);
  });
});
