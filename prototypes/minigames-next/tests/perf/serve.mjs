// The load measurement's server (tests/perf/load.spec.ts): dist-bot/ behind the bot's routes as webapp/next_game.py serves
// them — the page at /next/ with an ETag (304 when unchanged), the files at /next/assets/ for a year, .br copies when the
// browser takes them — and the game's API answered from what the test puts in (PUT /__mock). It counts what it sends
// (GET /__stats, GET /__reset): page.route would turn the browser's cache off, and the cache is what is measured.
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";

const ROOT = resolve(process.env.PERF_ROOT || "dist-bot");
const PORT = Number(process.env.PERF_PORT) || 5186;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".webp": "image/webp", ".woff2": "font/woff2" };
const YEAR = "public, max-age=31536000, immutable";

let sent = 0, reqs = 0;
const per = {}, mocks = {};
function send(res, status, type, body, headers = {}, counted = true) {
  res.writeHead(status, { "Content-Type": type, ...headers });
  res.end(body);
  if (!counted) return;
  const n = Buffer.byteLength(body ?? "");
  sent += n;
  reqs++;
  const k = type.split(";")[0].split("/")[1] || "?";
  per[k] = (per[k] ?? 0) + n;
}

async function file(req, res, rel, cache) {
  const path = resolve(ROOT, rel);
  if (!path.startsWith(ROOT + sep) || !(await stat(path).catch(() => null))?.isFile()) return send(res, 404, "text/plain", "", { "Cache-Control": "no-store" });
  const type = TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";
  const raw = await readFile(path);
  const h = { "Cache-Control": cache, Vary: "Accept-Encoding" };
  if (type.startsWith("text/html")) {
    h.ETag = `"${createHash("sha256").update(raw).digest("hex").slice(0, 20)}"`;
    if (req.headers["if-none-match"] === h.ETag) return send(res, 304, type, "", h);
  }
  if ((req.headers["accept-encoding"] ?? "").includes("br")) {
    const br = await readFile(path + ".br").catch(() => null);
    if (br) return send(res, 200, type, br, { ...h, "Content-Encoding": "br" });
  }
  return send(res, 200, type, raw, h);
}

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const p = decodeURIComponent(url.pathname);
  if (p === "/__reset") {
    sent = reqs = 0;
    for (const k in per) delete per[k];
    return send(res, 200, "text/plain", "ok", {}, false);
  }
  if (p === "/__stats") {
    const kb = (n) => Math.round(n / 1024);
    return send(res, 200, "application/json", JSON.stringify({ kb: kb(sent), n: reqs, per: Object.fromEntries(Object.entries(per).map(([k, v]) => [k, kb(v)])) }), {}, false);
  }
  if (p === "/__mock" && req.method === "PUT") {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      Object.assign(mocks, JSON.parse(b));
      send(res, 200, "text/plain", "ok", {}, false);
    });
    return;
  }
  if (p.startsWith("/api/")) {
    const k = p.replace(/\/$/, "");
    if (k === "/api/photo") return send(res, 204, "text/plain", "");
    return k in mocks ? send(res, 200, "application/json", JSON.stringify(mocks[k]), { "Cache-Control": "no-store" }) : send(res, 404, "application/json", "{}");
  }
  if (p === "/next/") return void file(req, res, "index.html", "no-cache");
  if (p.startsWith("/next/assets/")) return void file(req, res, p.slice("/next/".length), YEAR);
  return send(res, 404, "text/plain", "", { "Cache-Control": "no-store" });
}).listen(PORT, "127.0.0.1", () => console.log(`perf server on ${PORT} from ${ROOT}`));
