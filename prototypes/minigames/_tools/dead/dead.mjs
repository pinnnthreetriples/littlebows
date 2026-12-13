// node dead.mjs <gameRoot> [--allow file] [--entries a.html,b.html] [--list]
// Unreferenced FILES of the game: scripts, styles, pages, pictures, sounds, fonts, data. Unused exports and unused CSS rules are
// aislop's job (knip rules), this only finds files nobody reaches. It starts from the pages a player opens and follows
//   <script src> <link href> <img src> <iframe src>, CSS url() and @import, JS import / import() / "path/to/file.ext" strings,
//   location changes ("../index.html?x=1"), and names built in code: `${A}rb_star.png`, pic("../art/", "ic_video") (the bare name is
//   enough), `rb_band_${rar}` (the part before ${ } is a prefix that claims every file starting with it).
// Exit 1 when anything is left that is not in the allowlist (dead-allow.txt: one pattern per line, * allowed, # comments).
import path from "node:path";
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const root = path.resolve(args[0] || ".");
const here = path.dirname(fileURLToPath(import.meta.url));
const allowFile = val("--allow", path.join(here, "..", "dead-allow.txt"));
const ENTRIES = (val("--entries", "") || "index.html,shell/v3.html,shell/profile.html,funnel/chest.html,funnel/almost.html,funnel/nokeys.html").split(",");
const KEEP = /\.(js|mjs|css|html|png|jpe?g|webp|gif|svg|woff2?|ttf|m4a|webm|mp3|wav|ogg|json|ico)$/i;
const TEXT = /\.(js|mjs|css|html|json|svg)$/i;

// ---- all files -------------------------------------------------------------------------------------------------------------
const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    if (n === "node_modules" || n === ".git") continue;
    const p = path.join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(path.relative(root, p).replaceAll("\\", "/"));
  }
})(root);
const fset = new Set(files);
const stems = new Map(); // "art/rb_star" -> [files with that stem]
for (const f of files) {
  const s = f.replace(/\.[^./]+$/, "");
  (stems.get(s) ?? stems.set(s, []).get(s)).push(f);
}

// ---- what a text mentions -------------------------------------------------------------------------------------------------
const pageDirs = [...new Set(ENTRIES.map((e) => path.posix.dirname(e)))];
const resolve = (from, ref) => {
  ref = ref.replace(/[?#].*$/, "");
  if (!ref || /^(https?:|data:|mailto:|blob:|\/\/)/.test(ref)) return null;
  const bases = [path.posix.dirname(from), "", ...pageDirs];
  for (const b of bases) {
    const p = path.posix.normalize(ref.startsWith("/") ? ref.slice(1) : path.posix.join(b, ref));
    if (fset.has(p)) return p;
  }
  return null;
};
function mentions(from, text) {
  const hit = new Set(),
    prefixes = new Set(),
    tokens = new Set();
  // path-like strings with a known extension
  for (const m of text.matchAll(/[\w@./~\-${}]*[\w\-}]\.(?:js|mjs|css|html|png|jpe?g|webp|gif|svg|woff2?|ttf|m4a|webm|mp3|wav|ogg|json)(?![\w])/gi)) {
    const ref = m[0];
    if (ref.includes("${")) {
      // `${A}rb_star.png`: drop the unknown head, keep the file part
      const tail = ref.replace(/^.*\}/, "");
      if (tail && !tail.includes("${")) {
        const r = resolve(from, tail);
        if (r) hit.add(r);
        else tokens.add(tail.replace(/\.[^.]+$/, "").split("/").pop());
      }
      continue;
    }
    const r = resolve(from, ref);
    if (r) hit.add(r);
    else if (/^[\w\-]+\.\w+$/.test(ref) === false) tokens.add(path.posix.basename(ref).replace(/\.[^.]+$/, ""));
    else tokens.add(ref.replace(/\.[^.]+$/, ""));
  }
  // bare names: any word that is the stem of a file (pic("../art/", "ic_video"))
  for (const m of text.matchAll(/[A-Za-z][\w\-]*/g)) tokens.add(m[0]);
  // built names: name_${x} -> prefix name_ ; ${x}_name -> suffix
  for (const m of text.matchAll(/([A-Za-z][\w\-]*)\$\{/g)) prefixes.add(m[1]);
  for (const m of text.matchAll(/"([A-Za-z][\w\-]*)"\s*\+/g)) prefixes.add(m[1]);
  for (const m of text.matchAll(/\+\s*"([A-Za-z][\w\-]*)"/g)) prefixes.add(m[1]);
  return { hit, tokens, prefixes };
}
const cache = new Map();
const read = (f) => {
  if (!cache.has(f)) cache.set(f, TEXT.test(f) ? readFileSync(path.join(root, f), "utf8") : "");
  return cache.get(f);
};

// ---- reachability ----------------------------------------------------------------------------------------------------------
const ASSET = /\.(png|jpe?g|webp|gif|svg|woff2?|ttf|m4a|webm|mp3|wav|ogg|ico)$/i;
const CODE = /\.(js|mjs|css|html|json)$/i;
function walkFrom(starts, onlyCode = false) {
  const seen = new Set(),
    queue = [...starts],
    toks = new Set(),
    pre = new Set();
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f) || !fset.has(f)) continue;
    seen.add(f);
    if (!TEXT.test(f)) continue;
    const m = mentions(f, read(f));
    for (const h of m.hit) queue.push(h);
    m.tokens.forEach((t) => toks.add(t));
    m.prefixes.forEach((t) => pre.add(t));
    // a name token may also be a script/style/page stem written without the extension: left to explicit references only
  }
  // assets claimed by a bare name or a built prefix
  for (const [stem, fs] of stems) {
    const base = stem.split("/").pop();
    const claimed = toks.has(base) || [...pre].some((p) => p.length >= 2 && base.startsWith(p));
    if (claimed) for (const f of fs) if (ASSET.test(f)) seen.add(f);
  }
  return seen;
}
const entries = ENTRIES.filter((e) => fset.has(e));
const missing = ENTRIES.filter((e) => !fset.has(e));
const reached = walkFrom(entries);

// HTML pages that nothing links to (to check the entry list against the code)
const inbound = new Set();
for (const f of files.filter((x) => CODE.test(x))) for (const h of mentions(f, read(f)).hit) if (h !== f) inbound.add(h);
const orphanPages = files.filter((f) => /\.html$/.test(f) && !inbound.has(f));

// ---- the allowlist ---------------------------------------------------------------------------------------------------------
const allow = existsSync(allowFile)
  ? readFileSync(allowFile, "utf8")
      .split("\n")
      .map((l) => l.replace(/#.*/, "").trim())
      .filter(Boolean)
      .map((p) => new RegExp("^" + p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + (p.endsWith("/") ? "" : "$")))
  : [];
const allowed = (f) => allow.some((r) => r.test(f));

const dead = files.filter((f) => KEEP.test(f) && !reached.has(f) && !allowed(f)).sort();
const kind = (f) => (/\.(js|mjs)$/i.test(f) ? "scripts" : /\.css$/i.test(f) ? "styles" : /\.html$/i.test(f) ? "pages" : /\.json$/i.test(f) ? "data" : /\.(m4a|webm|mp3|wav|ogg)$/i.test(f) ? "sounds" : /\.(woff2?|ttf)$/i.test(f) ? "fonts" : "images");
const groups = {};
for (const f of dead) (groups[kind(f)] ??= []).push(f);
const bytes = dead.reduce((a, f) => a + statSync(path.join(root, f)).size, 0);

console.log(`entries (${entries.length}): ${entries.join(", ")}${missing.length ? `   NOT FOUND: ${missing.join(", ")}` : ""}`);
console.log(`html pages nothing links to: ${orphanPages.join(", ") || "-"}`);
console.log(`files: ${files.length}, reached: ${[...reached].length}, allowlisted: ${files.filter((f) => KEEP.test(f) && !reached.has(f) && allowed(f)).length}`);
for (const [k, list] of Object.entries(groups)) {
  console.log(`\n${k} (${list.length}):`);
  if (args.includes("--list") || list.length <= 60) for (const f of list) console.log("  " + f);
  else {
    const byDir = {};
    for (const f of list) byDir[path.posix.dirname(f)] = (byDir[path.posix.dirname(f)] || 0) + 1;
    for (const [d, n] of Object.entries(byDir)) console.log(`  ${d}/  ${n} files   (--list for every file)`);
  }
}
console.log(`\nDEAD FILES: ${dead.length} (${(bytes / 1024 / 1024).toFixed(2)} MB)`);
process.exit(dead.length ? 1 : 0);
