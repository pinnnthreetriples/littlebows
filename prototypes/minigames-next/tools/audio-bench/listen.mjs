// The listening page: two versions of the sound at the same sample, switched while they play (docs/AUDIO-BENCHMARK.md).
//   node tools/audio-bench/listen.mjs [--a baseline] [--b optimized] [--port 5290]
// It serves the recordings of the bench (audio-performance/recordings/) to this computer alone. For AAC use --a baseline-m4a --b optimized-m4a.
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.resolve(HERE, "../../audio-performance");
const { values: a } = parseArgs({ options: { a: { type: "string", default: "baseline" }, b: { type: "string", default: "optimized" }, port: { type: "string", default: "5290" } } });
const CASES = [
  ["wheel", "Обычное вращение колеса"], ["wheelTurbo", "Колесо: максимальное ускорение"], ["wheelBorder", "Колесо: замедление и отскок"], ["reels", "Обычное вращение барабанов"],
  ["reelsQuick", "Быстрое вращение барабанов"], ["reelsStops", "Поочерёдная остановка барабанов"], ["taps", "Серия быстрых нажатий"], ["winSmall", "Маленькая награда"],
  ["winBig", "Крупная награда"], ["winMost", "Максимальная награда"], ["mixed", "Комплексный игровой сценарий"],
].filter(([id]) => [a.a, a.b].every((v) => existsSync(path.join(OUT, "recordings", v, `${id}.wav`))));
createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://x"), wav = /^\/([ab])\/(\w+)\.wav$/.exec(pathname);
  if (pathname === "/") return res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(readFileSync(path.join(HERE, "listen.html")));
  if (pathname === "/cases.json") return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(CASES));
  if (wav && CASES.some(([id]) => id === wav[2])) return res.writeHead(200, { "Content-Type": "audio/wav" }).end(readFileSync(path.join(OUT, "recordings", a[wav[1]], `${wav[2]}.wav`)));
  res.writeHead(404).end();
}).listen(+a.port, "127.0.0.1", () => console.log(`http://127.0.0.1:${a.port}/  (${CASES.length} записей)`));
