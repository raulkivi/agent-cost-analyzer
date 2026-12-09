// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

// Regex-only scanning: comment awareness would need a real parser, which the
// spec does not require. \b guards keep import/require/from whole words.
const SOURCE_PATTERNS = [
  /\bimport\b[^;]*?\bfrom\s*(['"])([^'"]+)\1/g,
  /\bexport\b[^;]*?\bfrom\s*(['"])([^'"]+)\1/g,
  /\bimport\s*(['"])([^'"]+)\1/g,
  /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g,
  /\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)/g,
  /@import\s*(['"])([^'"]+)\1/g,
  /@import\s+url\(\s*(['"])([^'"]+)\1\s*\)/g,
];

export const importSpecifiers = (source) => {
  if (typeof source !== "string") {
    throw new TypeError("importSpecifiers requires a string source");
  }
  // Collect every match with the source position where its specifier starts,
  // then sort by that position so order follows the text, not the pattern.
  const matches = [];
  for (const pattern of SOURCE_PATTERNS) {
    pattern.lastIndex = 0; // shared module-level regexes carry lastIndex between runs
    let match = pattern.exec(source);
    while (match !== null) {
      // Only keywords, whitespace, and punctuation precede the opening quote
      // in a match, so the first occurrence of the quote is the delimiter.
      const start = match.index + match[0].indexOf(match[1]);
      matches.push({ start, specifier: match[2] });
      match = pattern.exec(source);
    }
  }
  matches.sort((a, b) => a.start - b.start);
  const found = [];
  const seen = new Set();
  for (const { specifier } of matches) {
    if (!seen.has(specifier)) {
      seen.add(specifier);
      found.push(specifier);
    }
  }
  return found;
};

const isRelative = (specifier) =>
  specifier === "." ||
  specifier === ".." ||
  specifier.startsWith("./") ||
  specifier.startsWith("../");

export const targetPackage = (specifier, importerFile, packages) => {
  if (isRelative(specifier)) {
    const resolved = path.posix.normalize(
      path.posix.join(path.posix.dirname(importerFile), specifier),
    );
    if (resolved.startsWith("..")) {
      return null;
    }
    // A directory match must be exact or segment-wise (dir + "/"), so a
    // sibling like packages/web-extra does not match packages/web.
    for (const pkg of packages) {
      if (resolved === pkg.dir || resolved.startsWith(pkg.dir + "/")) {
        return pkg.id;
      }
    }
    return null;
  }
  let best = null;
  for (const pkg of packages) {
    const name = pkg.manifest.name;
    if (typeof name !== "string" || name === "") {
      continue;
    }
    if (specifier === name || specifier.startsWith(name + "/")) {
      if (best === null || name.length > best.name.length) {
        best = { id: pkg.id, name };
      }
    }
  }
  return best === null ? null : best.id;
};

const compareStrings = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export const packageEdges = (packages, files) => {
  const edges = [];
  const seen = new Set();
  for (const file of files) {
    const owner = packages.find((pkg) => file.path.startsWith(pkg.dir + "/"));
    if (owner === undefined) {
      continue;
    }
    for (const specifier of importSpecifiers(file.source)) {
      const target = targetPackage(specifier, file.path, packages);
      if (target === null || target === owner.id) {
        continue;
      }
      const key = JSON.stringify([owner.id, target, file.path, specifier]);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      edges.push({
        from: owner.id,
        to: target,
        file: file.path,
        specifier,
        kind: isRelative(specifier) ? "relative" : "package",
        scope: file.path.startsWith(owner.dir + "/src/") ? "src" : "other",
      });
    }
  }
  return edges.sort(
    (a, b) =>
      compareStrings(a.from, b.from) ||
      compareStrings(a.to, b.to) ||
      compareStrings(a.file, b.file) ||
      compareStrings(a.specifier, b.specifier),
  );
};

const DEPENDENCY_SECTIONS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];

export const declaredEdges = (packages) => {
  const nameToId = new Map();
  for (const pkg of packages) {
    const name = pkg.manifest.name;
    if (typeof name === "string" && name !== "") {
      nameToId.set(name, pkg.id);
    }
  }
  const edges = [];
  const seen = new Set();
  for (const pkg of packages) {
    for (const section of DEPENDENCY_SECTIONS) {
      const deps = pkg.manifest[section];
      if (deps === undefined || deps === null || typeof deps !== "object") {
        continue;
      }
      for (const name of Object.keys(deps)) {
        const to = nameToId.get(name);
        if (to === undefined || to === pkg.id) {
          continue;
        }
        const key = pkg.id + "\u0000" + to;
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        edges.push({
          from: pkg.id,
          to,
          file: pkg.dir + "/package.json",
          specifier: name,
          kind: "declared",
          scope: "manifest",
        });
      }
    }
  }
  return edges.sort(
    (a, b) => compareStrings(a.from, b.from) || compareStrings(a.to, b.to),
  );
};

export const checkEdges = ({ edges, allowed, known }) => {
  if (!Array.isArray(edges)) {
    throw new TypeError("checkEdges requires edges to be an array");
  }
  if (!Array.isArray(allowed)) {
    throw new TypeError("checkEdges requires allowed to be an array");
  }
  const knownList = Array.isArray(known) ? known : [];
  // Reject bad specifiers up front so a typo never silently widens a match.
  for (const entry of knownList) {
    const specifier = entry.specifier;
    if (specifier !== undefined && (typeof specifier !== "string" || specifier === "")) {
      throw new TypeError(
        "checkEdges requires known entry specifiers to be non-empty strings",
      );
    }
  }
  const matchesEntry = (violation, entry) =>
    violation.rule === entry.rule &&
    violation.from === entry.from &&
    violation.to === entry.to &&
    (entry.specifier === undefined || entry.specifier === violation.specifier);
  const violations = [];
  const knownViolations = [];
  const unjudged = [];
  const isDeclaredPair = (from, to) =>
    edges.some(
      (edge) => edge.kind === "declared" && edge.from === from && edge.to === to,
    );
  for (const edge of edges) {
    if (edge.kind !== "declared" && edge.scope !== "src") {
      unjudged.push(edge);
      continue;
    }
    const allowedPair = allowed.some(
      (pair) => pair.from === edge.from && pair.to === edge.to,
    );
    let rule = null;
    if (!allowedPair) {
      rule = "forbidden";
    } else if (
      (edge.kind === "package" || edge.kind === "relative") &&
      !isDeclaredPair(edge.from, edge.to)
    ) {
      rule = "undeclared";
    }
    if (rule === null) {
      continue;
    }
    const violation = {
      rule,
      from: edge.from,
      to: edge.to,
      file: edge.file,
      specifier: edge.specifier,
    };
    const matchesKnown = knownList.some((entry) => matchesEntry(violation, entry));
    if (matchesKnown) {
      knownViolations.push(violation);
    } else {
      violations.push(violation);
    }
  }
  const allViolations = violations.concat(knownViolations);
  const stale = knownList.filter(
    (entry) => !allViolations.some((violation) => matchesEntry(violation, entry)),
  );
  return { violations, knownViolations, stale, unjudged };
};

const SOURCE_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".css",
];
const SKIPPED_DIR_NAMES = new Set(["node_modules", "dist", "out", "build", "coverage"]);

const toPosix = (target) => target.split(path.sep).join("/");

const collectSourceFiles = (root, dir, out) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) {
      continue;
    }
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIPPED_DIR_NAMES.has(entry.name) || entry.name.startsWith(".")) {
        continue;
      }
      collectSourceFiles(root, entryPath, out);
    } else if (
      entry.isFile() &&
      SOURCE_EXTENSIONS.some((ext) => entry.name.endsWith(ext))
    ) {
      out.push({ path: toPosix(path.relative(root, entryPath)), source: readFileSync(entryPath, "utf8") });
    }
  }
};

export const readRepository = (root) => {
  const packagesDir = path.join(root, "packages");
  if (!existsSync(packagesDir)) {
    return { packages: [], files: [] };
  }
  const packages = [];
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) {
      continue;
    }
    const manifestPath = path.join(packagesDir, entry.name, "package.json");
    const manifestStat = statSync(manifestPath, { throwIfNoEntry: false });
    if (manifestStat === undefined || !manifestStat.isFile()) {
      continue;
    }
    packages.push({
      id: entry.name,
      dir: "packages/" + entry.name,
      manifest: JSON.parse(readFileSync(manifestPath, "utf8")),
    });
  }
  packages.sort((a, b) => compareStrings(a.id, b.id));
  const files = [];
  for (const pkg of packages) {
    collectSourceFiles(root, path.join(root, pkg.dir), files);
  }
  files.sort((a, b) => compareStrings(a.path, b.path));
  return { packages, files };
};
