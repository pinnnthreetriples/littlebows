// `node tools/only.mjs <package>…`, before `pnpm install --frozen-lockfile`: leaves in package.json and in
// pnpm-lock.yaml only the packages named and what they need, with the lock's own versions and checksums.
// The page tests on CI need two of the game's packages; `--without <package>…` leaves all the others.
// For a machine that is thrown away: it rewrites both files.
import { readFileSync, writeFileSync } from "node:fs";

const unquote = (s) => (s.startsWith("'") && s.endsWith("'") ? s.slice(1, -1).replace(/''/g, "'") : s);
const basePkg = (snapKey) => {
  const idx = snapKey.indexOf("(");
  return idx === -1 ? snapKey : snapKey.slice(0, idx);
};

const own = JSON.parse(readFileSync("package.json", "utf8"));
const without = process.argv[2] === "--without";
const named = process.argv.slice(without ? 3 : 2);
const allDirect = { ...own.dependencies, ...own.devDependencies };
for (const name of named) {
  if (!(name in allDirect)) throw new Error(`${name} is not in package.json`);
}
const names = new Set(
  without ? Object.keys(allDirect).filter((name) => !named.includes(name)) : named,
);

const lines = readFileSync("pnpm-lock.yaml", "utf8").split(/\r?\n/);

// Split pnpm-lock.yaml into top-level sections (header before `importers:`, then `importers:`, `packages:`, `snapshots:`).
const sectionStart = (name) => lines.findIndex((line) => line === `${name}:`);
const impStart = sectionStart("importers");
const pkgStart = sectionStart("packages");
const snapStart = sectionStart("snapshots");
if (impStart === -1 || pkgStart === -1 || snapStart === -1) {
  throw new Error("unexpected pnpm-lock.yaml structure");
}

/** Parse a 2-space-indented YAML mapping section into ordered `{ key, raw }` entries. */
function parseEntries(sectionLines) {
  const entries = [];
  let cur = null;
  for (const line of sectionLines) {
    const m = /^  ([^ ].*?):(.*)$/.exec(line);
    if (m) {
      if (cur) entries.push(cur);
      cur = { key: unquote(m[1]), lines: [line] };
    } else if (cur) {
      cur.lines.push(line);
    }
  }
  if (cur) entries.push(cur);
  // Trim trailing blank lines from each entry so rejoining is deterministic.
  for (const entry of entries) {
    while (entry.lines.length > 1 && entry.lines[entry.lines.length - 1] === "") entry.lines.pop();
  }
  return entries;
}

// Parse root importer (`.`) dependencies & devDependencies -> snapshot keys.
const importerLines = lines.slice(impStart + 1, pkgStart);
const keptImporterLines = [];
const roots = [];
let curGroup = null;
let curGroupEntries = [];
const flushGroup = () => {
  if (curGroup && curGroupEntries.length > 0) {
    keptImporterLines.push(`    ${curGroup}:`);
    for (const entry of curGroupEntries) keptImporterLines.push(...entry);
  }
  curGroup = null;
  curGroupEntries = [];
};

let i = 0;
while (i < importerLines.length) {
  const line = importerLines[i];
  const groupMatch = /^    (dependencies|devDependencies|optionalDependencies):$/.exec(line);
  if (groupMatch) {
    flushGroup();
    curGroup = groupMatch[1];
    i++;
    while (i < importerLines.length && /^      /.test(importerLines[i])) {
      const depMatch = /^      ([^ ].*?):$/.exec(importerLines[i]);
      if (!depMatch) break;
      const depName = unquote(depMatch[1]);
      const block = [importerLines[i]];
      i++;
      let version = null;
      while (i < importerLines.length && /^        /.test(importerLines[i])) {
        const verMatch = /^        version:\s*(.+)$/.exec(importerLines[i]);
        if (verMatch) version = unquote(verMatch[1].trim());
        block.push(importerLines[i]);
        i++;
      }
      if (names.has(depName)) {
        curGroupEntries.push(block);
        if (!version) throw new Error(`missing version for ${depName} in pnpm-lock.yaml`);
        roots.push(`${depName}@${version}`);
      }
    }
    continue;
  }
  if (curGroup && line === "") {
    flushGroup();
  }
  if (!curGroup) keptImporterLines.push(line);
  i++;
}
flushGroup();
while (keptImporterLines.length > 0 && keptImporterLines[keptImporterLines.length - 1] === "") {
  keptImporterLines.pop();
}

const pkgEntries = parseEntries(lines.slice(pkgStart + 1, snapStart));
const snapEntries = parseEntries(lines.slice(snapStart + 1));
const snapByKey = new Map(snapEntries.map((e) => [e.key, e]));

const keptSnaps = new Set();
const keptPkgs = new Set();
function keep(snapKey) {
  if (keptSnaps.has(snapKey)) return;
  const entry = snapByKey.get(snapKey);
  if (!entry) return;
  keptSnaps.add(snapKey);
  keptPkgs.add(basePkg(snapKey));
  let inDeps = false;
  for (let j = 1; j < entry.lines.length; j++) {
    const line = entry.lines[j];
    if (/^    (dependencies|optionalDependencies):$/.test(line)) {
      inDeps = true;
      continue;
    }
    if (/^    \S/.test(line)) {
      inDeps = false;
      continue;
    }
    if (inDeps) {
      const m = /^      ([^ ].*?):\s*(.+)$/.exec(line);
      if (m) keep(`${unquote(m[1])}@${unquote(m[2].trim())}`);
    }
  }
}

for (const r of roots) keep(r);

for (const list of ["dependencies", "devDependencies"]) {
  if (!own[list]) continue;
  const filtered = Object.fromEntries(Object.entries(own[list]).filter(([name]) => names.has(name)));
  if (Object.keys(filtered).length > 0) own[list] = filtered;
  else delete own[list];
}

const outLock = [
  ...lines.slice(0, impStart + 1),
  ...keptImporterLines,
  "",
  "packages:",
  "",
  ...pkgEntries.filter((e) => keptPkgs.has(e.key)).flatMap((e) => [...e.lines, ""]),
  "snapshots:",
  "",
  ...snapEntries.filter((e) => keptSnaps.has(e.key)).flatMap((e) => [...e.lines, ""]),
].join("\n");

writeFileSync("package.json", JSON.stringify(own, null, 2) + "\n");
writeFileSync("pnpm-lock.yaml", outLock);
console.log(`${keptPkgs.size} packages of ${pkgEntries.length} are left`);
