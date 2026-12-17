// The bot's routes for the game, without the bot (tests/bot): the production build `dist-bot/` served the way
// src/shop_bot/webapp/next_game.py serves it, and nothing else. No npm dependency: node:http only.
//   /, /index.html (the old Mini App's address), /next, /next/ → 302 to /next/v/test/index.html, keeping the query (the browser keeps the hash)
//   /next/v/test/<file>        → dist-bot/<file> (index.html with the bot's CSP)
//   /next/v/<other>/assets/<f> → dist-bot/assets/<f> (a page of an older version asks the current files)
//   /next/v/test/owner/<f>?k=test-key → dist-bot/owner/<f>, 404 without the key (the owner's file, webapp/owner_js.py)
//   /api/*                     → 599: a test answers what it needs with page.route
// Port: BOT_PORT, default 5185.
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../../dist-bot", import.meta.url)));
const PORT = Number(process.env.BOT_PORT) || 5185;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webp": "image/webp",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
};

// the bot's CSP (webapp/static_files.py csp(), connect-src of next_game.py): inline scripts only by their hash
const INLINE = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
function csp(html) {
  const hashes = [...html.matchAll(INLINE)].map((m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`).join(" ");
  return [
    "default-src 'self'",
    `script-src 'self' https://telegram.org ${hashes}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' data: blob:",
    "connect-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
  ].join("; ");
}

async function file(res, rel) {
  const path = resolve(ROOT, rel);
  if (path !== ROOT && !path.startsWith(ROOT + sep)) return send(res, 404, "text/plain", "not found");
  try {
    if (!(await stat(path)).isFile()) return send(res, 404, "text/plain", "not found");
  } catch {
    return send(res, 404, "text/plain", "not found");
  }
  const type = TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";
  if (type.startsWith("text/html")) {
    const html = await readFile(path, "utf8");
    return send(res, 200, type, html, { "Content-Security-Policy": csp(html), "Cache-Control": "no-cache" });
  }
  return send(res, 200, type, await readFile(path));
}

function send(res, status, type, body, headers = {}) {
  res.writeHead(status, { "Content-Type": type, ...headers });
  res.end(body);
}

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const p = decodeURIComponent(url.pathname);
  if (["/", "/index.html", "/next", "/next/"].includes(p)) {
    res.writeHead(302, { Location: `/next/v/test/index.html${url.search}`, "Cache-Control": "no-cache" });
    return res.end();
  }
  if (/^\/next\/v\/[^/]+\/owner\//.test(p) && url.searchParams.get("k") !== "test-key") return send(res, 404, "text/plain", "not found");
  if (p.startsWith("/next/v/test/")) return void file(res, p.slice("/next/v/test/".length) || "index.html");
  const older = /^\/next\/v\/[^/]+\/assets\/(.+)$/.exec(p);
  if (older) return void file(res, `assets/${older[1]}`);
  if (p.startsWith("/api/")) return send(res, 599, "application/json", JSON.stringify({ error: "not_mocked", message: `not mocked: ${p}` }));
  return send(res, 404, "text/plain", "not found");
}).listen(PORT, "127.0.0.1", () => console.log(`bot routes on http://127.0.0.1:${PORT}/ from ${ROOT}`));
