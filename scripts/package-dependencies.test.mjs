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

const PACKAGES = [
  { id: "web", dir: "packages/web", manifest: { name: "@aca/web" } },
  { id: "server", dir: "packages/server", manifest: { name: "@aca/server" } },
  { id: "cli", dir: "packages/cli", manifest: { name: "aca" } },
  { id: "nameless", dir: "packages/nameless", manifest: {} },
];

describe("importSpecifiers", () => {
  it("reads default imports with either quote style", () => {
    assert.deepEqual(importSpecifiers('import a from "x";'), ["x"]);
    assert.deepEqual(importSpecifiers("import a from 'x';"), ["x"]);
  });

  it("reads import lists spread over several lines", () => {
    assert.deepEqual(importSpecifiers('import {\n  a,\n  b\n} from "./m.js";'), ["./m.js"]);
  });

  it("reads type-only imports", () => {
    assert.deepEqual(importSpecifiers('import type { T } from "@s/p/sub";'), ["@s/p/sub"]);
  });

  it("reads export from forms", () => {
    assert.deepEqual(
      importSpecifiers('export * from "./a.js"; export { b } from "./b.js";'),
      ["./a.js", "./b.js"],
    );
  });

  it("reads side-effect imports", () => {
    assert.deepEqual(importSpecifiers('import "./side.css";'), ["./side.css"]);
  });

  it("reads dynamic imports with a string literal", () => {
    assert.deepEqual(importSpecifiers('const m = await import("./lazy.js");'), ["./lazy.js"]);
  });

  it("reads require calls", () => {
    assert.deepEqual(importSpecifiers('const m = require("dep");'), ["dep"]);
  });

  it("reads CSS @import forms", () => {
    assert.deepEqual(
      importSpecifiers('@import "./a.css"; @import url("./b.css");'),
      ["./a.css", "./b.css"],
    );
  });

  it("returns specifiers in order of appearance in the source", () => {
    const source =
      'const a = require("r1");\nimport "s2";\nimport b from "f3";\nexport * from "e4";\nconst c = await import("d5");';
    assert.deepEqual(importSpecifiers(source), ["r1", "s2", "f3", "e4", "d5"]);
  });

  it("orders a plain @import before a later @import url()", () => {
    assert.deepEqual(
      importSpecifiers('@import url("./b.css");\n@import "./a.css";'),
      ["./b.css", "./a.css"],
    );
  });

  it("keeps a repeated specifier at its earliest position", () => {
    const source = 'const x = require("z");\nimport a from "y";\nimport b from "z";';
    assert.deepEqual(importSpecifiers(source), ["z", "y"]);
  });

  it("ignores later duplicates of an earlier specifier", () => {
    const source = 'import a from "one"; const b = require("two"); import c from "one";';
    assert.deepEqual(importSpecifiers(source), ["one", "two"]);
  });

  it("returns each specifier once", () => {
    assert.deepEqual(importSpecifiers('import a from "x"; import b from "x";'), ["x"]);
  });

  it("ignores non-literal dynamic imports and requires", () => {
    const source = "import(name); require(name); import(`./${a}.js`);";
    assert.deepEqual(importSpecifiers(source), []);
  });

  it("requires whole words for import, require, and from", () => {
    assert.deepEqual(
      importSpecifiers('transform "x"; platform("x"); reimport("x"); myrequire("x");'),
      [],
    );
  });

  it("ignores empty specifiers", () => {
    assert.deepEqual(importSpecifiers('import a from "";'), []);
  });

  it("returns an empty list for an empty source", () => {
    assert.deepEqual(importSpecifiers(""), []);
  });

  it("throws TypeError for non-string input", () => {
    assert.throws(() => importSpecifiers(42), TypeError);
    assert.throws(() => importSpecifiers(null), TypeError);
    assert.throws(() => importSpecifiers(undefined), TypeError);
    assert.throws(() => importSpecifiers({}), TypeError);
  });
});

describe("targetPackage", () => {
  it("matches bare specifiers to package names and subpaths", () => {
    assert.equal(targetPackage("@aca/web", "packages/server/src/a.ts", PACKAGES), "web");
    assert.equal(targetPackage("@aca/web/ui/Tag", "packages/server/src/a.ts", PACKAGES), "web");
  });

  it("does not match a prefix that is not followed by a slash", () => {
    assert.equal(targetPackage("@aca/webby", "packages/server/src/a.ts", PACKAGES), null);
    assert.equal(targetPackage("aca-extra", "packages/server/src/a.ts", PACKAGES), null);
    assert.equal(targetPackage("aca/x", "packages/server/src/a.ts", PACKAGES), "cli");
  });

  it("returns null for external modules and absolute paths", () => {
    assert.equal(targetPackage("react", "packages/server/src/a.ts", PACKAGES), null);
    assert.equal(targetPackage("node:fs", "packages/server/src/a.ts", PACKAGES), null);
    assert.equal(targetPackage("/abs/path", "packages/server/src/a.ts", PACKAGES), null);
  });

  it("resolves relative specifiers against the importing file", () => {
    assert.equal(targetPackage("../../server/src/x.js", "packages/cli/src/cli.ts", PACKAGES), "server");
    assert.equal(targetPackage("./local.js", "packages/cli/src/cli.ts", PACKAGES), "cli");
  });

  it("returns null for a relative result outside every package", () => {
    assert.equal(targetPackage("../../web-extra/x.js", "packages/cli/src/cli.ts", PACKAGES), null);
    assert.equal(targetPackage("../../../../outside.js", "packages/cli/src/cli.ts", PACKAGES), null);
    assert.equal(targetPackage("..", "packages/web/a.ts", PACKAGES), null);
  });

  it("matches a package without a manifest name by directory", () => {
    assert.equal(targetPackage("../../nameless/x.js", "packages/cli/src/cli.ts", PACKAGES), "nameless");
  });

  it("returns null when no packages are given", () => {
    assert.equal(targetPackage("@aca/web", "packages/server/src/a.ts", []), null);
    assert.equal(targetPackage("./x.js", "packages/server/src/a.ts", []), null);
  });

  it("prefers the longest matching name", () => {
    const packages = [
      { id: "one", dir: "packages/one", manifest: { name: "aca" } },
      { id: "two", dir: "packages/two", manifest: { name: "aca/sub" } },
    ];
    assert.equal(targetPackage("aca/sub/x", "packages/one/src/a.ts", packages), "two");
  });

  it("never matches a bare specifier to a package without a name", () => {
    assert.equal(targetPackage("@aca/web", "packages/server/src/a.ts", [PACKAGES[3]]), null);
  });
});

describe("packageEdges", () => {
  it("produces one package edge for a src file", () => {
    const files = [
      {
        path: "packages/server/src/a.ts",
        source:
          'import Tag from "@aca/web/ui/Tag";\nimport b from "./b.js";\nimport React from "react";',
      },
    ];
    assert.deepEqual(packageEdges(PACKAGES, files), [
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

  it("marks cross-package relative imports as relative and non-src as other", () => {
    const files = [
      { path: "packages/cli/e2e/x.ts", source: 'import y from "../../server/src/y.js";' },
    ];
    assert.deepEqual(packageEdges(PACKAGES, files), [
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

  it("treats src-extra as other scope because only src/ counts", () => {
    const files = [{ path: "packages/cli/src-extra/x.ts", source: 'import w from "@aca/web";' }];
    const edges = packageEdges(PACKAGES, files);
    assert.equal(edges.length, 1);
    assert.equal(edges[0].scope, "other");
  });

  it("skips files owned by no package", () => {
    const files = [
      { path: "README.ts", source: 'import w from "@aca/web";' },
      { path: "other/x.ts", source: 'import w from "@aca/web";' },
    ];
    assert.deepEqual(packageEdges(PACKAGES, files), []);
  });

  it("sorts edges by from, to, file, and specifier", () => {
    const files = [
      { path: "packages/server/src/a.ts", source: 'import w from "@aca/web";' },
      { path: "packages/cli/src/x.ts", source: 'import s from "../../server/src/x.js";' },
    ];
    const edges = packageEdges(PACKAGES, files);
    assert.deepEqual(
      edges.map((edge) => `${edge.from}->${edge.to}`),
      ["cli->server", "server->web"],
    );
  });

  it("deduplicates a specifier within one file but keeps one edge per file", () => {
    const specifier = 'import w from "@aca/web";';
    const files = [
      { path: "packages/server/src/a.ts", source: `${specifier}\n${specifier}` },
      { path: "packages/cli/src/x.ts", source: specifier },
    ];
    const edges = packageEdges(PACKAGES, files);
    assert.deepEqual(
      edges.map((edge) => edge.file),
      ["packages/cli/src/x.ts", "packages/server/src/a.ts"],
    );
  });

  it("returns an empty list for empty inputs", () => {
    assert.deepEqual(packageEdges([], []), []);
  });
});

describe("declaredEdges", () => {
  it("reads a dependency on another workspace package", () => {
    const packages = [
      { id: "server", dir: "packages/server", manifest: { dependencies: { "@aca/web": "*", react: "1" } } },
      ...PACKAGES,
    ];
    assert.deepEqual(declaredEdges(packages), [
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

  it("yields one edge for a name listed in several sections", () => {
    const packages = [
      {
        id: "server",
        dir: "packages/server",
        manifest: { dependencies: { "@aca/web": "*" }, devDependencies: { "@aca/web": "*" } },
      },
      ...PACKAGES,
    ];
    const edges = declaredEdges(packages);
    assert.equal(edges.length, 1);
    assert.equal(edges[0].to, "web");
  });

  it("reads peer and optional dependency sections", () => {
    const packages = [
      {
        id: "cli",
        dir: "packages/cli",
        manifest: { peerDependencies: { "@aca/server": "^1" }, optionalDependencies: { "@aca/web": "*" } },
      },
      ...PACKAGES,
    ];
    const edges = declaredEdges(packages);
    assert.deepEqual(
      edges.map((edge) => `${edge.from}->${edge.to}`).sort(),
      ["cli->server", "cli->web"],
    );
  });

  it("ignores a package depending on its own name", () => {
    const packages = [{ id: "web", dir: "packages/web", manifest: { name: "@aca/web", dependencies: { "@aca/web": "*" } } }];
    assert.deepEqual(declaredEdges(packages), []);
  });

  it("returns nothing for manifests without dependency sections or empty input", () => {
    assert.deepEqual(declaredEdges(PACKAGES), []);
    assert.deepEqual(declaredEdges([]), []);
  });
});

describe("checkEdges", () => {
  const srcEdge = (from, to) => ({
    from,
    to,
    file: `packages/${from}/src/x.ts`,
    specifier: to,
    kind: "package",
    scope: "src",
  });
  const declaredEdge = (from, to) => ({
    from,
    to,
    file: `packages/${from}/package.json`,
    specifier: to,
    kind: "declared",
    scope: "manifest",
  });
  const otherEdge = (from, to) => ({ ...srcEdge(from, to), kind: "relative", scope: "other" });
  const pair = (from, to) => ({ from, to });

  it("accepts an allowed, declared src edge", () => {
    const edges = [srcEdge("server", "web"), declaredEdge("server", "web")];
    const result = checkEdges({ edges, allowed: [pair("server", "web")] });
    assert.deepEqual(result.violations, []);
    assert.deepEqual(result.knownViolations, []);
    assert.deepEqual(result.stale, []);
    assert.deepEqual(result.unjudged, []);
  });

  it("reports a src edge that is not allowed as forbidden", () => {
    const edges = [srcEdge("server", "web")];
    const result = checkEdges({ edges, allowed: [] });
    assert.deepEqual(result.violations, [
      { rule: "forbidden", from: "server", to: "web", file: "packages/server/src/x.ts", specifier: "web" },
    ]);
  });

  it("reports an allowed src edge with no declared edge as undeclared", () => {
    const edges = [srcEdge("server", "web")];
    const result = checkEdges({ edges, allowed: [pair("server", "web")] });
    assert.deepEqual(result.violations, [
      { rule: "undeclared", from: "server", to: "web", file: "packages/server/src/x.ts", specifier: "web" },
    ]);
  });

  it("reports a forbidden edge once and never also as undeclared", () => {
    const edges = [srcEdge("server", "web")];
    const result = checkEdges({ edges, allowed: [] });
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0].rule, "forbidden");
  });

  it("reports a declared edge that is not allowed as forbidden with the manifest file", () => {
    const edges = [declaredEdge("server", "web")];
    const result = checkEdges({ edges, allowed: [] });
    assert.deepEqual(result.violations, [
      { rule: "forbidden", from: "server", to: "web", file: "packages/server/package.json", specifier: "web" },
    ]);
  });

  it("leaves non-src edges unjudged", () => {
    const edges = [otherEdge("server", "web")];
    const result = checkEdges({ edges, allowed: [] });
    assert.deepEqual(result.violations, []);
    assert.deepEqual(result.unjudged, edges);
  });

  it("moves a violation matching a known entry to knownViolations", () => {
    const edges = [srcEdge("server", "web")];
    const known = [{ rule: "forbidden", from: "server", to: "web" }];
    const result = checkEdges({ edges, allowed: [], known });
    assert.deepEqual(result.violations, []);
    assert.equal(result.knownViolations.length, 1);
    assert.deepEqual(result.stale, []);
  });

  it("does not match a known entry with the other rule", () => {
    const edges = [srcEdge("server", "web")];
    const known = [{ rule: "undeclared", from: "server", to: "web" }];
    const result = checkEdges({ edges, allowed: [], known });
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0].rule, "forbidden");
    assert.deepEqual(result.knownViolations, []);
    assert.deepEqual(result.stale, known);
  });

  it("returns known entries that match nothing as stale", () => {
    const edges = [];
    const known = [{ rule: "forbidden", from: "server", to: "web" }];
    const result = checkEdges({ edges, allowed: [], known });
    assert.deepEqual(result.stale, known);
  });

  it("treats an omitted known list as empty", () => {
    const edges = [srcEdge("server", "web")];
    const result = checkEdges({ edges, allowed: [] });
    assert.equal(result.violations.length, 1);
    assert.deepEqual(result.knownViolations, []);
  });

  it("throws TypeError when edges or allowed is not an array", () => {
    assert.throws(() => checkEdges({ edges: null, allowed: [] }), TypeError);
    assert.throws(() => checkEdges({ edges: [], allowed: "x" }), TypeError);
  });

  it("returns four empty arrays for all-empty input", () => {
    const result = checkEdges({ edges: [], allowed: [], known: [] });
    assert.deepEqual(result, { violations: [], knownViolations: [], stale: [], unjudged: [] });
  });

  describe("known entries with a specifier", () => {
    const edge = (file, specifier) => ({
      from: "apps",
      to: "web",
      file,
      specifier,
      kind: "package",
      scope: "src",
    });
    const E1 = edge("packages/apps/src/a.ts", "@x/web/ui/Tag");
    const E2 = edge("packages/apps/src/b.ts", "@x/web/charts/Waterfall");
    const E3 = edge("packages/apps/src/c.ts", "@x/web/charts/Waterfall");
    const K_ANY = { rule: "forbidden", from: "apps", to: "web" };
    const K_WATERFALL = {
      rule: "forbidden",
      from: "apps",
      to: "web",
      specifier: "@x/web/charts/Waterfall",
    };
    const violationOf = (e) => ({
      rule: "forbidden",
      from: "apps",
      to: "web",
      file: e.file,
      specifier: e.specifier,
    });

    it("routes only violations with the same specifier to knownViolations", () => {
      const result = checkEdges({ edges: [E1, E2, E3], allowed: [], known: [K_WATERFALL] });
      assert.deepEqual(result.violations, [violationOf(E1)]);
      assert.deepEqual(result.knownViolations, [violationOf(E2), violationOf(E3)]);
      assert.deepEqual(result.stale, []);
    });

    it("marks a specifier entry stale when no violation carries it, even for the same pair", () => {
      const result = checkEdges({ edges: [E1], allowed: [], known: [K_WATERFALL] });
      assert.deepEqual(result.violations, [violationOf(E1)]);
      assert.deepEqual(result.knownViolations, []);
      assert.deepEqual(result.stale, [K_WATERFALL]);
    });

    it("matches regardless of the entry order in known", () => {
      const K_SPECIFIC = {
        rule: "forbidden",
        from: "apps",
        to: "web",
        specifier: "@x/web/ui/Missing",
      };
      const expectedKnown = [violationOf(E1), violationOf(E2)];
      const first = checkEdges({
        edges: [E1, E2],
        allowed: [],
        known: [K_SPECIFIC, K_ANY],
      });
      assert.deepEqual(first.violations, []);
      assert.deepEqual(first.knownViolations, expectedKnown);
      assert.deepEqual(first.stale, [K_SPECIFIC]);
      const second = checkEdges({
        edges: [E1, E2],
        allowed: [],
        known: [K_ANY, K_SPECIFIC],
      });
      assert.deepEqual(second.violations, []);
      assert.deepEqual(second.knownViolations, expectedKnown);
      assert.deepEqual(second.stale, [K_SPECIFIC]);
    });

    it("matches only the exact string, never a prefix or a different case", () => {
      const prefixResult = checkEdges({
        edges: [E2],
        allowed: [],
        known: [{ rule: "forbidden", from: "apps", to: "web", specifier: "@x/web/charts" }],
      });
      assert.deepEqual(prefixResult.violations, [violationOf(E2)]);
      assert.deepEqual(prefixResult.knownViolations, []);
      assert.equal(prefixResult.stale.length, 1);
      const caseResult = checkEdges({
        edges: [E2],
        allowed: [],
        known: [{ rule: "forbidden", from: "apps", to: "web", specifier: "@x/web/charts/waterfall" }],
      });
      assert.deepEqual(caseResult.violations, [violationOf(E2)]);
      assert.deepEqual(caseResult.knownViolations, []);
      assert.equal(caseResult.stale.length, 1);
    });

    it("orders knownViolations by the input order of edges, not by known", () => {
      const known = [
        { rule: "forbidden", from: "apps", to: "web", specifier: "@x/web/ui/Tag" },
        K_WATERFALL,
      ];
      const result = checkEdges({ edges: [E2, E1], allowed: [], known });
      assert.deepEqual(result.knownViolations, [violationOf(E2), violationOf(E1)]);
      assert.deepEqual(result.stale, []);
    });

    it("does not match a specific entry carrying the other rule", () => {
      const known = [
        { rule: "undeclared", from: "apps", to: "web", specifier: "@x/web/ui/Tag" },
      ];
      const result = checkEdges({ edges: [E1], allowed: [], known });
      assert.deepEqual(result.violations, [violationOf(E1)]);
      assert.deepEqual(result.knownViolations, []);
      assert.equal(result.stale.length, 1);
      assert.equal(result.stale[0], known[0]);
    });

    it("treats an explicitly undefined specifier like no specifier", () => {
      const known = [{ rule: "forbidden", from: "apps", to: "web", specifier: undefined }];
      const result = checkEdges({ edges: [E1, E2], allowed: [], known });
      assert.deepEqual(result.violations, []);
      assert.deepEqual(result.knownViolations, [violationOf(E1), violationOf(E2)]);
      assert.deepEqual(result.stale, []);
    });

    it("returns the same stale objects that were passed in known", () => {
      const entry = { ...K_WATERFALL };
      const result = checkEdges({ edges: [E1], allowed: [], known: [entry] });
      assert.equal(result.stale.length, 1);
      assert.equal(result.stale[0], entry);
      assert.equal(result.stale[0].specifier, "@x/web/charts/Waterfall");
    });

    it("throws TypeError for a specifier that is not a non-empty string", () => {
      for (const specifier of [42, null, {}, ""]) {
        assert.throws(
          () =>
            checkEdges({
              edges: [E1],
              allowed: [],
              known: [{ rule: "forbidden", from: "apps", to: "web", specifier }],
            }),
          TypeError,
        );
        assert.throws(
          () =>
            checkEdges({
              edges: [],
              allowed: [],
              known: [{ rule: "forbidden", from: "apps", to: "web", specifier }],
            }),
          TypeError,
        );
      }
    });

    it("matches a declared forbidden edge by its manifest specifier", () => {
      const declared = {
        from: "apps",
        to: "web",
        file: "packages/apps/package.json",
        specifier: "@x/web",
        kind: "declared",
        scope: "manifest",
      };
      const expected = {
        rule: "forbidden",
        from: "apps",
        to: "web",
        file: "packages/apps/package.json",
        specifier: "@x/web",
      };
      const exact = checkEdges({
        edges: [declared],
        allowed: [],
        known: [{ rule: "forbidden", from: "apps", to: "web", specifier: "@x/web" }],
      });
      assert.deepEqual(exact.knownViolations, [expected]);
      assert.deepEqual(exact.violations, []);
      const mismatched = checkEdges({
        edges: [declared],
        allowed: [],
        known: [{ rule: "forbidden", from: "apps", to: "web", specifier: "@x/web/ui/Tag" }],
      });
      assert.deepEqual(mismatched.violations, [expected]);
      assert.deepEqual(mismatched.knownViolations, []);
      assert.equal(mismatched.stale.length, 1);
    });

    it("does not mutate edges, allowed, or known", () => {
      const known = [K_ANY, { ...K_WATERFALL }];
      const edges = [E1, E2];
      const edgesCopy = JSON.parse(JSON.stringify(edges));
      const knownCopy = JSON.parse(JSON.stringify(known));
      checkEdges({ edges, allowed: [], known });
      assert.deepEqual(edges, edgesCopy);
      assert.deepEqual(known, knownCopy);
    });
  });
});

describe("readRepository", () => {
  const write = (filePath, content) => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
  };
  const withTempRepo = (t, build) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pkgdeps-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    build(root);
    return root;
  };

  it("lists packages sorted by id with parsed manifests", (t) => {
    const root = withTempRepo(t, (dir) => {
      write(path.join(dir, "packages", "b", "package.json"), '{"name": "b-pkg"}');
      write(path.join(dir, "packages", "a", "package.json"), '{"name": "a-pkg"}');
      fs.mkdirSync(path.join(dir, "packages", "nocfg"), { recursive: true });
      write(path.join(dir, "packages", "nocfg", "x.ts"), "export const x = 1;");
    });
    const result = readRepository(root);
    assert.deepEqual(
      result.packages.map((pkg) => pkg.id),
      ["a", "b"],
    );
    assert.deepEqual(result.packages[0].manifest, { name: "a-pkg" });
    assert.equal(result.packages[0].dir, "packages/a");
    assert.deepEqual(result.files, []);
  });

  it("reads only source extensions and skips build, cache, and output directories", (t) => {
    const root = withTempRepo(t, (dir) => {
      write(path.join(dir, "packages", "a", "package.json"), "{}");
      write(path.join(dir, "packages", "a", "src", "x.ts"), "export const x = 1;");
      write(path.join(dir, "packages", "a", "style.css"), "body { color: red; }");
      write(path.join(dir, "packages", "a", "readme.md"), "# a");
      write(path.join(dir, "packages", "a", "data.json"), "{}");
      write(path.join(dir, "packages", "a", "node_modules", "dep.js"), "module.exports = 1;");
      write(path.join(dir, "packages", "a", "dist", "x.ts"), "export const d = 1;");
      write(path.join(dir, "packages", "a", "src", ".cache", "x.ts"), "export const c = 1;");
      write(path.join(dir, "packages", "a", "src", "deep", "out", "x.ts"), "export const o = 1;");
    });
    assert.deepEqual(
      readRepository(root).files.map((file) => file.path),
      ["packages/a/src/x.ts", "packages/a/style.css"],
    );
  });

  it("reads file contents as UTF-8", (t) => {
    const root = withTempRepo(t, (dir) => {
      write(path.join(dir, "packages", "a", "package.json"), "{}");
      write(path.join(dir, "packages", "a", "src", "x.ts"), "const ü = 'ö';");
    });
    assert.equal(readRepository(root).files[0].source, "const ü = 'ö';");
  });

  it("skips symlinked files and symlinked directories", (t) => {
    const root = withTempRepo(t, (dir) => {
      write(path.join(dir, "outside", "hidden.ts"), "export const hidden = true;");
      write(path.join(dir, "packages", "a", "package.json"), "{}");
      write(path.join(dir, "packages", "a", "src", "keep.ts"), "export const keep = true;");
      fs.symlinkSync(path.join(dir, "outside", "hidden.ts"), path.join(dir, "packages", "a", "src", "link.ts"));
      fs.symlinkSync(path.join(dir, "outside"), path.join(dir, "packages", "a", "linked"));
    });
    assert.deepEqual(
      readRepository(root).files.map((file) => file.path),
      ["packages/a/src/keep.ts"],
    );
  });

  it("returns empty results when there is no packages folder", (t) => {
    const root = withTempRepo(t, () => {});
    assert.deepEqual(readRepository(root), { packages: [], files: [] });
  });

  it("throws SyntaxError on an invalid package.json", (t) => {
    const root = withTempRepo(t, (dir) => {
      write(path.join(dir, "packages", "a", "package.json"), "{ nope");
    });
    assert.throws(() => readRepository(root), SyntaxError);
  });

  it("uses POSIX paths that start with packages/", (t) => {
    const root = withTempRepo(t, (dir) => {
      write(path.join(dir, "packages", "a", "package.json"), "{}");
      write(path.join(dir, "packages", "a", "src", "x.ts"), "export const x = 1;");
    });
    const result = readRepository(root);
    assert.ok(result.files.every((file) => file.path.startsWith("packages/") && !file.path.includes("\\")));
  });
});
