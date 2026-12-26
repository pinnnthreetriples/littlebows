// The sound's bench (docs/AUDIO-BENCHMARK.md).
//   node tools/audio-bench/run.mjs --tree <game folder> --tag <name> [--mode virtual|live] [--only a,b] [--codec ogg|m4a] [--times 5]
//        [--music 0] [--effects 0] [--cpu 4]
// Builds the engine of `--tree` (its src folder) with the page of this folder, plays the scenarios (scenarios.ts) in Chrome and writes
// audio-performance/<tag>/<mode>.json and, for virtual runs, recordings/<tag>/<scenario>.wav.
import { createServer } from "node:http";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, platform, release, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { execFileSync, execSync } from "node:child_process";
import { chromium } from "@playwright/test";
import { build } from "vite";

const HERE = path.dirname(fileURLToPath(import.meta.url)), GAME = path.resolve(HERE, "../..");
const { values: a } = parseArgs({ options: {
  tree: { type: "string", default: GAME }, tag: { type: "string", default: "now" }, mode: { type: "string", default: "virtual" }, only: { type: "string", default: "" },
  codec: { type: "string", default: "ogg" }, times: { type: "string", default: "1" }, music: { type: "string", default: "" }, effects: { type: "string", default: "1" }, cpu: { type: "string", default: "1" },
  out: { type: "string", default: path.join(GAME, "audio-performance") }, seed: { type: "string", default: "7" },
  every: { type: "string", default: "15" },
} });
/** only what is heard with the music is played with it: a null test of an effect must not hold a tune */
const WITH_MUSIC = ["idle", "tunes", "switches", "cycles1000"];

const dist = path.join(tmpdir(), `lb-audio-bench-${a.tag}-${process.pid}`);
await build({
  root: HERE, base: "./", configFile: false, logLevel: "error",
  resolve: { alias: { game: path.resolve(a.tree, "src") }, preserveSymlinks: true },
  build: { outDir: dist, emptyOutDir: true, assetsInlineLimit: 0, target: ["chrome79", "safari14"], rollupOptions: { input: path.join(HERE, "index.html") } },
});

const pcm = new Map(), sent = {};
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (req.method === "POST") {
    const parts = [];
    req.on("data", (d) => parts.push(d)).on("end", () => { (pcm.get(url.searchParams.get("name")) ?? pcm.set(url.searchParams.get("name"), []).get(url.searchParams.get("name"))).push(...parts); res.end("ok"); });
    return;
  }
  try {
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1), body = readFileSync(path.join(dist, file)), ext = path.extname(file);
    if (/ogg|m4a|json|bin/.test(ext)) sent[path.basename(file)] = body.length;
    res.writeHead(200, { "Content-Type": { ".html": "text/html", ".js": "text/javascript" }[ext] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const URL0 = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined, args: ["--js-flags=--expose-gc", "--enable-precise-memory-info", "--autoplay-policy=no-user-gesture-required", "--mute-audio", "--disable-background-timer-throttling"] });
const root = await browser.newBrowserCDPSession();
const git = (dir) => { try { return execSync("git rev-parse --short=9 HEAD", { cwd: dir, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return "copy"; } };
const report = { when: new Date().toISOString(), tree: path.basename(path.resolve(a.tree, "../..")), commit: git(a.tree), mode: a.mode, codec: a.codec, cpuThrottle: +a.cpu, seed: +a.seed,
  browser: browser.version(), node: process.version, os: `${platform()} ${release()}`, processor: cpus()[0].model.trim(), cores: cpus().length, rate: 48000, channels: 2, runs: {} };

function wav(name, data) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(48000, 24); h.writeUInt32LE(48000 * 8, 28); h.writeUInt16LE(8, 32); h.writeUInt16LE(32, 34); h.write("data", 36); h.writeUInt32LE(data.length, 40);
  const dir = path.join(a.out, "recordings", a.tag);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${name}.wav`), Buffer.concat([h, data]));
}

/** the processor time (s) of the browser's processes by kind */
async function cpu() {
  const { processInfo } = await root.send("SystemInfo.getProcessInfo"), out = {};
  for (const p of processInfo) out[p.type] = (out[p.type] ?? 0) + p.cpuTime;
  return out;
}

/** a virtual run that stands still (now and then Chrome never starts an offline render on a busy computer) is begun again, and says so */
/** what the browser's processes hold for themselves now, MiB, by kind (Windows and Linux) */
async function memory() {
  const { processInfo } = await root.send("SystemInfo.getProcessInfo"), out = {};
  const ids = processInfo.map((p) => p.id), of = {};
  try {
    if (platform() === "win32") {
      const said = execFileSync("powershell", ["-NoProfile", "-Command", `Get-Process -Id ${ids.join(",")} -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $($_.PrivateMemorySize64)" }`]).toString();
      for (const l of said.trim().split(/\r?\n/)) { const [id, n] = l.split(" "); of[id] = +n; }
    } else for (const id of ids) of[id] = +/Private_Dirty:\s+(\d+)/.exec(readFileSync(`/proc/${id}/smaps_rollup`, "utf8"))[1] * 1024;
  } catch { return null; }
  for (const p of processInfo) out[p.type] = Math.round(((out[p.type] ?? 0) + (of[p.id] ?? 0) / 1048576) * 10) / 10;
  return out;
}

async function one(name) {
  for (let k = 1; ; k++) {
    const got = await run(name);
    if (got) return k > 1 ? { ...got, attempts: k } : got;
    pcm.delete(name);
    if (k === 4) throw new Error(`${name}: stood still ${k} times`);
  }
}
const STILL = 15000;
async function run(name) {
  const context = await browser.newContext(), page = await context.newPage(), cdp = await context.newCDPSession(page);
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) console.log("   page:", m.text()); });
  page.on("pageerror", (e) => console.log("   page error:", e.message));
  await page.addInitScript((codec) => {
    // (a phone without Opus says so; the engine then takes the AAC files)
    if (codec === "m4a") HTMLMediaElement.prototype.canPlayType = () => "";
    window.Telegram = undefined;
  }, a.codec);
  let c0, c1, m0, m1, sampler;
  const samples = [];
  await cdp.send("Performance.enable");
  const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  await page.exposeFunction("benchStart", async () => {
    c0 = await cpu();
    m0 = await metrics();
    if (a.mode !== "live") return;
    const from = Date.now(), look = async () => samples.push({ at: Math.round((Date.now() - from) / 1000), mib: await memory(), cpu: await cpu(), decoded: await page.evaluate(() => window.benchHeld?.()).catch(() => null) });
    await look();
    sampler = setInterval(() => void look().catch(() => undefined), Math.max(5, +a.every) * 1000);
  });
  await page.exposeFunction("benchStop", async () => {
    clearInterval(sampler);
    c1 = await cpu();
    m1 = await metrics();
    if (a.mode === "live") samples.push({ at: -1, mib: await memory() });
  });
  if (+a.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: +a.cpu });
  await page.goto(URL0);
  await page.waitForFunction(() => window.bench);
  const o = { music: a.music === "" ? WITH_MUSIC.includes(name) : a.music === "1", effects: a.effects === "1", seed: +a.seed };
  const work = page.evaluate(([mode, n, opts]) => window.bench[mode](n, opts), [a.mode, name, o]);
  let watch;
  const still = new Promise((stop) => {
    let was = "", since = Date.now();
    watch = a.mode === "virtual" && setInterval(async () => {
      const now = await page.evaluate(() => window.benchAt ?? "").catch(() => was);
      if (now !== was) { was = now; since = Date.now(); }
      else if (Date.now() - since > STILL) { console.log(`   ${name}: stood still at "${was}", again`); stop(null); }
    }, 2000);
  });
  const got = await Promise.race([work, still]);
  clearInterval(watch);
  if (!got) {
    work.catch(() => undefined);
    await context.close();
    return null;
  }
  if (c0) {
    got.cpu = Object.fromEntries(Object.keys(c1).map((k) => [k, Math.round((c1[k] - (c0[k] ?? 0)) * 1000) / 1000]));
    got.main = { task: m1.TaskDuration - m0.TaskDuration, script: m1.ScriptDuration - m0.ScriptDuration };
  }
  got.heap = (await metrics()).JSHeapUsedSize;
  got.options = o;
  if (samples.length) got.samples = samples;
  await context.close();
  if (pcm.has(name)) { wav(name, Buffer.concat(pcm.get(name))); pcm.delete(name); }
  return got;
}

const probe = await browser.newPage();
await probe.goto(URL0);
await probe.waitForFunction(() => window.bench);
const names = a.only ? a.only.split(",") : (await probe.evaluate(() => window.bench.names)).filter((n) => !["cycles1000", "tunes", "wheels100", "reels100", "wheels10", "reels20"].includes(n));
await probe.close();
for (let k = 0; k < +a.times; k++) for (const n of names) {
  const t = Date.now(), r = await one(n);
  (report.runs[n] ??= []).push(r);
  const mib = (b) => (b / 1048576).toFixed(1);
  console.log(`${n.padEnd(12)} ${((Date.now() - t) / 1000).toFixed(1)}s  buffers peak ${mib(r.buffers.peak)} after ${mib(r.buffers.after)} MiB, params ${Object.values(r.counts.params).reduce((x, y) => x + y, 0)}, nodes ${Object.values(r.counts.nodes).reduce((x, y) => x + y, 0)}, started ${r.counts.started}` +
    (r.renderMs ? `, cpu ${r.cpu.renderer} s, render ${r.renderMs.toFixed(0)} ms, logic ${r.logicMs.sum.toFixed(0)} ms p99 ${r.logicMs.p99.toFixed(2)}` : `, cpu ${JSON.stringify(r.cpu)}`));
}
report.files = sent;
await browser.close();
server.close();
rmSync(dist, { recursive: true, force: true });
const dir = path.join(a.out, a.tag);
mkdirSync(dir, { recursive: true });
const file = path.join(dir, `${a.mode}-${a.codec}${+a.cpu > 1 ? `-x${a.cpu}` : ""}${a.music !== "" ? `-m${a.music}` : ""}${a.effects === "0" ? "-e0" : ""}.json`);
let old = {};
try { old = JSON.parse(readFileSync(file, "utf8")).runs; } catch { /* the first run of this kind */ }
writeFileSync(file, JSON.stringify({ ...report, runs: { ...old, ...report.runs } }, null, 1));
console.log("written:", path.relative(GAME, file));
