// The page of the sound's bench (run.mjs): the game's own engine and reel sound, driven by the same events every time.
// `game/` is the src folder of the version under test, so an older checkout is measured by this same code.
//  - virtual: an OfflineAudioContext stands in for the card and stops every 1/60 s for a frame of the game's code. The clock, the timers and
//    Math.random are the bench's, so two runs give the same samples: for the A/B null test, the counts and the cost of rendering.
//  - live: the real AudioContext in real time (run.mjs reads the processor and the memory of the browser's processes).
import { played, scenarios, type Rig } from "./scenarios";

const RATE = +(new URLSearchParams(location.search).get("rate") ?? 48000), FRAME = 1 / 60, QUANTUM = 128 / RATE;
const real = { fetch: window.fetch.bind(window), now: performance.now.bind(performance), timeout: window.setTimeout.bind(window), random: Math.random };

export interface Counts { nodes: Record<string, number>; params: Record<string, number>; started: number; ended: number; decodes: number; fetched: number; requests: number }
const zero = (): Counts => ({ nodes: {}, params: {}, started: 0, ended: 0, decodes: 0, fetched: 0, requests: 0 });
let counts = zero();
const add = (o: Record<string, number>, k: string): void => void (o[k] = (o[k] ?? 0) + 1);
/** every decoded buffer still alive, and those that left (the browser's memory of a buffer goes with its last holder) */
const buffers: { ref: WeakRef<AudioBuffer>; bytes: number }[] = [];
// Read the byte length before decodeAudioData detaches its argument. Match it to the asset sizes in the report.
const byBytes: Record<number, { count: number; ms: number; seconds: number }> = {};
let pending = 0, decodeMs = 0;
/** where the run is: the runner starts one that stands still over again */
const at = (stage: string): void => void ((window as unknown as { benchAt: string }).benchAt = stage);

function held(): { n: number; bytes: number } {
  let n = 0, bytes = 0;
  for (const b of buffers) if (b.ref.deref()) { n++; bytes += b.bytes; }
  return { n, bytes };
}

/** counts what is asked of Web Audio; the calls themselves go on as they were */
function watch(): void {
  const P = AudioParam.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  for (const k of ["setTargetAtTime", "setValueAtTime", "linearRampToValueAtTime", "exponentialRampToValueAtTime", "cancelScheduledValues"]) {
    const was = P[k];
    P[k] = function (this: AudioParam, ...a: unknown[]) { add(counts.params, k); return was.apply(this, a); };
  }
  const C = BaseAudioContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  for (const k of Object.getOwnPropertyNames(C)) {
    if (!/^create/.test(k) || k === "createBuffer") continue;
    const was = C[k];
    C[k] = function (this: BaseAudioContext, ...a: unknown[]) { add(counts.nodes, k.slice(6)); return was.apply(this, a); };
  }
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...a: [number?, number?, number?]) {
    counts.started++;
    this.addEventListener("ended", () => void counts.ended++, { once: true });
    start.apply(this, a);
  };
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = async function (this: BaseAudioContext, data: ArrayBuffer) {
    pending++;
    counts.decodes++;
    const stat = byBytes[data.byteLength] ??= { count: 0, ms: 0, seconds: 0 };
    stat.count++;
    const t = real.now();
    try {
      const b = await decode.call(this, data);
      stat.seconds += b.duration;
      buffers.push({ ref: new WeakRef(b), bytes: b.length * b.numberOfChannels * 4 });
      return b;
    } finally {
      const elapsed = real.now() - t;
      stat.ms += elapsed;
      decodeMs += elapsed;
      pending--;
    }
  };
  const get = window.fetch.bind(window);
  window.fetch = async (...a: Parameters<typeof fetch>) => {
    pending++;
    counts.requests++;
    try {
      const r = await get(...a), body = await r.arrayBuffer();
      counts.fetched += body.byteLength;
      return new Response(body, { status: r.status });
    } finally {
      pending--;
    }
  };
}

/** what was asked for has come, and what waited for it has run */
async function settled(): Promise<void> {
  for (let quiet = 0; quiet < 3;) {
    await new Promise<void>((r) => void real.timeout(r, 0));
    quiet = pending ? 0 : quiet + 1;
  }
}

function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Options { music: boolean; effects: boolean; seed: number }

async function load(o: Options): Promise<Rig> {
  localStorage.setItem("lbIntro.done", "1");
  for (const [k, on] of [["lbMusicOff", o.music], ["lbSoundOff", o.effects]] as const) on ? localStorage.removeItem(k) : localStorage.setItem(k, "1");
  const [sound, reels] = await Promise.all([import("game/core/sound"), import("game/games/reels/sound")]);
  await sound.fetchSound();
  return { sound, ReelSound: reels.ReelSound, accent: reels.accent };
}

async function virtual(name: string, o: Options): Promise<unknown> {
  const S = scenarios[name], frames = Math.round(S.seconds / FRAME);
  watch();
  Math.random = seeded(o.seed);
  // --- the clock and the timers
  let ctx: OfflineAudioContext | null = null, before = 1;
  const seconds = (): number => before + (ctx?.currentTime ?? 0);
  performance.now = () => seconds() * 1000;
  let ids = 1;
  const timers = new Map<number, { at: number; every: number; fn: () => void }>();
  const later = (every: boolean) => (fn: () => void, ms = 0) => (timers.set(ids, { at: seconds() + ms / 1000, every: every ? ms / 1000 : 0, fn }), ids++);
  Object.assign(window, { setTimeout: later(false), setInterval: later(true), clearTimeout: (i: number) => timers.delete(i), clearInterval: (i: number) => timers.delete(i) });
  const tick = (): void => {
    for (const [i, t] of timers) {
      if (t.at > seconds()) continue;
      if (t.every) t.at += t.every;
      else timers.delete(i);
      t.fn();
    }
  };
  // --- the card
  let running = true;
  const suspendAt = OfflineAudioContext.prototype.suspend, go = OfflineAudioContext.prototype.resume;
  (window as unknown as { AudioContext: unknown }).AudioContext = function () {
    if (ctx) return ctx;
    ctx = new OfflineAudioContext(2, Math.ceil((S.seconds + 0.2) * RATE), RATE);
    Object.defineProperties(ctx, {
      state: { get: () => (running ? "running" : "suspended") }, outputLatency: { value: 0.02 }, baseLatency: { value: 0.01 },
      resume: { value: async () => void (running = true) }, suspend: { value: async () => void (running = false) },
    });
    return ctx;
  };
  at("load");
  const rig = await load(o);
  await settled();
  dispatchEvent(new Event("pointerup")); // the first touch opens the card
  // With both switches off no device opens. Use a silent clock for the script, also when a switch opens the engine later.
  if (!ctx && !o.effects && !o.music) new AudioContext();
  if (!ctx) throw new Error("no context: the engine did not open at the first touch");
  const c = ctx as OfflineAudioContext;
  await settled();
  const play = played(name, rig), logic = new Float64Array(frames);
  const checkpoints: Record<number, unknown> = {};
  let render = 0, peak = held().bytes, live = 0;
  const first = held();
  // Keep setup counts: the first source may start before measurement and end during it.
  at("start");
  const page = window as unknown as { benchStart(): Promise<void>; benchStop(): Promise<void> };
  await page.benchStart();
  const stop = suspendAt.call(c, 0);
  const whole = c.startRendering();
  await stop;
  for (let f = 0; f < frames; f++) {
    if (f % 60 === 0) at(`frame ${f}`);
    const t = real.now();
    tick();
    play(f * FRAME, FRAME);
    logic[f] = real.now() - t;
    await settled1();
    if (f % 30 === 0) { peak = Math.max(peak, held().bytes); live = Math.max(live, counts.started - counts.ended); }
    if (name === "cycles1000" && f % (240 * 60) === 0 && f) {
      (window as unknown as { gc?: () => void }).gc?.();
      await settled();
      checkpoints[f / 144] = { ...held(), started: counts.started, ended: counts.ended };
    }
    // (a stop falls on whole render quanta)
    const next = suspendAt.call(c, Math.ceil(((f + 1) * FRAME) / QUANTUM) * QUANTUM), r = real.now();
    void go.call(c);
    await next;
    render += real.now() - r;
  }
  at("end");
  void go.call(c);
  const out = await whole;
  await page.benchStop();
  await settled();
  (window as unknown as { gc?: () => void }).gc?.();
  await settled();
  const kept = held();
  logic.sort();
  const share = (p: number): number => logic[Math.min(frames - 1, Math.floor(frames * p))];
  let sum = 0;
  for (const x of logic) sum += x;
  // Interleave a chunk at a time after the CPU sample. A second full copy of the 20-minute recording can exhaust the tab.
  if ((S.seconds < 700 || name === "session") && new URLSearchParams(location.search).get("counts") !== "1") {
    const l = out.getChannelData(0), r = out.getChannelData(1), framesPerChunk = 2e6;
    const pcm = new Float32Array(2 * Math.min(out.length, framesPerChunk));
    for (let start = 0; start < out.length; start += framesPerChunk) {
      at(`writing frame ${start}`);
      const n = Math.min(out.length - start, framesPerChunk);
      for (let i = 0; i < n; i++) { pcm[i * 2] = l[start + i]; pcm[i * 2 + 1] = r[start + i]; }
      const response = await real.fetch(`/__pcm?name=${name}`, { method: "POST", body: new Blob([pcm.subarray(0, n * 2)]) });
      if (!response.ok) throw new Error("Could not save the recording of " + name);
    }
  }
  return { name, checkpoints, seconds: S.seconds, frames, renderMs: render, logicMs: { sum, p50: share(0.5), p95: share(0.95), p99: share(0.99), max: share(1) }, counts, decodeMs, byBytes,
    buffers: { first: first.bytes, peak, after: kept.bytes, n: kept.n }, liveMost: live, left: counts.started - counts.ended };
}
/** between two frames: only what was asked for is waited for */
async function settled1(): Promise<void> {
  if (pending) return settled();
  await null;
}

async function live(name: string, o: Options): Promise<unknown> {
  const S = scenarios[name];
  watch();
  Math.random = seeded(o.seed);
  const t0 = real.now(), rig = await load(o);
  while (pending) await new Promise<void>((r) => void real.timeout(r, 20));
  const ready = real.now() - t0;
  dispatchEvent(new Event("pointerup"));
  await new Promise<void>((r) => void real.timeout(r, 500));
  const gc = (window as unknown as { gc?: () => void }).gc;
  // Keep setup counts: the first source may start before measurement and end during it.
  await (window as unknown as { benchStart(): Promise<void> }).benchStart();
  const play = played(name, rig), begun = real.now();
  // Keep the game clock independent of the monitor. Skip late ticks instead of replaying a queue.
  const hz = Number(new URLSearchParams(location.search).get("hz"));
  let last = begun, peak = 0, logic = 0, n = 0;
  await new Promise<void>((done) => {
    const frame = (): void => {
      const now = real.now(), t = (now - begun) / 1000;
      if (t >= S.seconds) return done();
      play(t, (now - last) / 1000);
      last = now;
      logic += real.now() - now;
      if (n++ % 60 === 0) { peak = Math.max(peak, held().bytes); }
      schedule();
    };
    const schedule = (): void => {
      if (!hz) return void requestAnimationFrame(frame);
      const elapsed = real.now() - begun, next = Math.floor(elapsed * hz / 1000) + 1;
      real.timeout(frame, Math.ceil(next * 1000 / hz - elapsed));
    };
    schedule();
  });
  await (window as unknown as { benchStop(): Promise<void> }).benchStop();
  gc?.();
  await new Promise<void>((r) => void real.timeout(r, 300));
  return { name, ready, seconds: S.seconds, frames: n, logicMs: logic, counts, decodeMs, byBytes, buffers: { peak, after: held().bytes } };
}

/** Isolate audio startup. A new tab in the same browser context reuses the HTTP cache. */
async function startup(o: Options) {
  watch();
  Math.random = seeded(o.seed);
  const t = real.now();
  let first = 0;
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = async function (data: ArrayBuffer) {
    const b = await decode.call(this, data);
    first ||= real.now() - t;
    return b;
  };
  await load(o);
  await settled();
  const audio = performance.getEntriesByType("resource").filter((r) => /\.(ogg|m4a)$/.test(r.name)) as PerformanceResourceTiming[];
  return { first, total: real.now() - t, decodeMs, counts, buffers: held(), transfers: audio.map((r) => ({
    file: r.name.split("/").pop(), bytes: r.encodedBodySize, transferred: r.transferSize, end: r.responseEnd - t,
  })) };
}

Object.assign(window, { benchHeld: held, bench: { virtual, live, startup, names: Object.keys(scenarios) } });
