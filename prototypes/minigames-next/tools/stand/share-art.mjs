// node share-art.mjs <built game> : moves art/ to shared/<hash of its content>/art/ and points every page, style sheet and script at
// /shared/<hash>/art/ (an address from the site's root). The address changes only when a picture changes, so a phone that has the
// pictures keeps them across releases; the code lives in the release's own folder as before. The stand's deploy script lifts shared/
// to the site's root. Locally the built folder IS the root, so the same build can be opened and compared as it is.
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
const root = path.resolve(process.argv[2]), art = path.join(root, "art"), h = crypto.createHash("sha1");
for (const f of fs.readdirSync(art).sort()) { h.update(f); h.update(fs.readFileSync(path.join(art, f))); }
const id = h.digest("hex").slice(0, 12), to = path.join(root, "shared", id);
fs.mkdirSync(to, { recursive: true }); fs.renameSync(art, path.join(to, "art"));
let n = 0, files = 0; const SKIP = /^(_tools|shared|report|redesign|plan)[\\/]|styleguide|gsap\.min/;
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name), rel = path.relative(root, p) + (f.isDirectory() ? path.sep : ""); if (SKIP.test(rel)) continue; if (f.isDirectory()) { walk(p); continue; } if (!/\.(html|css|js)$/.test(f.name)) continue;
  const t = fs.readFileSync(p, "utf8"); let k = 0; const u = t.replace(/(["'`(=])(?:\.\.\/)*art\//g, (m, q) => (k++, `${q}/shared/${id}/art/`)); if (k) { fs.writeFileSync(p, u); n += k; files++; } } })(root);
console.log(`art -> /shared/${id}/art/ : ${n} addresses in ${files} files`);
