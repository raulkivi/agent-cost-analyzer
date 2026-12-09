// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  importSpecifiers,
  targetPackage,
  packageEdges,
  declaredEdges,
  checkEdges,
  readRepository,
} from "./package-dependencies.mjs";

// JSON round trip: the fixtures are plain data, and eslint has no structuredClone global here.
const clone = (value) => JSON.parse(JSON.stringify(value));

const pkg = (id, name, extra = {}) => ({
  id,
  dir: `packages/${id}`,
  manifest: name === undefined ? { ...extra } : { name, ...extra },
});

const PACKAGES = [
  pkg("web", "@aca/web"),
  pkg("server", "@aca/server"),
  pkg("cli", "aca"),
  { id: "nameless", dir: "packages/nameless", manifest: {} },
];

const edge = (over = {}) => ({
  from: "server",
  to: "web",
  file: "packages/server/src/a.ts",
  specifier: "@aca/web",
  kind: "package",
  scope: "src",
  ...over,
});

const declared = (from, to) => ({
  from,
  to,
  file: `packages/${from}/package.json`,
  specifier: `@aca/${to}`,
  kind: "declared",
  scope: "manifest",
});

describe("importSpecifiers", () => {
  it("reads a double-quoted import from", () => {
    assert.deepEqual(importSpecifiers('import a from "x";'), ["x"]);
  });

  it("reads a single-quoted import from", () => {
    assert.deepEqual(importSpecifiers("import a from 'x';"), ["x"]);
  });

  it("reads a multi-line import list", () => {
    assert.deepEqual(importSpecifiers('import {\n  a,\n  b\n} from "./m.js";'), ["./m.js"]);
  });

  it("reads default plus named and namespace imports", () => {
    assert.deepEqual(importSpecifiers('import a, { b } from "p"; import * as ns from "q";'), ["p", "q"]);
  });

  it("reads import type", () => {
    assert.deepEqual(importSpecifiers('import type { T } from "@s/p/sub";'), ["@s/p/sub"]);
  });

  it("reads export star and named re-exports", () => {
    assert.deepEqual(importSpecifiers('export * from "./a.js"; export { b } from "./b.js";'), ["./a.js", "./b.js"]);
  });

  it("reads export type re-exports", () => {
    assert.deepEqual(importSpecifiers('export type { A } from "./t.js";'), ["./t.js"]);
  });

  it("reads side-effect imports", () => {
    assert.deepEqual(importSpecifiers('import "./side.css";'), ["./side.css"]);
    assert.deepEqual(importSpecifiers("import './side2.css';"), ["./side2.css"]);
  });

  it("reads side-effect imports with a newline after import", () => {
    assert.deepEqual(importSpecifiers('import\n"./nl.css";'), ["./nl.css"]);
  });

  it("reads dynamic imports with a string literal", () => {
    assert.deepEqual(importSpecifiers('const m = await import("./lazy.js");'), ["./lazy.js"]);
    assert.deepEqual(importSpecifiers("const m = await import('./lazy2.js');"), ["./lazy2.js"]);
  });

  it("reads dynamic imports with whitespace inside and before the parenthesis", () => {
    assert.deepEqual(importSpecifiers('import ( "x" )'), ["x"]);
    assert.deepEqual(importSpecifiers('import(\n  "y"\n)'), ["y"]);
  });

  it("reads require calls", () => {
    assert.deepEqual(importSpecifiers('const m = require("dep");'), ["dep"]);
    assert.deepEqual(importSpecifiers("const m = require('dep2');"), ["dep2"]);
  });

  it("reads require calls with whitespace before and inside the parenthesis", () => {
    assert.deepEqual(importSpecifiers("require ( 'x' )"), ["x"]);
    assert.deepEqual(importSpecifiers('require(\n"y"\n)'), ["y"]);
  });

  it("reads from followed by a newline before the quote", () => {
    assert.deepEqual(importSpecifiers('import a from\n"x"'), ["x"]);
    assert.deepEqual(importSpecifiers('import a\nfrom\n  "y"'), ["y"]);
  });

  it("reads CSS @import with a string and with url()", () => {
    assert.deepEqual(importSpecifiers('@import "./a.css"; @import url("./b.css");'), ["./a.css", "./b.css"]);
  });

  it("reads single-quoted CSS imports", () => {
    assert.deepEqual(importSpecifiers("@import './a.css'; @import url('./b.css');"), ["./a.css", "./b.css"]);
  });

  it("reads the dot specifier", () => {
    assert.deepEqual(importSpecifiers('import a from ".";'), ["."]);
  });

  it("returns unique specifiers", () => {
    assert.deepEqual(importSpecifiers('import a from "x"; import b from "x";'), ["x"]);
  });

  it("keeps the order of first appearance across forms", () => {
    const source = 'const a = require("r"); import "s"; import d from "d"; export * from "e"; import("f"); import "r";';
    assert.deepEqual(importSpecifiers(source), ["r", "s", "d", "e", "f"]);
  });

  it("ignores dynamic imports and requires that are not a single string literal", () => {
    assert.deepEqual(importSpecifiers("import(name); require(name); import(`./${a}.js`);"), []);
  });

  it("ignores a literal concatenated with a variable", () => {
    assert.deepEqual(importSpecifiers('require("a" + b); import("a" + b);'), []);
  });

  it("requires from to be a whole word and import and require to be whole words", () => {
    assert.deepEqual(importSpecifiers('transform "x"; platform("x"); reimport("x"); myrequire("x");'), []);
  });

  it("ignores empty specifiers", () => {
    assert.deepEqual(importSpecifiers('import a from "";'), []);
    assert.deepEqual(importSpecifiers('require("");'), []);
  });

  it("returns an empty array for an empty source", () => {
    assert.deepEqual(importSpecifiers(""), []);
  });

  it("returns an empty array for source without specifiers", () => {
    assert.deepEqual(importSpecifiers("const a = 1;\nexport const b = 2;"), []);
  });

  it("throws TypeError for non-string sources", () => {
    for (const bad of [42, null, undefined, {}]) {
      assert.throws(() => importSpecifiers(bad), TypeError);
    }
  });
});

describe("targetPackage", () => {
  const importer = "packages/server/src/a.ts";
  const cliFile = "packages/cli/src/cli.ts";

  it("matches a bare specifier equal to a package name", () => {
    assert.equal(targetPackage("@aca/web", importer, PACKAGES), "web");
  });

  it("matches a bare specifier under a package name", () => {
    assert.equal(targetPackage("@aca/web/ui/Tag", importer, PACKAGES), "web");
    assert.equal(targetPackage("aca/x", importer, PACKAGES), "cli");
  });

  it("does not match a name prefix without a slash", () => {
    assert.equal(targetPackage("@aca/webby", importer, PACKAGES), null);
    assert.equal(targetPackage("aca-extra", importer, PACKAGES), null);
  });

  it("returns null for external, builtin and absolute specifiers", () => {
    assert.equal(targetPackage("react", importer, PACKAGES), null);
    assert.equal(targetPackage("node:fs", importer, PACKAGES), null);
    assert.equal(targetPackage("@scope/other", importer, PACKAGES), null);
    assert.equal(targetPackage("/abs/path", importer, PACKAGES), null);
  });

  it("resolves a relative specifier into another package", () => {
    assert.equal(targetPackage("../../server/src/x.js", cliFile, PACKAGES), "server");
  });

  it("returns the importer's own package for a local relative specifier", () => {
    assert.equal(targetPackage("./local.js", cliFile, PACKAGES), "cli");
  });

  it("returns the importer's own package for a bare self-reference", () => {
    assert.equal(targetPackage("aca/x", cliFile, PACKAGES), "cli");
  });

  it("does not match a package directory that only shares a prefix", () => {
    assert.equal(targetPackage("../../web-extra/x.js", cliFile, PACKAGES), null);
  });

  it("returns null when the relative path leaves the repository root", () => {
    assert.equal(targetPackage("../../../../outside.js", cliFile, PACKAGES), null);
  });

  it("resolves into a package that has no name", () => {
    assert.equal(targetPackage("../../nameless/x.js", cliFile, PACKAGES), "nameless");
  });

  it("treats .. resolving to a non-package directory as null", () => {
    assert.equal(targetPackage("..", "packages/web/a.ts", PACKAGES), null);
  });

  it("treats . as the importer's directory", () => {
    assert.equal(targetPackage(".", "packages/web/a.ts", PACKAGES), "web");
    assert.equal(targetPackage("..", "packages/cli/src/cli.ts", PACKAGES), "cli");
  });

  it("matches a relative path equal to a package dir", () => {
    assert.equal(targetPackage("../../web", cliFile, PACKAGES), "web");
  });

  it("never matches a bare specifier for a nameless package", () => {
    assert.equal(targetPackage("nameless", importer, PACKAGES), null);
    assert.equal(targetPackage("undefined", importer, PACKAGES), null);
  });

  it("never matches packages whose name is empty or not a string", () => {
    const odd = [pkg("empty", ""), pkg("num", 123)];
    assert.equal(targetPackage("123", importer, odd), null);
    assert.equal(targetPackage("x", importer, odd), null);
    assert.equal(targetPackage("/x", importer, odd), null);
  });

  it("returns null for every specifier when there are no packages", () => {
    assert.equal(targetPackage("@aca/web", importer, []), null);
    assert.equal(targetPackage("./x.js", importer, []), null);
    assert.equal(targetPackage("react", importer, []), null);
  });

  it("lets the longest package name win", () => {
    const nested = [pkg("one", "aca"), pkg("two", "aca/sub")];
    assert.equal(targetPackage("aca/sub/x", importer, nested), "two");
    assert.equal(targetPackage("aca/sub", importer, nested), "two");
    assert.equal(targetPackage("aca/other", importer, nested), "one");
  });

  it("lets the longest name win regardless of package order", () => {
    const nested = [pkg("two", "aca/sub"), pkg("one", "aca")];
    assert.equal(targetPackage("aca/sub/x", importer, nested), "two");
  });
});

describe("packageEdges", () => {
  it("emits one package edge with the exact key set", () => {
    const files = [
      {
        path: "packages/server/src/a.ts",
        source: 'import a from "@aca/web/ui/Tag"; import b from "./b.js"; import r from "react";',
      },
    ];
    assert.deepStrictEqual(packageEdges(PACKAGES, files), [
      {
        from: "server",
        to: "web",
        file: "packages/server/src/a.ts",
        specifier: "@aca/web/ui/Tag",
        kind: "package",
        scope: "src",
      },
    ]);
  });

  it("marks relative specifiers and non-src files", () => {
    const files = [{ path: "packages/cli/e2e/x.ts", source: 'import y from "../../server/src/y.js";' }];
    assert.deepStrictEqual(packageEdges(PACKAGES, files), [
      {
        from: "cli",
        to: "server",
        file: "packages/cli/e2e/x.ts",
        specifier: "../../server/src/y.js",
        kind: "relative",
        scope: "other",
      },
    ]);
  });

  it("gives scope other for src-extra", () => {
    const files = [{ path: "packages/cli/src-extra/x.ts", source: 'import w from "@aca/web";' }];
    const edges = packageEdges(PACKAGES, files);
    assert.equal(edges.length, 1);
    assert.equal(edges[0].scope, "other");
  });

  it("gives scope src for nested files under src", () => {
    const files = [{ path: "packages/cli/src/deep/er/x.ts", source: 'import w from "@aca/web";' }];
    assert.equal(packageEdges(PACKAGES, files)[0].scope, "src");
  });

  it("gives scope other for a file directly in the package directory", () => {
    const files = [{ path: "packages/cli/x.ts", source: 'import w from "@aca/web";' }];
    assert.equal(packageEdges(PACKAGES, files)[0].scope, "other");
  });

  it("skips files that belong to no package", () => {
    const files = [
      { path: "README.ts", source: 'import w from "@aca/web";' },
      { path: "other/x.ts", source: 'import w from "@aca/web";' },
      { path: "packages/web-extra/x.ts", source: 'import w from "@aca/server";' },
    ];
    assert.deepStrictEqual(packageEdges(PACKAGES, files), []);
  });

  it("skips edges that point at the owner package", () => {
    const files = [
      { path: "packages/cli/src/a.ts", source: 'import a from "./b.js"; import c from "aca/x";' },
    ];
    assert.deepStrictEqual(packageEdges(PACKAGES, files), []);
  });

  it("keeps the specifier as written", () => {
    const files = [{ path: "packages/cli/src/a.ts", source: "import w from '@aca/web';" }];
    assert.equal(packageEdges(PACKAGES, files)[0].specifier, "@aca/web");
  });

  it("sorts by from, to, file, then specifier", () => {
    const files = [
      { path: "packages/web/src/z.ts", source: 'import s from "@aca/server";' },
      { path: "packages/server/src/b.ts", source: 'import w from "@aca/web";' },
      { path: "packages/server/src/a.ts", source: 'import w2 from "@aca/web/z"; import w from "@aca/web/a";' },
      { path: "packages/cli/src/c.ts", source: 'import w from "@aca/web"; import s from "@aca/server";' },
    ];
    const keys = packageEdges(PACKAGES, files).map((e) => [e.from, e.to, e.file, e.specifier].join("|"));
    assert.deepStrictEqual(keys, [
      "cli|server|packages/cli/src/c.ts|@aca/server",
      "cli|web|packages/cli/src/c.ts|@aca/web",
      "server|web|packages/server/src/a.ts|@aca/web/a",
      "server|web|packages/server/src/a.ts|@aca/web/z",
      "server|web|packages/server/src/b.ts|@aca/web",
      "web|server|packages/web/src/z.ts|@aca/server",
    ]);
  });

  it("sorts with code-unit order, not locale order", () => {
    const upper = pkg("B", "@aca/B");
    const lower = pkg("a", "@aca/a");
    const target = pkg("t", "@aca/t");
    const files = [
      { path: "packages/a/src/x.ts", source: 'import t from "@aca/t";' },
      { path: "packages/B/src/x.ts", source: 'import t from "@aca/t";' },
    ];
    assert.deepStrictEqual(
      packageEdges([lower, upper, target], files).map((e) => e.from),
      ["B", "a"],
    );
  });

  it("sorts files by code-unit order within one pair", () => {
    const files = [
      { path: "packages/cli/src/a.ts", source: 'import w from "@aca/web";' },
      { path: "packages/cli/src/B.ts", source: 'import w from "@aca/web";' },
    ];
    assert.deepStrictEqual(
      packageEdges(PACKAGES, files).map((e) => e.file),
      ["packages/cli/src/B.ts", "packages/cli/src/a.ts"],
    );
  });

  it("sorts specifiers by code-unit order within one file", () => {
    const files = [
      { path: "packages/cli/src/a.ts", source: 'import x from "@aca/web/a"; import y from "@aca/web/B";' },
    ];
    assert.deepStrictEqual(
      packageEdges(PACKAGES, files).map((e) => e.specifier),
      ["@aca/web/B", "@aca/web/a"],
    );
  });

  it("gives two edges for two files with the same import", () => {
    const files = [
      { path: "packages/cli/src/b.ts", source: 'import w from "@aca/web";' },
      { path: "packages/cli/src/a.ts", source: 'import w from "@aca/web";' },
    ];
    assert.equal(packageEdges(PACKAGES, files).length, 2);
  });

  it("gives one edge for one file importing the same specifier twice", () => {
    const files = [
      { path: "packages/cli/src/a.ts", source: 'import w from "@aca/web"; import v from "@aca/web"; require("@aca/web");' },
    ];
    assert.equal(packageEdges(PACKAGES, files).length, 1);
  });

  it("returns an empty array for empty inputs", () => {
    assert.deepStrictEqual(packageEdges([], []), []);
    assert.deepStrictEqual(packageEdges(PACKAGES, []), []);
    assert.deepStrictEqual(
      packageEdges([], [{ path: "packages/cli/src/a.ts", source: 'import w from "@aca/web";' }]),
      [],
    );
  });

  it("does not mutate its inputs", () => {
    const packages = clone(PACKAGES);
    const files = [
      { path: "packages/web/src/z.ts", source: 'import s from "@aca/server";' },
      { path: "packages/cli/src/c.ts", source: 'import w from "@aca/web";' },
    ];
    const filesBefore = clone(files);
    packageEdges(packages, files);
    assert.deepStrictEqual(packages, PACKAGES);
    assert.deepStrictEqual(files, filesBefore);
  });
});

describe("declaredEdges", () => {
  it("emits an edge for a dependency on another workspace package", () => {
    const packages = [
      pkg("server", "@aca/server", { dependencies: { "@aca/web": "*", react: "1" } }),
      pkg("web", "@aca/web"),
    ];
    assert.deepStrictEqual(declaredEdges(packages), [
      {
        from: "server",
        to: "web",
        file: "packages/server/package.json",
        specifier: "@aca/web",
        kind: "declared",
        scope: "manifest",
      },
    ]);
  });

  it("emits one edge when a name is in several sections", () => {
    const packages = [
      pkg("server", "@aca/server", {
        dependencies: { "@aca/web": "*" },
        devDependencies: { "@aca/web": "*" },
        peerDependencies: { "@aca/web": "*" },
      }),
      pkg("web", "@aca/web"),
    ];
    assert.equal(declaredEdges(packages).length, 1);
  });

  it("reads devDependencies", () => {
    const packages = [pkg("server", "@aca/server", { devDependencies: { "@aca/web": "*" } }), pkg("web", "@aca/web")];
    assert.deepStrictEqual(declaredEdges(packages).map((e) => [e.from, e.to]), [["server", "web"]]);
  });

  it("reads peerDependencies", () => {
    const packages = [pkg("server", "@aca/server", { peerDependencies: { "@aca/web": "*" } }), pkg("web", "@aca/web")];
    assert.deepStrictEqual(declaredEdges(packages).map((e) => [e.from, e.to]), [["server", "web"]]);
  });

  it("reads optionalDependencies", () => {
    const packages = [pkg("server", "@aca/server", { optionalDependencies: { "@aca/web": "*" } }), pkg("web", "@aca/web")];
    assert.deepStrictEqual(declaredEdges(packages).map((e) => [e.from, e.to]), [["server", "web"]]);
  });

  it("emits no edge for a package listing its own name", () => {
    const packages = [pkg("web", "@aca/web", { dependencies: { "@aca/web": "*" } })];
    assert.deepStrictEqual(declaredEdges(packages), []);
  });

  it("emits no edge for a manifest without dependency sections", () => {
    assert.deepStrictEqual(declaredEdges(PACKAGES), []);
  });

  it("ignores dependencies on names that are not workspace packages", () => {
    const packages = [pkg("web", "@aca/web", { dependencies: { react: "1" } })];
    assert.deepStrictEqual(declaredEdges(packages), []);
  });

  it("returns an empty array for no packages", () => {
    assert.deepStrictEqual(declaredEdges([]), []);
  });

  it("sorts by from, then to, using code-unit order", () => {
    const packages = [
      pkg("web", "@aca/web", { dependencies: { "@aca/server": "*" } }),
      pkg("a", "@aca/a", { dependencies: { "@aca/web": "*", "@aca/server": "*", "@aca/B": "*" } }),
      pkg("B", "@aca/B", { dependencies: { "@aca/web": "*" } }),
      pkg("server", "@aca/server"),
    ];
    assert.deepStrictEqual(
      declaredEdges(packages).map((e) => `${e.from}>${e.to}`),
      ["B>web", "a>B", "a>server", "a>web", "web>server"],
    );
  });

  it("does not mutate its input", () => {
    const packages = [
      pkg("server", "@aca/server", { dependencies: { "@aca/web": "*" } }),
      pkg("web", "@aca/web"),
    ];
    const before = clone(packages);
    declaredEdges(packages);
    assert.deepStrictEqual(packages, before);
  });
});

describe("checkEdges", () => {
  const allowedSW = [{ from: "server", to: "web" }];

  it("reports no violation for an allowed and declared src edge", () => {
    const result = checkEdges({
      edges: [edge(), declared("server", "web")],
      allowed: allowedSW,
      known: [],
    });
    assert.deepStrictEqual(result, { violations: [], knownViolations: [], stale: [], unjudged: [] });
  });

  it("reports a src edge missing from allowed as forbidden", () => {
    const result = checkEdges({ edges: [edge()], allowed: [], known: [] });
    assert.deepStrictEqual(result.violations, [
      {
        rule: "forbidden",
        from: "server",
        to: "web",
        file: "packages/server/src/a.ts",
        specifier: "@aca/web",
      },
    ]);
  });

  it("reports an allowed src edge without a declared edge as undeclared", () => {
    const result = checkEdges({ edges: [edge()], allowed: allowedSW, known: [] });
    assert.deepStrictEqual(result.violations, [
      {
        rule: "undeclared",
        from: "server",
        to: "web",
        file: "packages/server/src/a.ts",
        specifier: "@aca/web",
      },
    ]);
  });

  it("reports undeclared for relative src edges too", () => {
    const rel = edge({ kind: "relative", specifier: "../../web/src/x.js" });
    const result = checkEdges({ edges: [rel], allowed: allowedSW });
    assert.deepStrictEqual(result.violations.map((v) => v.rule), ["undeclared"]);
  });

  it("matches the declared edge by pair, not by file or specifier", () => {
    const other = { ...declared("server", "web"), specifier: "other", file: "elsewhere/package.json" };
    const result = checkEdges({ edges: [edge(), other], allowed: allowedSW });
    assert.deepStrictEqual(result.violations, []);
  });

  it("does not accept a declared edge for a different pair", () => {
    const result = checkEdges({ edges: [edge(), declared("server", "cli")], allowed: [...allowedSW, { from: "server", to: "cli" }] });
    assert.deepStrictEqual(result.violations.map((v) => `${v.rule}:${v.to}`), ["undeclared:web"]);
  });

  it("reports a forbidden edge once, never also as undeclared", () => {
    const result = checkEdges({ edges: [edge()], allowed: [], known: [] });
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0].rule, "forbidden");
  });

  it("reports a declared edge missing from allowed as forbidden with the manifest file", () => {
    const result = checkEdges({ edges: [declared("server", "web")], allowed: [], known: [] });
    assert.deepStrictEqual(result.violations, [
      {
        rule: "forbidden",
        from: "server",
        to: "web",
        file: "packages/server/package.json",
        specifier: "@aca/web",
      },
    ]);
  });

  it("does not report a declared edge that is allowed", () => {
    const result = checkEdges({ edges: [declared("server", "web")], allowed: allowedSW });
    assert.deepStrictEqual(result.violations, []);
  });

  it("matches allowed by direction", () => {
    const result = checkEdges({ edges: [edge({ from: "web", to: "server" })], allowed: allowedSW });
    assert.deepStrictEqual(result.violations.map((v) => v.rule), ["forbidden"]);
  });

  it("lists non-src import edges as unjudged without a violation", () => {
    const other = edge({ scope: "other", file: "packages/server/e2e/a.ts" });
    const result = checkEdges({ edges: [other], allowed: [], known: [] });
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.unjudged, [other]);
  });

  it("keeps unjudged edges in input order and judges the rest", () => {
    const u1 = edge({ scope: "other", file: "packages/server/z.ts" });
    const u2 = edge({ scope: "other", file: "packages/server/a.ts" });
    const judged = edge();
    const result = checkEdges({ edges: [u1, judged, u2], allowed: [] });
    assert.deepStrictEqual(result.unjudged, [u1, u2]);
    assert.equal(result.violations.length, 1);
  });

  it("keeps violations in input order", () => {
    const e1 = edge({ file: "packages/server/src/z.ts" });
    const e2 = edge({ file: "packages/server/src/a.ts", to: "cli" });
    const e3 = edge({ file: "packages/server/src/m.ts", to: "nameless" });
    const result = checkEdges({ edges: [e1, e2, e3], allowed: [] });
    assert.deepStrictEqual(result.violations.map((v) => v.file), [
      "packages/server/src/z.ts",
      "packages/server/src/a.ts",
      "packages/server/src/m.ts",
    ]);
  });

  it("moves a violation that matches a known entry to knownViolations", () => {
    const known = [{ rule: "forbidden", from: "server", to: "web" }];
    const result = checkEdges({ edges: [edge()], allowed: [], known });
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.knownViolations, [
      {
        rule: "forbidden",
        from: "server",
        to: "web",
        file: "packages/server/src/a.ts",
        specifier: "@aca/web",
      },
    ]);
    assert.deepStrictEqual(result.stale, []);
  });

  it("moves every violation of a known pair and keeps their order", () => {
    const e1 = edge({ file: "packages/server/src/b.ts" });
    const e2 = edge({ file: "packages/server/src/a.ts" });
    const known = [{ rule: "forbidden", from: "server", to: "web" }];
    const result = checkEdges({ edges: [e1, e2], allowed: [], known });
    assert.deepStrictEqual(result.knownViolations.map((v) => v.file), [
      "packages/server/src/b.ts",
      "packages/server/src/a.ts",
    ]);
    assert.deepStrictEqual(result.stale, []);
  });

  it("splits known and unknown violations while keeping each in input order", () => {
    const e1 = edge({ file: "packages/server/src/1.ts" });
    const e2 = edge({ file: "packages/server/src/2.ts", to: "cli" });
    const e3 = edge({ file: "packages/server/src/3.ts" });
    const e4 = edge({ file: "packages/server/src/4.ts", to: "cli" });
    const known = [{ rule: "forbidden", from: "server", to: "web" }];
    const result = checkEdges({ edges: [e1, e2, e3, e4], allowed: [], known });
    assert.deepStrictEqual(result.violations.map((v) => v.file), [
      "packages/server/src/2.ts",
      "packages/server/src/4.ts",
    ]);
    assert.deepStrictEqual(result.knownViolations.map((v) => v.file), [
      "packages/server/src/1.ts",
      "packages/server/src/3.ts",
    ]);
  });

  it("does not match a known entry with the right pair but the other rule", () => {
    const known = [{ rule: "undeclared", from: "server", to: "web" }];
    const result = checkEdges({ edges: [edge()], allowed: [], known });
    assert.deepStrictEqual(result.violations.map((v) => v.rule), ["forbidden"]);
    assert.deepStrictEqual(result.knownViolations, []);
    assert.deepStrictEqual(result.stale, known);
  });

  it("does not match a known entry for a different pair", () => {
    const known = [{ rule: "forbidden", from: "server", to: "cli" }];
    const result = checkEdges({ edges: [edge()], allowed: [], known });
    assert.equal(result.violations.length, 1);
    assert.deepStrictEqual(result.stale, known);
  });

  it("returns a known entry that matches nothing in stale", () => {
    const known = [{ rule: "forbidden", from: "cli", to: "web" }];
    const result = checkEdges({ edges: [], allowed: [], known });
    assert.deepStrictEqual(result.stale, known);
    assert.deepStrictEqual(result.violations, []);
    assert.deepStrictEqual(result.knownViolations, []);
  });

  it("keeps stale entries in the order of known", () => {
    const k1 = { rule: "forbidden", from: "z", to: "a" };
    const k2 = { rule: "undeclared", from: "server", to: "web" };
    const k3 = { rule: "forbidden", from: "a", to: "z" };
    const result = checkEdges({ edges: [edge()], allowed: allowedSW, known: [k1, k2, k3] });
    assert.deepStrictEqual(result.stale, [k1, k3]);
    assert.deepStrictEqual(result.knownViolations.map((v) => v.rule), ["undeclared"]);
  });

  it("does not match a known entry against unjudged edges", () => {
    const known = [{ rule: "forbidden", from: "server", to: "web" }];
    const result = checkEdges({ edges: [edge({ scope: "other" })], allowed: [], known });
    assert.deepStrictEqual(result.stale, known);
  });

  it("behaves as an empty known list when known is omitted", () => {
    const result = checkEdges({ edges: [edge()], allowed: [] });
    assert.deepStrictEqual(Object.keys(result).sort(), ["knownViolations", "stale", "unjudged", "violations"]);
    assert.equal(result.violations.length, 1);
    assert.deepStrictEqual(result.stale, []);
    assert.deepStrictEqual(result.knownViolations, []);
  });

  it("throws TypeError when edges is not an array", () => {
    assert.throws(() => checkEdges({ edges: null, allowed: [], known: [] }), TypeError);
    assert.throws(() => checkEdges({ edges: undefined, allowed: [] }), TypeError);
  });

  it("throws TypeError when allowed is not an array", () => {
    assert.throws(() => checkEdges({ edges: [], allowed: "x", known: [] }), TypeError);
    assert.throws(() => checkEdges({ edges: [] }), TypeError);
  });

  it("returns four empty arrays for empty input", () => {
    assert.deepStrictEqual(checkEdges({ edges: [], allowed: [], known: [] }), {
      violations: [],
      knownViolations: [],
      stale: [],
      unjudged: [],
    });
  });

  it("does not mutate its inputs", () => {
    const input = {
      edges: [edge(), edge({ scope: "other" }), declared("server", "cli")],
      allowed: [{ from: "server", to: "cli" }],
      known: [{ rule: "forbidden", from: "x", to: "y" }],
    };
    const before = clone(input);
    checkEdges(input);
    assert.deepStrictEqual(input, before);
  });
});

describe("readRepository", () => {
  const withRepo = (setup, run) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pkgdeps-acc-"));
    try {
      setup(root);
      return run(root);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  };

  const write = (root, rel, content = "") => {
    const abs = path.join(root, ...rel.split("/"));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  };

  const manifest = (name) => JSON.stringify({ name });

  it("returns packages sorted by id with parsed manifests", () => {
    withRepo(
      (root) => {
        write(root, "packages/b/package.json", JSON.stringify({ name: "@x/b", version: "1.0.0" }));
        write(root, "packages/a/package.json", JSON.stringify({ name: "@x/a" }));
      },
      (root) => {
        const { packages } = readRepository(root);
        assert.deepStrictEqual(packages, [
          { id: "a", dir: "packages/a", manifest: { name: "@x/a" } },
          { id: "b", dir: "packages/b", manifest: { name: "@x/b", version: "1.0.0" } },
        ]);
      },
    );
  });

  it("sorts package ids by code-unit order", () => {
    withRepo(
      (root) => {
        write(root, "packages/a/package.json", manifest("a"));
        write(root, "packages/B/package.json", manifest("B"));
      },
      (root) => {
        assert.deepStrictEqual(readRepository(root).packages.map((p) => p.id), ["B", "a"]);
      },
    );
  });

  it("returns exactly the documented keys", () => {
    withRepo(
      (root) => {
        write(root, "packages/a/package.json", manifest("a"));
        write(root, "packages/a/src/x.ts", "x");
      },
      (root) => {
        const result = readRepository(root);
        assert.deepStrictEqual(Object.keys(result).sort(), ["files", "packages"]);
        assert.deepStrictEqual(Object.keys(result.packages[0]).sort(), ["dir", "id", "manifest"]);
        assert.deepStrictEqual(Object.keys(result.files[0]).sort(), ["path", "source"]);
      },
    );
  });

  it("skips a folder without package.json and its files", () => {
    withRepo(
      (root) => {
        write(root, "packages/a/package.json", manifest("a"));
        write(root, "packages/a/src/x.ts", "a");
        write(root, "packages/loose/src/y.ts", "loose");
      },
      (root) => {
        const { packages, files } = readRepository(root);
        assert.deepStrictEqual(packages.map((p) => p.id), ["a"]);
        assert.deepStrictEqual(files.map((f) => f.path), ["packages/a/src/x.ts"]);
      },
    );
  });

  it("reads source and style files but not other extensions", () => {
    withRepo(
      (root) => {
        write(root, "packages/a/package.json", manifest("a"));
        write(root, "packages/a/src/x.ts", "ts");
        write(root, "packages/a/style.css", "css");
        write(root, "packages/a/readme.md", "md");
        write(root, "packages/a/data.json", "{}");
        write(root, "packages/a/notes.txt", "txt");
      },
      (root) => {
        const { files } = readRepository(root);
        assert.deepStrictEqual(files, [
          { path: "packages/a/src/x.ts", source: "ts" },
          { path: "packages/a/style.css", source: "css" },
        ]);
      },
    );
  });

  it("reads every listed extension", () => {
    const names = ["a.ts", "b.tsx", "c.mts", "d.cts", "e.js", "f.jsx", "g.mjs", "h.cjs", "i.css", "j.d.ts"];
    withRepo(
      (root) => {
        write(root, "packages/a/package.json", manifest("a"));
        for (const n of names) write(root, `packages/a/${n}`, n);
        write(root, "packages/a/k.tsx.bak", "no");
        write(root, "packages/a/l.json", "no");
      },
      (root) => {
        assert.deepStrictEqual(
          readRepository(root).files.map((f) => f.path),
          names.map((n) => `packages/a/${n}`).sort(),
        );
      },
    );
  });

  it("reads files as UTF-8", () => {
    withRepo(
      (root) => {
        write(root, "packages/a/package.json", manifest("a"));
        write(root, "packages/a/src/u.ts", "// héllo ☃\n");
      },
      (root) => {
        assert.equal(readRepository(root).files[0].source, "// héllo ☃\n");
      },
    );
  });

  it("skips node_modules, dist, .cache and deep out directories", () => {
    withRepo(
      (root) => {
        write(root, "packages/a/package.json", manifest("a"));
        write(root, "packages/a/src/keep.ts", "keep");
        write(root, "packages/a/node_modules/m/index.js", "no");
        write(root, "packages/a/dist/index.js", "no");
        write(root, "packages/a/src/.cache/c.js", "no");
        write(root, "packages/a/src/deep/out/o.js", "no");
      },
      (root) => {
        assert.deepStrictEqual(readRepository(root).files.map((f) => f.path), ["packages/a/src/keep.ts"]);
      },
    );
  });

  it("skips build, coverage and dot directories at any depth", () => {
    withRepo(
      (root) => {
        write(root, "packages/a/package.json", manifest("a"));
        write(root, "packages/a/src/keep.ts", "keep");
        write(root, "packages/a/build/b.js", "no");
        write(root, "packages/a/coverage/c.js", "no");
        write(root, "packages/a/.hidden/h.js", "no");
        write(root, "packages/a/src/x/y/node_modules/n.js", "no");
        write(root, "packages/a/src/x/y/dist/d.js", "no");
        write(root, "packages/a/src/x/build/b.js", "no");
        write(root, "packages/a/src/x/coverage/c.js", "no");
        write(root, "packages/a/src/x/.git/g.js", "no");
      },
      (root) => {
        assert.deepStrictEqual(readRepository(root).files.map((f) => f.path), ["packages/a/src/keep.ts"]);
      },
    );
  });

  it("skips only exact directory names, not similar ones", () => {
    withRepo(
      (root) => {
        write(root, "packages/a/package.json", manifest("a"));
        write(root, "packages/a/distribution/d.js", "d");
        write(root, "packages/a/builder/b.js", "b");
      },
      (root) => {
        assert.deepStrictEqual(readRepository(root).files.map((f) => f.path), [
          "packages/a/builder/b.js",
          "packages/a/distribution/d.js",
        ]);
      },
    );
  });

  it("skips symbolic links to files and directories", () => {
    withRepo(
      (root) => {
        write(root, "packages/a/package.json", manifest("a"));
        write(root, "packages/a/src/real.ts", "real");
        write(root, "shared/lib/inner.ts", "inner");
        fs.symlinkSync(path.join(root, "packages/a/src/real.ts"), path.join(root, "packages/a/src/link.ts"));
        fs.symlinkSync(path.join(root, "shared/lib"), path.join(root, "packages/a/linked"));
      },
      (root) => {
        assert.deepStrictEqual(readRepository(root).files.map((f) => f.path), ["packages/a/src/real.ts"]);
      },
    );
  });

  it("returns empty results when the packages folder does not exist", () => {
    withRepo(
      (root) => {
        write(root, "other/x.ts", "x");
      },
      (root) => {
        assert.deepStrictEqual(readRepository(root), { packages: [], files: [] });
      },
    );
  });

  it("throws SyntaxError for an invalid package.json", () => {
    withRepo(
      (root) => {
        write(root, "packages/a/package.json", "{ nope");
      },
      (root) => {
        assert.throws(() => readRepository(root), SyntaxError);
      },
    );
  });

  it("uses forward slashes and a packages/ prefix in file paths", () => {
    withRepo(
      (root) => {
        write(root, "packages/a/package.json", manifest("a"));
        write(root, "packages/a/src/deep/er/x.ts", "x");
        write(root, "packages/b/package.json", manifest("b"));
        write(root, "packages/b/y.js", "y");
      },
      (root) => {
        const { files } = readRepository(root);
        assert.deepStrictEqual(files.map((f) => f.path), ["packages/a/src/deep/er/x.ts", "packages/b/y.js"]);
        for (const f of files) {
          assert.ok(f.path.startsWith("packages/"));
          assert.ok(!f.path.includes("\\"));
        }
      },
    );
  });

  it("sorts files across packages by path with code-unit order", () => {
    withRepo(
      (root) => {
        write(root, "packages/a/package.json", manifest("a"));
        write(root, "packages/a/src/a-b.ts", "1");
        write(root, "packages/a/src/a/x.ts", "2");
        write(root, "packages/a/src/B.ts", "3");
        write(root, "packages/a/src/a.ts", "4");
        write(root, "packages/b/package.json", manifest("b"));
        write(root, "packages/b/z.ts", "5");
      },
      (root) => {
        const paths = readRepository(root).files.map((f) => f.path);
        assert.deepStrictEqual(paths, [...paths].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)));
        assert.deepStrictEqual(paths, [
          "packages/a/src/B.ts",
          "packages/a/src/a-b.ts",
          "packages/a/src/a.ts",
          "packages/a/src/a/x.ts",
          "packages/b/z.ts",
        ]);
      },
    );
  });
});
