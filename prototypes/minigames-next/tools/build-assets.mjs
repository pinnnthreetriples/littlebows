// node tools/build-assets.mjs : pictures of src/design/art.ts → public/assets (atlases) and asset-list.json (their list,
// which the build puts into the script: tools/asset-list.ts) with AssetPack.
// 1. each source picture (art/: the PNG master where one exists, else the WebP/JPG) is scaled to 2× its `max` CSS size
//    (never up) into raw-assets/<bundle>{m}/… (atlas parts under <bundle>{tps}/);
// 2. AssetPack packs atlases (2048 max), makes the @2x and @1x resolutions, WebP and the manifest;
// 3. every file a phone loads gets its content's hash in its name (the server keeps /next/assets/ for a year: a picture
//    that changes changes its name, one that stays keeps it across deploys, so a new script never fetches it again).
// The source pictures are only read. The result is the same file for file on Windows and Linux (CI compares the bot's
// copy byte for byte): AssetPack's file lists are sorted (tools/glob-hook.mjs).
import crypto from "node:crypto";
import fs from "node:fs";
import { register } from "node:module";
import path from "node:path";
import sharp from "sharp";
import { art, LATER_SHEETS, reelsArt, starArt, SOURCE_DIR } from "../src/design/art.ts";
import { brandPixel } from "../src/design/brand.ts";
import { demoSilverPixel } from "../src/design/demoSilver.ts";
import { reelsSkin } from "../src/design/reelsSkin.ts";
import { packTight } from "./pack-tight.mjs";

register("./glob-hook.mjs", import.meta.url);
const { AssetPack } = await import("@assetpack/core");
const { pixiPipes } = await import("@assetpack/core/pixi");

const root = path.resolve(import.meta.dirname, "..");
const raw = path.join(root, "raw-assets");
const out = path.join(root, "public", "assets");
const src = path.resolve(root, SOURCE_DIR);
const trash = path.join(root, "trash", "assets-" + Date.now());

// a fresh raw folder each time (old ones go to trash/, nothing is deleted)
// (the folder itself stays and its contents move: Windows refuses to rename a folder a dev server is watching)
for (const d of [raw, out, path.join(root, ".assetpack")]) if (fs.existsSync(d)) {
  fs.mkdirSync(path.join(trash, path.basename(d)), { recursive: true });
  for (const f of fs.readdirSync(d)) fs.renameSync(path.join(d, f), path.join(trash, path.basename(d), f));
}

const FRAMES = new Set(["bt_frame", "bt_rim", "button2", "bt_glass", "gl_pink", "gl_gold", "panel", "rb_band"]);
let n = 0;
for (const [name, def] of Object.entries({ ...art, ...reelsArt, ...starArt })) {
  const base = def.src.replace(/\.(webp|jpg|png)$/, "");
  // «Барабаны» in the look that is on: its own pictures where it has them (design/reelsSkin.ts)
  const own = path.join(src, reelsSkin, base + ".png"), every = path.join(src, base + ".png"), home = path.join(src, "home", base + ".png");
  // (the symbols are the same in both looks: they lie with the home's alone)
  const png = name in reelsArt && fs.existsSync(own) ? own : name in reelsArt && !fs.existsSync(every) && fs.existsSync(home) ? home : every;
  const ownJpg = path.join(src, reelsSkin, def.src);
  const file = fs.existsSync(png) ? png : name in reelsArt && fs.existsSync(ownJpg) ? ownJpg : path.join(src, def.src);
  const img = sharp(file);
  const m = await img.metadata();
  const want = Math.round(def.max * 2);
  const long = Math.max(m.width, m.height);
  const k = Math.min(1, want / long);
  const w = Math.round(m.width * k), h = Math.round(m.height * k);
  const isJpg = !def.atlas && /\.jpg$/.test(def.src);
  // the big 9-slice frames get their own small atlas: the packer gives every page of an atlas the size of the first
  // one, so three frames spilling onto a second page used to cost a whole 2048 page (15 MiB on the GPU)
  // a picture with its own `sheet` (art.ts) packs apart too: the turbo's pictures, so the home's wheel pages stay as they were
  const sheet = def.sheet ?? (def.bundle === "core" && FRAMES.has(name) ? "frames" : def.bundle);
  const dir = def.atlas ? path.join(raw, `${def.bundle}{m}`, `${sheet}{tps}`) : path.join(raw, `${def.bundle}{m}`);
  fs.mkdirSync(dir, { recursive: true });
  const outFile = path.join(dir, `${name}.${isJpg ? "jpg" : "png"}`);
  let p = img.resize(w, h, { kernel: "lanczos3" });
  if (def.brand) {
    // a UI picture drawn in the old violet: every pixel moved to the brand (design/brand.ts), alpha kept
    const { data, info } = await p.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += 4) [data[i], data[i + 1], data[i + 2]] = brandPixel(data[i], data[i + 1], data[i + 2]);
    p = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
  }
  if (def.silver) {
    // 0-attempts demo copy: cold brushed silver / muted slate (design/demoSilver.ts), alpha kept
    const { data, info } = await p.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += 4) [data[i], data[i + 1], data[i + 2]] = demoSilverPixel(data[i], data[i + 1], data[i + 2]);
    p = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
  }
  p = isJpg ? p.jpeg({ quality: 92 }) : p.png();
  await p.toFile(outFile);
  // the 9-slice insets, scaled the same way, are read by design/catalog.ts from art.ts + this ratio
  n++;
}
console.log(`prepared ${n} pictures`);

// effort 6: the encoder tries harder (slower build), the same quality in fewer bytes
const WEBP = { quality: 90, alphaQuality: 95, effort: 6 };
const ap = new AssetPack({
  entry: raw,
  output: out,
  cache: false,
  logLevel: "warn",
  pipes: pixiPipes({
    resolutions: { high: 2, default: 1 },
    compression: { webp: WEBP, png: false, jpg: false, avif: false },
    texturePacker: {
      texturePacker: { nameStyle: "short", removeFileExtension: true, padding: 2, allowRotation: false, allowTrim: false },
      resolutionOptions: { maximumTextureSize: 2048 },
    },
    manifest: { createShortcuts: true, trimExtensions: true },
    cacheBust: false,
  }),
});
await ap.run();

// the sheets that stood loosest, packed closer: 78 MiB of decoded pixels became 55 (tools/pack-tight.mjs). The night wheel's glass has a page
// of its own: only the wheel's painting needs it
const TIGHT = [["core", "core"], ["wheel", "wheel"], ["night", "night", /^nw_sector_/], ["night", "stars8"], ["room", "room"], ["portal", "portal"]];
await Promise.all(TIGHT.map(([bundle, sheet, apart]) => packTight(path.join(out, bundle), sheet, apart, WEBP)));

// keep only what a phone loads: the manifest's files, the atlas pages they name (and their multi-packs);
// the PNG/JPG twins that AssetPack leaves beside the WebP go to trash/
const manifest = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8"));
const keep = new Set(["manifest.json"]);
// big pictures: the manifest lists the JPG; point it at the WebP twin (smaller, same pixels)
for (const b of manifest.bundles) for (const asset of b.assets) {
  asset.src = asset.src.map((s) => {
    const webp = s.replace(/\.(jpg|png)$/, ".webp");
    return fs.existsSync(path.join(out, webp)) ? webp : s;
  });
}
fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest));
const queue = manifest.bundles.flatMap((b) => b.assets.flatMap((x) => x.src));
while (queue.length) {
  const s = queue.pop();
  if (keep.has(s)) continue;
  keep.add(s);
  if (s.endsWith(".json")) {
    const j = JSON.parse(fs.readFileSync(path.join(out, s), "utf8"));
    const dir = path.posix.dirname(s);
    // a sheet that comes after the scene (core/later.ts) has one picture; a second page would be waited for at the way in
    if (j.meta?.related_multi_packs?.length && LATER_SHEETS.some((n) => path.posix.basename(s).startsWith(`${n}-`))) throw new Error(`${s} does not fit one page: give some of its pictures another sheet (src/design/art.ts)`);
    if (j.meta?.image) queue.push(path.posix.join(dir, j.meta.image));
    for (const r of j.meta?.related_multi_packs ?? []) queue.push(path.posix.join(dir, r));
  }
}
// the hashes: pictures by their bytes; a sheet by its text once its picture's name is in it (its sister sheets' names are
// left out of that: they name each other, so their hashes could never be settled)
const hashOf = (text) => crypto.createHash("sha256").update(text).digest("base64url").replace(/[-_]/g, "x").slice(0, 10);
const hashed = (rel, h) => {
  const dir = path.posix.dirname(rel), m = /^([^@.]+)(.*)$/.exec(path.posix.basename(rel));
  return path.posix.join(dir, `${m[1]}-${h}${m[2]}`);
};
const renames = new Map();
for (const rel of [...keep].filter((r) => r !== "manifest.json" && !r.endsWith(".json")).sort())
  renames.set(rel, hashed(rel, hashOf(fs.readFileSync(path.join(out, rel)))));
const sheets = [...keep].filter((r) => r !== "manifest.json" && r.endsWith(".json")).sort();
const texts = new Map();
for (const rel of sheets) {
  const j = JSON.parse(fs.readFileSync(path.join(out, rel), "utf8")), dir = path.posix.dirname(rel);
  if (j.meta?.image) j.meta.image = path.posix.basename(renames.get(path.posix.join(dir, j.meta.image)));
  const sisters = j.meta?.related_multi_packs;
  if (j.meta && sisters) j.meta.related_multi_packs = [];
  renames.set(rel, hashed(rel, hashOf(JSON.stringify(j))));
  texts.set(rel, { j, sisters, dir });
}
for (const [rel, { j, sisters, dir }] of texts) {
  if (sisters) j.meta.related_multi_packs = sisters.map((r) => path.posix.basename(renames.get(path.posix.join(dir, r))));
  fs.writeFileSync(path.join(out, rel), JSON.stringify(j));
}
for (const b of manifest.bundles) for (const asset of b.assets) asset.src = asset.src.map((s) => renames.get(s) ?? s);
// the list leaves the served folder: nothing asks for it, the script carries it
fs.writeFileSync(path.join(root, "asset-list.json"), JSON.stringify(manifest));
keep.delete("manifest.json");
for (const [from, to] of renames) fs.renameSync(path.join(out, from), path.join(out, to));
for (const [from, to] of renames) {
  keep.delete(from);
  keep.add(to);
}

let kept = 0, bytes = 0, moved = 0;
const walk = (d, rel) => {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name), r = rel ? `${rel}/${f.name}` : f.name;
    if (f.isDirectory()) { walk(p, r); continue; }
    if (keep.has(r)) { kept++; bytes += fs.statSync(p).size; continue; }
    const t = path.join(trash, "unused", r);
    fs.mkdirSync(path.dirname(t), { recursive: true });
    fs.renameSync(p, t);
    moved++;
  }
};
walk(out, "");
console.log(`assets: ${kept} files, ${(bytes / 1048576).toFixed(2)} MiB (unused ${moved} moved to trash)`);
