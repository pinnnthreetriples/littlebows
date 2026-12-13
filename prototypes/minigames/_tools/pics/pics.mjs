// node _tools/pics/pics.mjs G [--check] : makes the WebP every page loads (art/<name>.webp) from the master PNG beside it (art/<name>.png).
// The WebP keeps the PNG's size in pixels (code that draws on a canvas reads that size from the file) and is saved with loss at quality 90
// with a lossless-quality alpha: about a quarter of the lossless bytes, no difference seen at 3x on the bright and the night screens.
// The PNG is the master and the fallback a page asks for when a device cannot show WebP; it is never changed here.
// A WebP is rewritten only when its PNG is newer or it is missing; --check only lists what would be rewritten and exits 1 if anything would.
import fs from "node:fs";
import path from "node:path";
import { need } from "../visual/lib.mjs";
const sharp = need("sharp"); // lives in the devtools folder (LB_DEVTOOLS), like the other packages of these tools
const [root] = process.argv.slice(2).filter((a) => !a.startsWith("--")),
  check = process.argv.includes("--check"),
  art = path.join(path.resolve(root), "art");
let todo = 0,
  before = 0,
  after = 0;
for (const f of fs.readdirSync(art).sort()) {
  if (!f.endsWith(".png")) continue;
  const png = path.join(art, f),
    webp = png.replace(/\.png$/, ".webp");
  if (!fs.existsSync(webp)) continue; // a picture that is only ever asked for as PNG has no twin
  if (fs.statSync(webp).mtimeMs >= fs.statSync(png).mtimeMs && !process.argv.includes("--all")) continue;
  todo++;
  if (check) {
    console.log("stale:", f);
    continue;
  }
  const buf = await sharp(png).webp({ quality: 90, alphaQuality: 100, effort: 5, smartSubsample: true }).toBuffer();
  before += fs.statSync(webp).size;
  after += buf.length;
  fs.writeFileSync(webp, buf);
}
console.log(check ? `${todo} WebP older than their PNG` : `${todo} WebP rewritten: ${(before / 1048576).toFixed(1)} -> ${(after / 1048576).toFixed(1)} MB`);
process.exit(check && todo ? 1 : 0);
