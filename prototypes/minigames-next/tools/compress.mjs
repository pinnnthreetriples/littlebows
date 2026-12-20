// node tools/compress.mjs <dir>          : a .br and a .gz copy next to every page, script, style and JSON file of the build
// node tools/compress.mjs --check <dir>  : every such file has both copies and they unpack to it (CI)
// The bot's aiohttp sends the copy the phone accepts (Accept-Encoding); the files stay the same, only smaller on the
// wire. The copies are not compared byte for byte in CI (zlib's output may differ between machines), they are unpacked.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const check = process.argv[2] === "--check";
const dir = path.resolve(process.argv[check ? 3 : 2]);
const PACKED = /\.(js|css|json|html)$/;
const MIN = 1024;

const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => {
  const p = path.join(d, f.name);
  return f.isDirectory() ? files(p) : [p];
});

const all = files(dir);
const wanted = all.filter((f) => PACKED.test(f) && fs.statSync(f).size >= MIN);
const copies = { ".br": zlib.brotliDecompressSync, ".gz": zlib.gunzipSync };
const bad = [];
if (check) {
  const expected = new Set(wanted.flatMap((f) => Object.keys(copies).map((e) => f + e)));
  for (const f of all.filter((f) => /\.(br|gz)$/.test(f))) if (!expected.has(f)) bad.push(`extra ${f}`);
  for (const f of wanted) {
    const body = fs.readFileSync(f);
    for (const [ext, unpack] of Object.entries(copies)) {
      const c = f + ext;
      if (!fs.existsSync(c)) bad.push(`missing ${c}`);
      else if (!unpack(fs.readFileSync(c)).equals(body)) bad.push(`stale ${c}`);
    }
  }
  if (bad.length) {
    console.error(bad.join("\n") + "\nrun: node tools/compress.mjs dist-bot (npm run build:bot does) and copy dist-bot/");
    process.exit(1);
  }
  console.log(`compressed copies OK: ${wanted.length} files`);
} else {
  let before = 0, after = 0;
  for (const f of wanted) {
    const body = fs.readFileSync(f);
    const br = zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length } });
    fs.writeFileSync(f + ".br", br);
    fs.writeFileSync(f + ".gz", zlib.gzipSync(body, { level: 9 }));
    before += body.length;
    after += br.length;
  }
  console.log(`compressed ${wanted.length} files: ${(before / 1024).toFixed(0)} KiB → ${(after / 1024).toFixed(0)} KiB (br)`);
}
