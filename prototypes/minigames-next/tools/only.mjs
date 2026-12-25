// `node tools/only.mjs <package>…`, before `npm ci`: leaves in package.json and in the lock the packages named and what they need,
// with the lock's own versions and checksums. The page tests on CI need two of the game's packages (66 MB); all of them are 544 MB,
// and six machines waited for them. `--without <package>…` leaves all the others. For a machine that is thrown away: it rewrites both files.
import { readFileSync, writeFileSync } from "node:fs";

const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const own = read("package.json");
const without = process.argv[2] === "--without", named = process.argv.slice(without ? 3 : 2);
const names = without ? Object.keys({ ...own.dependencies, ...own.devDependencies }).filter((name) => !named.includes(name)) : named;
const lock = read("package-lock.json");
const all = lock.packages;

/** Where the package at `from` finds `name`: its own node_modules, then the ones above, as Node looks for it. */
function found(from, name) {
  for (let at = from; ; at = at.slice(0, Math.max(0, at.lastIndexOf("/node_modules/")))) {
    const path = `${at && `${at}/`}node_modules/${name}`;
    if (all[path]) return path;
    if (!at) return null;
  }
}

const kept = new Set();
function keep(path) {
  if (kept.has(path)) return;
  kept.add(path);
  const { dependencies, optionalDependencies, peerDependencies } = all[path];
  for (const name of Object.keys({ ...dependencies, ...optionalDependencies, ...peerDependencies })) {
    const next = found(path, name);
    if (next) keep(next);
  }
}

for (const name of named) if (!all[`node_modules/${name}`]) throw new Error(`${name} is not in package-lock.json`);
for (const name of names) keep(`node_modules/${name}`);
for (const root of [own, all[""]]) {
  for (const list of ["dependencies", "devDependencies"]) {
    root[list] = Object.fromEntries(Object.entries(root[list]).filter(([name]) => names.includes(name)));
  }
}
lock.packages = Object.fromEntries(Object.entries(all).filter(([path]) => !path || kept.has(path)));
writeFileSync("package.json", JSON.stringify(own, null, 2));
writeFileSync("package-lock.json", JSON.stringify(lock, null, 2));
console.log(`${kept.size} packages of ${Object.keys(all).length - 1} are left`);
