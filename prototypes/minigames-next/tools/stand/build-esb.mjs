// node build-esb.mjs <src> <out> [--nosplit] : a copy of the game where every page's own scripts and style sheets are glued by esbuild.
// Pages, pictures, sounds and gsap are not touched; every glued file keeps its address, so the pages need no edit.
import { build } from "esbuild"; import fs from "node:fs"; import path from "node:path";
const [src, out] = process.argv.slice(2).map((p) => path.resolve(p)), nosplit = process.argv.includes("--nosplit");
fs.cpSync(src, out, { recursive: true });
const SKIP = /^(report|redesign|plan|snd-demo[\\/](?!premium\.js))|styleguide|free\.html|_frame/;
const pages = []; (function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name), rel = path.relative(src, p); if (SKIP.test(rel)) continue; if (f.isDirectory()) walk(p); else if (f.name.endsWith(".html")) pages.push(p); } })(src);
const js = new Set(), css = new Set();
for (const p of pages) { const h = fs.readFileSync(p, "utf8");
  for (const m of h.matchAll(/<script type="module" src="([^"]+)"/g)) js.add(path.resolve(path.dirname(p), m[1]));
  for (const m of h.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)) css.add(path.resolve(path.dirname(p), m[1])); }
const t0 = Date.now();
const common = { bundle: true, minify: true, outdir: out, outbase: src, allowOverwrite: true, logLevel: "warning", metafile: true, target: ["chrome90", "safari15"], legalComments: "none" };
let jsEntries = [...js];
if (nosplit) { // one script per page: a page with two module scripts gets one entry that imports both in their order
  jsEntries = [];
  for (const p of pages) { let h = fs.readFileSync(p, "utf8"); const tags = [...h.matchAll(/<script type="module" src="([^"]+)"><\/script>/g)];
    if (tags.length < 2) { tags.forEach((m) => jsEntries.push(path.resolve(path.dirname(p), m[1]))); continue; }
    const e = p.replace(/\.html$/, ".entry.js"); fs.writeFileSync(e, tags.map((m) => `import "./${m[1]}";`).join("\n"));
    const o = path.join(out, path.relative(src, p)); tags.slice(1).forEach((m) => (h = h.replace(m[0], ""))); h = h.replace(tags[0][0], `<script type="module" src="${path.basename(e)}"></script>`); fs.writeFileSync(o, h); jsEntries.push(e); }
}
const rj = await build({ ...common, entryPoints: jsEntries, format: "esm", splitting: !nosplit, chunkNames: "_c/[name]-[hash]" });
for (const e of jsEntries) if (e.endsWith(".entry.js")) fs.unlinkSync(e);
// a picture named in a style sheet of another folder: its address is rewritten from the glued file's own folder (esbuild leaves it as written)
const rebase = (entry) => ({ name: "rebase", setup(b) { b.onResolve({ filter: /\.(png|webp|jpe?g|svg|woff2?|avif)([?#].*)?$/ }, (a) => a.kind !== "url-token" ? null : ({ external: true, path: path.relative(path.dirname(entry), path.resolve(a.resolveDir, a.path)).replace(/\\/g, "/") })); } });
const rcs = []; for (const e of css) rcs.push(await build({ ...common, entryPoints: [e], plugins: [rebase(e)] }));
const rc = { metafile: { outputs: Object.assign({}, ...rcs.map((r) => r.metafile.outputs)) } };
const outs = (r) => Object.entries(r.metafile.outputs).map(([k, v]) => [path.relative(out, path.resolve(k)), v.bytes]);
console.log("pages", pages.length, "js entries", js.size, "css entries", css.size, "ms", Date.now() - t0);
console.log("js out files", outs(rj).length, "bytes", outs(rj).reduce((s, x) => s + x[1], 0)); console.log(outs(rj).map((x) => x.join(" ")).join("\n"));
console.log("css out files", outs(rc).length, "bytes", outs(rc).reduce((s, x) => s + x[1], 0));
fs.writeFileSync(path.join(out, "_meta.json"), JSON.stringify({ js: outs(rj), css: outs(rc) }));
