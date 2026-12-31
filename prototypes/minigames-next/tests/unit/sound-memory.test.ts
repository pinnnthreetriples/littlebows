// What the sound holds and for how long: the parts of the effects by the place the player is in, the tunes piece by piece, nothing with a switch
// off; and what must not go wrong while files come late, fail or are asked for twice.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import parts from "../../src/audio/parts.json";
import places from "../../src/audio/places.json";
import told from "../../src/audio/tunes.json";
import { playback as K } from "../../src/design/parts/audioGraph";
import type { Engine } from "../../src/audio/engine";

const M = K.music, SEG = 8, JOIN = M.join;
type Pack = keyof typeof parts;
interface Param { value: number; log: [string, number, number][] }
interface Node { kind: string; links: number; onended?: (() => void) | null; buffer?: Buffer | null; gain: Param; pan: Param; frequency: Param; playbackRate: Param; positionX: Param; positionY: Param; positionZ: Param;
  at: number; offset: number; length: number; end: number; loop?: boolean; to: Node[] }
interface Buffer { file: string; from: number; duration: number; sampleRate: number; getChannelData(): number[] }

/** a card that keeps every node, link and buffer, and a net whose answers can be held back or broken */
class Bench {
  t = 1;
  nodes: Node[] = [];
  state = "running";
  suspended = 0; resumed = 0; made = 0;
  asked: string[] = [];
  decoded: string[] = [];
  offlineRates: number[] = [];
  /** what of the net and the decoder fails, by the file's name */
  broken = (_file: string): boolean => false;
  undecodable = (_file: string): boolean => false;
  hold: Promise<void> | null = null;
  /** the same for one file, by its name */
  holds: Record<string, Promise<void>> = {};
  look = (): void => {};
  /** how it stops when it is told to */
  stop = async (): Promise<void> => void (this.state = "suspended");
  heard: Record<string, ((e: unknown) => void)[]> = {};
  hidden = false;
  opus = "";
  stuck = false;
  timers: { at: number; fn: () => void; id: number }[] = [];

  async start(on: Partial<Record<"lbMusicOff" | "lbSoundOff", string>> = {}): Promise<Engine> {
    const bench = this;
    const param = (): Param & Record<string, unknown> => {
      const log: Param["log"] = [];
      const put = (k: string) => (v: number, at: number): void => void log.push([k, v, at]);
      return { value: 0, log, setValueAtTime: put("set"), linearRampToValueAtTime: put("ramp"), setTargetAtTime: put("target"), cancelScheduledValues: () => {} };
    };
    const node = (kind: string) => () => {
      const n = { kind, links: 0, to: [] as Node[], at: NaN, offset: 0, length: Infinity, end: Infinity,
        ...Object.fromEntries(["gain", "pan", "frequency", "Q", "playbackRate", "positionX", "positionY", "positionZ", "threshold", "knee", "ratio", "attack", "release"].map((k) => [k, param()])),
        connect(to: Node) { this.links++; this.to.push(to); return to; }, disconnect() { this.links = 0; this.to = []; },
        start(at: number, offset = 0, length = Infinity) { this.at = Math.max(at, bench.t); this.offset = offset; this.length = length; this.end = this.at + length; },
        stop(at: number) { this.end = Math.min(this.end, at); } };
      // (as a real one is until it is told)
      if (kind === "gain") (n as unknown as Node).gain.value = 1;
      bench.nodes.push(n as unknown as Node);
      return n;
    };
    const decodeAudioData = async (data: ArrayBuffer & { file?: string }): Promise<Buffer> => {
      const [file, from] = names.get(data) ?? ["?", 0];
      await bench.hold;
      await bench.holds[file.split(".")[0]];
      if (bench.undecodable(file)) throw new Error("cannot decode");
      bench.decoded.push(file);
      return { file, from, duration: SEG + 1, sampleRate: 1, getChannelData: () => [1] };
    };
    // (a slice remembers what it was cut from)
    const names = new WeakMap<ArrayBuffer, [string, number]>();
    class Card {
      get state() { return bench.state; }
      get currentTime() { return bench.stuck ? 5 : bench.t; }
      sampleRate = 44100; outputLatency = 0.05; baseLatency = 0; destination = {};
      constructor() { bench.made++; }
      createGain = node("gain"); createBiquadFilter = node("biquad"); createPanner = node("panner"); createStereoPanner = node("side");
      createDynamicsCompressor = node("limit"); createWaveShaper = node("round"); createBufferSource = node("source");
      decodeAudioData = decodeAudioData;
      suspend = () => { bench.suspended++; return bench.stop(); };
      resume = async () => { bench.resumed++; bench.state = "running"; };
    }
    const doc = { get hidden() { return bench.hidden; }, addEventListener: (k: string, fn: () => void) => void (bench.heard[k] ??= []).push(fn), createElement: () => ({ canPlayType: () => bench.opus }) };
    vi.stubGlobal("performance", { now: () => bench.t * 1000 });
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", {});
    vi.stubGlobal("addEventListener", (k: string, fn: (e: unknown) => void) => void (bench.heard[k] ??= []).push(fn));
    vi.stubGlobal("navigator", { userActivation: { hasBeenActive: true } });
    vi.stubGlobal("localStorage", { getItem: (k: string) => (on as Record<string, string>)[k] ?? null, setItem() {}, removeItem() {} });
    vi.stubGlobal("AudioContext", Card);
    vi.stubGlobal("OfflineAudioContext", class {
      constructor(_channels: number, _length: number, rate: number) { bench.offlineRates.push(rate); }
      decodeAudioData = decodeAudioData;
    });
    vi.stubGlobal("fetch", async (url: string) => {
      const file = /([\w-]+\.(?:ogg|m4a))/.exec(url)![1];
      bench.asked.push(file);
      await bench.hold;
      if (bench.broken(file)) throw new Error("no net");
      const data = new ArrayBuffer(4e6), cut = data.slice.bind(data);
      names.set(data, [file, 0]);
      data.slice = (from = 0, to) => {
        const piece = cut(from, Math.min(to ?? 1, from + 1));
        names.set(piece, [file, from]);
        return piece;
      };
      return { ok: true, arrayBuffer: async () => data };
    });
    let ids = 1;
    vi.stubGlobal("setInterval", (fn: () => void) => ((this.look = fn), 0));
    vi.stubGlobal("setTimeout", (fn: () => void, ms = 0) => (this.timers.push({ at: this.t + ms / 1000, fn, id: ids }), ids++));
    vi.stubGlobal("clearTimeout", (id: number) => void (this.timers = this.timers.filter((x) => x.id !== id)));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.resetModules();
    const e = (await import("../../src/audio/engine")).startEngine()!;
    await this.settle();
    return e;
  }
  async settle(): Promise<void> {
    for (let i = 0; i < 60; i++) await new Promise<void>((r) => setImmediate(r));
  }
  /** `seconds` go by: sources end, timers fire, the engine looks about once a second */
  async pass(seconds: number, step = 1): Promise<void> {
    for (const until = this.t + seconds; this.t < until - 1e-9;) {
      this.t = Math.min(until, this.t + step);
      this.end();
      for (const x of this.timers.filter((q) => q.at <= this.t)) {
        this.timers.splice(this.timers.indexOf(x), 1);
        x.fn();
      }
      this.look();
      await this.settle();
    }
  }
  end(): void {
    if (this.state !== "running") return;
    for (const n of this.nodes) if (n.kind === "source" && n.end <= this.t && n.onended) n.onended();
  }
  /** what still hangs together with the way out */
  get linked(): number { return this.nodes.filter((n) => n.links).length; }
}
const held = (e: Engine): Pack[] => [...(e as unknown as { bank: { open: Map<Pack, unknown> } }).bank.open.keys()].sort();
interface Tune { track: { name: keyof typeof told }; at: number; ends: number; given: number; srcs: Set<Node>; gain: Node }
const tunes = (e: Engine) => (e as unknown as { tunes: { tune: Tune | null; leaving: Tune | null; next: unknown; order: Tune["track"][] } }).tunes;

let b: Bench;
beforeEach(() => void (b = new Bench()));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the effects in parts", () => {
  // A sound whose part is not here comes late the first time: what a screen's code names must be in what its place holds.
  it("every sound a screen names is held where the screen is", async () => {
    await b.start();
    const { NEEDS, HOME } = await import("../../src/audio/bank");
    const { soundLook } = await import("../../src/design/parts/sound");
    const { reelMix } = await import("../../src/design/parts/reelsSound");
    const part = Object.fromEntries(Object.entries(parts).flatMap(([p, names]) => names.map((n) => [n, p])));
    const files = import.meta.glob("../../src/{games,scenes,screens,fx,ui}/**/*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    const PLACE: [RegExp, string[]][] = [
      [/games\/reels\//, ["reels", "chest"]], [/games\/sapper\/|scenes\/sapper/, ["sapper"]], [/games\/wheel\//, ["wheel"]], [/games\/chest\/|fx\/firstKey/, ["chest"]],
      [/scenes\/room|fx\/portal/, ["room"]], [/scenes\/homePad/, ["wheel"]], [/sheets\/streak/, ["streak"]],
    ];
    const missing: string[] = [];
    let seen = 0;
    for (const [file, code] of Object.entries(files)) {
      const places = PLACE.find(([re]) => re.test(file))?.[1], has = new Set(places ? places.flatMap((p) => NEEDS[p]!) : HOME);
      const accents: Record<string, readonly unknown[]> = { ...soundLook.accents, ...(/games\/reels\//.test(file) ? reelMix.cues : {}) };
      const named = [
        ...[...code.matchAll(/\b(?:sfx|cue|showSound)\(([^;\n]*)/g)].flatMap((m) => [...m[1].matchAll(/"(\w+)"/g)].map((q) => q[1])),
        ...[...code.matchAll(/\baccent\(([^;\n]*)/g)].flatMap((m) => [...m[1].matchAll(/"(\w+)"/g)].map((q) => String(accents[q[1]]?.[0]))),
      ].filter((n) => n in part);
      seen += named.length;
      for (const n of named) if (!has.has(part[n] as never)) missing.push(`${n} (${part[n]}) in ${file}`);
    }
    expect(seen).toBeGreaterThan(80);
    expect(missing).toEqual([]);
  });
  it("every sound is in one part, and has its place", () => {
    const all = Object.values(parts).flat();
    expect(new Set(all).size).toBe(all.length);
    expect(all.sort()).toEqual(Object.keys(places).sort());
  });
  it("the home holds its own only; the others are downloaded, not decoded", async () => {
    const e = await b.start();
    expect(held(e)).toEqual(["core"]);
    for (const p of Object.keys(parts)) expect(b.asked).toContain(`${p}.m4a`);
    expect(b.decoded.filter((f) => /^(core|wheel|reels)/.test(f))).toEqual(["core.m4a"]);
    // what is heard first came first: the effects of the home, a tune, then the rest
    expect(b.asked[0]).toBe("core.m4a");
    expect(b.asked[1] in Object.fromEntries(Object.keys(told).map((n) => [`${n}.m4a`, 1]))).toBe(true);
  });
  it("a game's sounds are there before it opens and go a while after it is left", async () => {
    const e = await b.start();
    e.need("reels", false);
    await b.settle();
    expect(held(e)).toEqual(["core", "prize", "reels", "show", "spin"]);
    const n = b.decoded.length;
    e.need("home", false);
    await b.pass(K.grace / 1000 - 2);
    e.need("reels", false);
    await b.settle();
    // (back in time: nothing is decoded again)
    expect(b.decoded.slice(n).filter((f) => f in { "reels.m4a": 1, "spin.m4a": 1 })).toEqual([]);
    e.need("home", false);
    await b.pass(K.grace / 1000 + 2);
    expect(held(e)).toEqual(["core"]);
  });
  it("walking through every game never holds more than two of them", async () => {
    const e = await b.start();
    for (let i = 0; i < 4; i++) for (const where of ["wheel", "reels", "sapper", "room"]) {
      e.need(where, false);
      await b.pass(K.grace / 1000 + 5, 5);
      expect(held(e).filter((p) => p === "reels" || p === "sapper" || p === "room").length).toBeLessThanOrEqual(1);
    }
  });
  it("the chest over a game brings its sounds and takes them away", async () => {
    const e = await b.start();
    e.need("sapper", false);
    e.need("chest", true);
    await b.settle();
    expect(held(e)).toEqual(["chest", "core", "prize", "room", "sapper", "show"]);
    e.need("", true);
    await b.pass(K.grace / 1000 + 2);
    expect(held(e)).toEqual(["core", "prize", "sapper", "show"]);
  });
  it("a sound whose part is not here yet is told as it comes, on its blow, and not when the blow is long past", async () => {
    const e = await b.start(), n = b.nodes.length;
    expect(e.play("win2", 0.5)).toBeNull();
    await b.settle();
    const src = b.nodes.slice(n).filter((x) => x.kind === "source");
    expect(src).toHaveLength(1);
    expect(src[0].at + places.win2[2] - src[0].offset + places.win2[3] - 0.05).toBeCloseTo(b.t + 0.5 - e.latency, 2);
    let come!: () => void;
    b.hold = new Promise((r) => (come = r));
    expect(e.play("hat")).toBeNull();
    b.t += K.wakes / 1000 + 0.1;
    const m = b.nodes.length;
    come();
    await b.settle();
    expect(b.nodes.slice(m).filter((x) => x.kind === "source")).toHaveLength(0);
    expect(e.play("hat")).not.toBeNull();
  });
  it("a part asked for many times at once is decoded once", async () => {
    const e = await b.start();
    for (let i = 0; i < 20; i++) {
      e.need("reels", false);
      e.play("gem2");
      b.look();
    }
    await b.settle();
    expect(b.decoded.filter((f) => f === "reels.m4a")).toHaveLength(1);
  });
  it("no net: asked for again, each time later; the rest comes meanwhile", async () => {
    b.broken = (f) => /^reels/.test(f);
    const e = await b.start();
    e.need("reels", false);
    await b.settle();
    expect(held(e)).toEqual(["core", "prize", "show", "spin"]);
    const n = b.asked.filter((f) => /^reels/.test(f)).length;
    await b.pass(40);
    const more = b.asked.filter((f) => /^reels/.test(f)).length - n;
    expect(more).toBeGreaterThan(1);
    expect(more).toBeLessThan(8);
    b.broken = () => false;
    await b.pass(K.retryMax / 1000 + 2);
    expect(held(e)).toContain("reels");
  });
  it("all effect packs share one native-rate decoder when the device plays at 44.1 kHz", async () => {
    const e = await b.start({ lbMusicOff: "1" });
    e.need("reels", false);
    await b.settle();
    expect(held(e)).toContain("reels");
    expect(b.offlineRates).toEqual([48000]);
  });
  it("a bad prefetched part falls back to AAC at once, without fetching Opus twice", async () => {
    b.opus = "maybe";
    b.undecodable = (f) => f === "reels.ogg";
    const e = await b.start();
    e.need("reels", false);
    await b.settle();
    expect(held(e)).toContain("reels");
    expect(b.asked.filter((f) => f.startsWith("reels."))).toEqual(["reels.ogg", "reels.m4a"]);
  });
  it("prefetch in a silent profile does not prove that the phone decodes Opus", async () => {
    b.opus = "maybe";
    b.undecodable = (f) => f.endsWith(".ogg");
    const e = await b.start({ lbMusicOff: "1", lbSoundOff: "1" });
    e.need("profile", false);
    await b.settle();
    expect(b.decoded).toEqual([]);
    e.turn("effects", true);
    await b.settle();
    expect(e.play("tap")).not.toBeNull();
    expect(b.asked.filter((f) => f.endsWith(".ogg"))).toEqual(["core.ogg"]);
  });
  it("a phone that cannot decode Opus gets AAC, and is not sent both files of everything", async () => {
    b.opus = "maybe";
    b.undecodable = (f) => /ogg$/.test(f);
    const e = await b.start();
    e.need("reels", false);
    await b.settle();
    expect(held(e)).toContain("reels");
    // (the first tune may have been on its way already)
    expect(b.asked.filter((f) => /ogg$/.test(f)).length).toBeLessThanOrEqual(2);
    expect(b.asked[0]).toBe("core.ogg");
    e.play("award4", 1);
    expect(b.nodes.filter((n) => n.kind === "source").at(-1)!.offset).toBeCloseTo(places.award4[3] - 0.05, 3);
  });
});

describe("the LittleBows score", () => {
  it("opens with Clockwork Fortune, ignores prewarming and visits each track once per round", async () => {
    const e = await b.start({ lbSoundOff: "1" });
    expect(tunes(e).tune!.track.name).toBe("clockwork-fortune");
    e.need("room", false);
    e.need("home", false);
    await b.pass(4);
    expect(b.asked).toEqual(["clockwork-fortune.m4a"]);
    const heard = new Set<string>();
    for (let i = 0; i < Object.keys(told).length; i++) {
      const now = tunes(e).tune!;
      heard.add(now.track.name);
      await b.pass(now.ends - b.t);
      expect(tunes(e).tune!.track.name).not.toBe(now.track.name);
    }
    expect([...heard].sort()).toEqual([
      "black-waltz", "carnivale-intrigue", "clockwork-fortune", "magic-escape-room", "one-eyed-maestro", "show-must-be-go", "snow-queen",
    ]);
    expect(told["black-waltz"].seconds).toBeCloseTo(19);
    expect(told["show-must-be-go"].seconds).toBeCloseTo(40);
    expect(told["carnivale-intrigue"].seconds).toBeCloseTo(46.136);
    expect(M.level / 0.85).toBeCloseTo(10 ** (-4 / 20), 5);
  });
  it.each([
    ["reels", false], ["streak", true], ["shop", true], ["chest", true], ["profile", false],
  ] as const)("keeps Clockwork Fortune playing on a visit to %s", async (where, above) => {
    const e = await b.start({ lbSoundOff: "1" }), first = tunes(e).tune!;
    e.need(where, above);
    await b.pass(M.stay + M.over + 1);
    expect(tunes(e).tune).toBe(first);
    // Profile also preloads the button sounds for the effects switch.
    expect(b.asked).toEqual(["clockwork-fortune.m4a", ...(where === "profile" ? ["core.m4a"] : [])]);
  });
  it.each([
    ["wheel", "carnivale-intrigue", 1], ["room", "magic-escape-room", M.roomTrim],
  ] as const)("crossfades once into %s and releases all of the old pieces", async (where, track, trim) => {
    const e = await b.start({ lbSoundOff: "1" }), first = tunes(e).tune!;
    e.need(where, false);
    await b.pass(M.stay + 1);
    const next = tunes(e).tune!;
    expect(next.track.name).toBe(track);
    const into = next.gain.gain.log, out = first.gain.gain.log.slice(-into.length);
    expect(into.length).toBeGreaterThan(2);
    expect(into[0][1]).toBe(0);
    expect(out.at(-1)![1]).toBe(0);
    for (const [i, [, level, at]] of into.entries()) {
      expect(out[i][2]).toBe(at);
      expect(Math.hypot(level / trim, out[i][1])).toBeCloseTo(M.level, 6);
    }
    expect(first.ends).toBeCloseTo(next.at + M.over);
    expect(tunes(e).leaving).toBe(first);
    await b.pass(M.over + 1);
    expect(tunes(e).leaving).toBeNull();
    expect(first.srcs.size).toBe(0);
    expect(first.gain.links).toBe(0);
    e.need("home", false);
    e.need(where, false);
    await b.pass(M.stay + 1);
    expect(tunes(e).tune).toBe(next);
    expect(b.asked).toEqual(["clockwork-fortune.m4a", `${track}.m4a`]);
  });
  it("a late wheel track cannot interrupt Clockwork Fortune once the player has left", async () => {
    const e = await b.start({ lbSoundOff: "1" }), first = tunes(e).tune!;
    let finish!: () => void;
    b.holds["carnivale-intrigue"] = new Promise<void>((r) => (finish = r));
    e.need("wheel", false);
    await b.pass(M.stay + 1);
    expect(b.asked).toContain("carnivale-intrigue.m4a");
    e.need("home", false);
    finish();
    await b.pass(4);
    expect(tunes(e).tune).toBe(first);
    expect(tunes(e).leaving).toBeNull();
    e.need("room", false);
    await b.pass(M.stay + 1);
    expect(tunes(e).tune!.track.name).toBe("magic-escape-room");
    expect(b.asked).toEqual(["clockwork-fortune.m4a", "carnivale-intrigue.m4a", "magic-escape-room.m4a"]);
  });
  it("reuses Clockwork from memory if every other file is missing", async () => {
    const e = await b.start({ lbSoundOff: "1" }), first = tunes(e).tune!;
    b.broken = (file) => !file.startsWith("clockwork-fortune.");
    e.need("wheel", false);
    await b.pass(first.ends - M.over - M.readAhead - b.t - 1);
    expect(b.asked).toEqual(["clockwork-fortune.m4a", "carnivale-intrigue.m4a"]);
    await b.pass(first.ends - b.t);
    const repeated = tunes(e).tune!;
    expect(repeated).not.toBe(first);
    expect(repeated.track.name).toBe("clockwork-fortune");
    expect(repeated.at).toBeCloseTo(first.ends - M.over);
    expect(b.asked.filter((f) => f.startsWith("clockwork-fortune."))).toHaveLength(1);
  });
});

describe("a tune piece by piece", () => {
  it("every piece begins where the one before has got to, for all of the tune, and two or three at most are held", async () => {
    const e = await b.start({ lbSoundOff: "1" });
    const tune = tunes(e).tune!, seen = new Map<Node, number>(), { seconds } = told[tune.track.name];
    while (b.t < tune.ends - 1) {
      for (const s of tune.srcs) if (!seen.has(s)) seen.set(s, seen.size);
      const next = tunes(e).tune!;
      expect(tune.srcs.size + (next === tune ? 0 : next.srcs.size)).toBeLessThanOrEqual(3);
      await b.pass(1);
    }
    const all = [...seen.keys()], from = all[0].offset;
    expect(all).toHaveLength(Math.ceil(seconds / SEG));
    all.forEach((s, k) => {
      expect(s.at).toBeCloseTo(tune.at + k * SEG, 9);
      // (each has its own head and pre-roll before its part of the tune)
      expect(s.offset).toBeCloseTo(from, 9);
      if (k < all.length - 1) expect(s.at + s.length - all[k + 1].at).toBeCloseTo(JOIN, 9);
    });
    expect(all.at(-1)!.at + all.at(-1)!.length).toBeCloseTo(tune.at + seconds, 6);
  });
  it("where two pieces meet the levels add up to one", async () => {
    const e = await b.start({ lbSoundOff: "1" });
    const [one] = tunes(e).tune!.srcs;
    await b.pass(SEG - 1);
    const two = [...tunes(e).tune!.srcs].find((s) => s !== one)!;
    const out = one.to[0].gain.log.slice(-2), into = two.to[0].gain.log.slice(0, 2);
    expect(out.map(([k, v]) => [k, v])).toEqual([["set", 1], ["ramp", 0]]);
    expect(into.map(([k, v]) => [k, v])).toEqual([["set", 0], ["ramp", 1]]);
    out.forEach(([, , at], i) => expect(at).toBeCloseTo(into[i][2], 9));
  });
  it("what has been heard is let go: an hour of music leaves nothing behind", async () => {
    const e = await b.start({ lbSoundOff: "1" });
    await b.pass(200, 0.5);
    const linked = b.linked;
    await b.pass(3400, 2);
    expect(Math.abs(b.linked - linked)).toBeLessThanOrEqual(6);
    const alive = b.nodes.filter((n) => n.kind === "source" && n.buffer);
    expect(alive.length).toBeLessThanOrEqual(3);
    expect(tunes(e).tune!.ends).toBeGreaterThan(b.t);
  }, 60000);
  it("a piece that comes late begins where the tune is by then", async () => {
    const e = await b.start({ lbSoundOff: "1" });
    const tune = tunes(e).tune!;
    let come!: () => void;
    b.hold = new Promise((r) => (come = r));
    await b.pass(SEG + 1);
    const late = b.t;
    b.hold = null;
    come();
    await b.settle();
    const s = [...tune.srcs].at(-1)!;
    expect(s.at).toBeCloseTo(late + M.soon, 6);
    expect(s.at + s.length).toBeCloseTo(tune.at + 2 * SEG + JOIN, 6);
    const first = b.nodes.find((n) => n.kind === "source")!;
    expect(s.offset - first.offset).toBeCloseTo(s.at - (tune.at + SEG), 6);
  });
  it.each(Object.keys(told).filter((name) => name !== "clockwork-fortune"))(
    "a broken second piece gives way to %s before the first piece ends", async (name) => {
      const e = await b.start({ lbSoundOff: "1" });
      const { tune, order } = tunes(e);
      const first = tune!;
      order.unshift(...order.splice(order.findIndex((track) => track.name === name), 1));
      b.undecodable = (f) => f === `${first.track.name}.m4a`;
      // Observe the first replacement before a short track can schedule its own successor.
      await b.pass(SEG + 1);
      const replacement = tunes(e).tune!;
      expect(replacement.track.name).toBe(name);
      expect(replacement.at).toBeCloseTo(first.at + SEG - M.over, 5);
      expect(first.gain.links).toBe(0);
      await b.pass(SEG + 4);
      expect(replacement.srcs.size).toBeGreaterThan(0);
      expect(replacement.ends).toBeGreaterThan(b.t);
    },
  );
  it("the music switched fifty times: one tune plays, nothing of the others is left", async () => {
    const e = await b.start({ lbSoundOff: "1" });
    const base = b.linked;
    for (let i = 0; i < 50; i++) {
      e.turn("music", false);
      if (i % 2) await b.pass(0.3, 0.1);
      e.turn("music", true);
      if (i % 3) await b.pass(0.2, 0.1);
    }
    await b.pass(5);
    expect(tunes(e).leaving).toBeNull();
    expect(tunes(e).tune!.srcs.size).toBeLessThanOrEqual(2);
    expect(b.linked - base).toBeLessThanOrEqual(2);
  });
});

describe("with the switches off", () => {
  it("mute cancels a stalled request and a new request can start immediately", async () => {
    const e = await b.start({ lbMusicOff: "1", lbSoundOff: "1" });
    const get = globalThis.fetch;
    let stopped = false;
    vi.stubGlobal("fetch", (_url: string, o: RequestInit) => new Promise((_yes, no) => {
      o.signal!.addEventListener("abort", () => { stopped = true; no(new DOMException("cut", "AbortError")); });
    }));
    e.turn("music", true);
    e.turn("music", false);
    vi.stubGlobal("fetch", get);
    e.turn("music", true);
    await b.settle();
    expect(stopped).toBe(true);
    expect(tunes(e).tune?.srcs.size).toBe(1);
    expect(b.decoded).toHaveLength(1);
  });
  it("an old decode cannot replace the tune that started after unmute", async () => {
    const e = await b.start({ lbMusicOff: "1", lbSoundOff: "1" });
    const songs = Object.keys(told);
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => (finish = resolve));
    b.holds = Object.fromEntries(songs.map((song) => [song, pending]));
    e.turn("music", true);
    await b.settle();
    e.turn("music", false);
    b.holds = {};
    e.turn("music", true);
    await b.settle();
    const active = tunes(e).tune!;
    expect(active.srcs.size).toBe(1);
    finish();
    await b.settle();
    expect(tunes(e).tune).toBe(active);
    expect(tunes(e).next).toBeNull();
    expect(b.nodes.filter((n) => n.kind === "source")).toHaveLength(1);
  });
  it("mute during a late piece disconnects even the gain of an empty tune", async () => {
    const e = await b.start({ lbSoundOff: "1" }), tune = tunes(e).tune!;
    let done!: () => void;
    b.hold = new Promise((r) => (done = r));
    await b.pass(SEG + 1);
    expect(tune.srcs.size).toBe(0);
    e.turn("music", false);
    done();
    await b.settle();
    expect(tune.gain.links).toBe(0);
  });
  it("leaving before the mute fade ends releases its buffers before the clock stops", async () => {
    const e = await b.start({ lbSoundOff: "1" }), tune = tunes(e).tune!;
    e.turn("music", false);
    b.hidden = true;
    for (const fn of b.heard.visibilitychange) fn({});
    await b.pass(K.sleep + 0.01);
    expect(b.state).toBe("suspended");
    expect(tune.srcs.size).toBe(0);
    expect(tune.gain.links).toBe(0);
  });
  it("both off from the start: no sound card, no file", async () => {
    const e = await b.start({ lbMusicOff: "1", lbSoundOff: "1" });
    for (const fn of b.heard.pointerup) fn({ type: "pointerup" });
    e.need("wheel", false);
    e.play("tap");
    await b.settle();
    expect([b.made, b.asked.length, b.nodes.length]).toEqual([0, 0, 0]);
    e.turn("effects", true);
    await b.settle();
    expect(b.made).toBe(1);
    expect(held(e)).toContain("wheel");
    expect(e.play("tap")).not.toBeNull();
  });
  it("the effects off: nothing of them is fetched, decoded or built, and a spin asks nothing of the card", async () => {
    const e = await b.start({ lbSoundOff: "1" });
    e.need("wheel", false);
    await b.settle();
    expect(held(e)).toEqual([]);
    const n = b.nodes.length, wind = e.wind(), reels = e.reels();
    for (let i = 0; i < 100; i++) {
      wind.set(0.5 + i / 200, 1, 2000 + i * 30, i / 5);
      reels.set(1, 1 + i / 50, 1500 + i * 20, 0);
    }
    wind.stop();
    reels.stop();
    expect(b.nodes).toHaveLength(n);
  });
  it("a brief mute keeps a recent game's decoded sounds until the original deadline", async () => {
    const e = await b.start();
    e.need("wheel", false);
    await b.settle();
    e.need("home", false);
    await b.pass(10);
    e.turn("effects", false);
    await b.pass(1);
    e.turn("effects", true);
    await b.pass(2);
    expect(held(e)).toContain("wheel");
    await b.pass(K.grace / 1000 - 11);
    expect(held(e)).toEqual(["core"]);
    expect(b.decoded.filter((f) => f.startsWith("wheel."))).toHaveLength(1);
  });
  it("a quick mute does not revive a requested effect still being decoded", async () => {
    const e = await b.start();
    let finish!: () => void;
    b.holds.sapper = new Promise<void>((r) => (finish = r));
    expect(e.play("hat")).toBeNull();
    e.turn("effects", false);
    e.turn("effects", true);
    finish();
    await b.settle();
    expect(held(e)).toEqual(["core"]);
    expect(b.decoded.filter((f) => f.startsWith("sapper."))).toHaveLength(1);
  });
  it("a sustained mute forgets the recent game when effects come back", async () => {
    const e = await b.start();
    e.need("reels", false);
    await b.settle();
    e.need("home", false);
    e.turn("effects", false);
    await b.pass(K.keep / 1000 + 2);
    e.turn("effects", true);
    await b.settle();
    expect(held(e)).toEqual(["core"]);
  });
  it("turned off they are let go, but not in the first moments", async () => {
    const e = await b.start();
    e.turn("effects", false);
    e.turn("effects", true);
    expect(e.play("tap")).not.toBeNull();
    e.turn("effects", false);
    await b.pass(K.keep / 1000 + 2);
    expect(held(e)).toEqual([]);
    e.turn("effects", true);
    await b.settle();
    expect(held(e)).toEqual(["core"]);
  });
  it("both turned off: the card stops after the last sound, and runs again at once", async () => {
    const e = await b.start();
    e.turn("effects", false);
    await b.pass(2);
    expect(b.state).toBe("running");
    e.turn("music", false);
    await b.pass(2);
    expect(b.state).toBe("suspended");
    // coming back to the page does not start it
    for (const fn of b.heard.visibilitychange) fn({});
    expect(b.state).toBe("suspended");
    e.turn("effects", true);
    await b.settle();
    expect(b.state).toBe("running");
    expect(e.play("tap")).not.toBeNull();
  });
  it("turned on again before it has stopped, it goes on", async () => {
    const e = await b.start();
    e.turn("effects", false);
    e.turn("music", false);
    e.turn("music", true);
    await b.pass(3);
    expect(b.suspended).toBe(0);
  });
});

describe("the beds of a wheel and of the reels", () => {
  it("nothing is asked of the card for what has not changed", async () => {
    const e = await b.start();
    e.need("wheel", false);
    await b.settle();
    const n = b.nodes.length, wind = e.wind();
    for (let i = 0; i < 60; i++) wind.set(0.5, 1.2, 3000, 1);
    const own = b.nodes.slice(n), log = (k: "gain" | "frequency" | "playbackRate" | "positionX" | "positionY" | "positionZ") => own.flatMap((x) => x[k].log).length;
    // (the first: from nothing)
    expect([log("frequency"), log("playbackRate"), log("positionX"), log("positionY"), log("positionZ")]).toEqual([1, 1, 1, 1, 1]);
    expect(log("gain")).toBeLessThanOrEqual(2);
  });
  it("what it was asked for last is never further than a hair from what was wanted, and silence is reached", async () => {
    const e = await b.start();
    e.need("wheel", false);
    await b.settle();
    const n = b.nodes.length, wind = e.wind();
    for (let i = 0; i <= 200; i++) {
      const level = 0.9 * (1 - i / 200) ** 0.8, bright = 9000 - i * 40, turn = i * 0.13;
      wind.set(level, 1.5 - i * 0.003, bright, turn);
      const own = b.nodes.slice(n), last = (k: "gain" | "frequency" | "positionX", kind: string) => own.find((x) => x.kind === kind)![k].log.at(-1)![1];
      expect(Math.abs(last("gain", "gain") - level)).toBeLessThanOrEqual(0.011 * level);
      expect(Math.abs(last("frequency", "biquad") / bright - 1)).toBeLessThanOrEqual(0.011);
      expect(Math.abs(last("positionX", "panner") - Math.sin(turn) * K.wheel.wind.radius)).toBeLessThanOrEqual(0.021);
    }
    expect(b.nodes.slice(n).find((x) => x.kind === "gain")!.gain.log.at(-1)![1]).toBe(0);
  });
  it("a thousand spins of each leave nothing linked", async () => {
    const e = await b.start({ lbMusicOff: "1" });
    e.need("reels", false);
    e.need("room", true);
    await b.settle();
    await b.pass(1);
    const linked = b.linked;
    for (let i = 0; i < 1000; i++) {
      const wind = e.wind(), bed = e.reels();
      wind.set(1, 1, 5000, 1);
      bed.set(1, 1, 3000, 0);
      e.play("tongue0", 0, 1, 1, 0.3);
      wind.stop();
      bed.stop();
      b.t += 2.5;
      b.end();
    }
    b.t += 5;
    b.end();
    expect(b.linked).toBe(linked);
    expect((e as unknown as { winds: Set<unknown>; voices: Set<unknown> }).winds.size).toBe(0);
    expect(e.play("tap")).not.toBeNull();
  });
});

describe("the page is left and come back to", () => {
  const say = (k: string, e: unknown = {}): void => b.heard[k]?.forEach((fn) => fn(e));
  it("fifty times each way: it plays every time, and nothing piles up", async () => {
    const e = await b.start();
    const linked = b.linked;
    for (let i = 0; i < 50; i++) {
      if (i % 2) {
        b.hidden = true;
        say("visibilitychange");
      } else say("pagehide");
      if (i % 3) await b.pass(1, 0.25);
      b.hidden = false;
      say(i % 2 ? "visibilitychange" : "pageshow");
      await b.pass(0.5, 0.25);
      expect(b.state).toBe("running");
      expect(e.play("tap"), `round ${i}`).not.toBeNull();
    }
    await b.pass(5);
    expect(b.linked - linked).toBeLessThanOrEqual(4);
    expect(b.made).toBe(1);
  });
  it("come back to while it was only stopping, it is started again", async () => {
    await b.start();
    b.hidden = true;
    say("visibilitychange");
    // the browser has been told to stop but says "running" still
    let stop!: () => void;
    const wait = new Promise<void>((r) => (stop = r));
    b.stop = async () => { await wait; b.state = "suspended"; };
    await b.pass(0.5, 0.25);
    b.hidden = false;
    say("visibilitychange");
    stop();
    await b.settle();
    expect(b.state).toBe("running");
  });
  it("a clock that stands though the card says it runs is started anew", async () => {
    await b.start();
    await b.pass(3);
    b.stuck = true;
    const n = b.resumed;
    await b.pass(K.stuck / 1000 + 2);
    expect(b.resumed).toBeGreaterThan(n);
    expect(b.state).toBe("running");
  });
  it("left for a while, it holds only what the place needs", async () => {
    const e = await b.start();
    e.need("reels", false);
    await b.settle();
    e.need("home", false);
    b.hidden = true;
    say("visibilitychange");
    await b.pass(1);
    expect(held(e)).toEqual(["core"]);
  });
});

describe("a sound that waits for its part", () => {
  const gate = () => { let open!: () => void; const p = new Promise<void>((r) => (open = r)); return { p, open }; };
  const since = (from: number): Node[] => b.nodes.slice(from).filter((n) => n.kind === "source");
  /** in a game whose part `name` has not been decoded yet */
  async function without(name: Pack, place: string, on: Parameters<Bench["start"]>[0] = { lbMusicOff: "1" }) {
    const e = await b.start(on), g = gate();
    b.holds = { [name]: g.p };
    e.need(place, false);
    await b.settle();
    return { e, from: b.nodes.length, come: async (after = 0) => { b.t += after; g.open(); await b.settle(); } };
  }

  it("other parts that come meanwhile do not make it any younger", async () => {
    const e = await b.start({ lbMusicOff: "1" }), g = { spin: gate(), show: gate(), prize: gate() };
    b.holds = Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.p]));
    e.need("reels", false);
    await b.settle();
    const from = b.nodes.length;
    e.play("award0");
    for (const k of ["spin", "show", "prize"] as const) {
      b.t += 0.25;
      g[k].open();
      await b.settle();
    }
    expect(since(from)).toEqual([]);
  });
  it.each([["both times before it comes", 0.6, 0.1], ["and it comes between them", 0.3, 0]])("a win told twice is heard once, %s, and goes with its window", async (_, first, then) => {
    const { e, from, come } = await without("prize", "wheel");
    e.show("win3", 3);
    if (then) b.t += first;
    else {
      await come(first);
      b.t += 0.3;
    }
    e.show("win3", 2.4);
    if (then) await come(then);
    expect(since(from)).toHaveLength(1);
    b.t += 2.8;
    e.endShow(false);
    expect(since(from)[0].end).toBeLessThan(b.t + 0.5);
  });
  it("an award is told as ever: the rest gives way, and it goes when it is cleared", async () => {
    const { e, from, come } = await without("prize", "reels", {});
    const inner = e as unknown as { flourish: { name: string } | null; mix: { focus(at: number, len?: number): void } }, focus = vi.spyOn(inner.mix, "focus");
    e.award(500, 3, 0, false);
    await come(0.1);
    expect(inner.flourish?.name).toBe("award4");
    expect(focus.mock.lastCall![1]).toBeGreaterThan(1);
    e.clearAward();
    expect(since(from).filter((n) => !n.loop && n.end > b.t + 0.5 && n.buffer?.file.startsWith("prize"))).toEqual([]);
  });
  it("one cleared before it came is not heard", async () => {
    const { e, from, come } = await without("prize", "reels", {});
    e.award(500, 3, 0, false);
    e.clearAward();
    await come(0.1);
    expect(since(from).filter((n) => n.buffer?.file.startsWith("prize"))).toEqual([]);
  });
  it("a hurried show takes it along", async () => {
    const { e, from, come } = await without("prize", "wheel");
    const asked = b.t;
    e.play("win2", 2);
    e.hurry(4);
    await come(0.1);
    const [n] = since(from), blow = n.at + places.win2[2] - (n.offset - (places.win2[3] - 0.05));
    expect(blow - asked).toBeGreaterThan(0.3);
    expect(blow - asked).toBeLessThan(0.7);
  });
  it.each([true, false])("a late stop survives a flood of clicks, stop first %s", async (first) => {
    const { e, from, come } = await without("wheel", "wheel");
    if (first) e.play("stop");
    for (let i = 0; i < 20; i++) e.play("tongue0");
    if (!first) e.play("stop");
    await come(0.1);
    expect(since(from)).toHaveLength(2);
    expect(since(from).some((n) => n.length > places.stop[1] * 0.9)).toBe(true);
  });
  it("an on-time stop keeps its entire attack even far into the session", async () => {
    const e = await b.start();
    e.need("wheel", false);
    await b.settle();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    b.t = 1800;
    const from = b.nodes.length;
    e.play("stop", 1);
    const [src] = since(from);
    expect(src.length).toBe(places.stop[1]);
    expect(src.to[0].gain.log[1][2]).toBeCloseTo(src.at + K.boundary, 8);
  });
  it("a stop can replace an ordinary pending sound even when every slot is taken", async () => {
    const { e, from, come } = await without("wheel", "wheel");
    for (let i = 0; i < K.voices; i++) e.play("launch", 1);
    e.play("stop", 1);
    await come(0.1);
    expect(since(from)).toHaveLength(K.voices);
    expect(since(from).filter((n) => n.length === places.stop[1])).toHaveLength(1);
  });
  it("of a row of clicks that has passed only the last is heard", async () => {
    const { e, from, come } = await without("wheel", "wheel");
    for (let i = 0; i < 12; i++) {
      e.play((["tongue0", "tongue2", "tongue3", "tongue4"] as const)[i % 4], 0, 0.5);
      b.t += 0.02;
    }
    await come();
    expect(since(from)).toHaveLength(1);
  });
  it("dead ones do not keep a new one out", async () => {
    const { e, from, come } = await without("reels", "reels");
    for (let i = 0; i < 40; i++) e.play("gem2");
    b.t += 1;
    e.play("slam");
    e.play("gem3");
    await come(0.1);
    expect(since(from)).toHaveLength(2);
  });
});

describe("the joins of the music", () => {
  // Found by the audit of 2026-12-26: a source snaps to a sample, its gain's first event may fall on the next one.
  it("a piece is silent before its rise is due, and every tune begins on a whole sample", async () => {
    await b.start({ lbSoundOff: "1" });
    // (the clock of a real card: never on a round number of seconds)
    b.t += 0.0123;
    await b.pass(900);
    const pieces = b.nodes.filter((n) => n.kind === "source" && !n.loop), firsts = pieces.filter((n) => !n.to[0]?.gain.log.length || !n.offset);
    expect(pieces.length).toBeGreaterThan(80);
    expect(firsts.length).toBeGreaterThan(2);
    for (const n of pieces) expect(Math.abs(n.at * 44100 - Math.round(n.at * 44100))).toBeLessThan(1e-4);
    const rises = b.nodes.filter((n) => n.kind === "gain" && n.gain.log[0]?.[0] === "set" && n.gain.log[0][1] === 0);
    expect(rises.length).toBeGreaterThan(80);
    for (const n of rises) expect(n.gain.value).toBe(0);
  });
});

describe("what the network and the phone do", () => {
  const net = async (answer: (url: string, stop: AbortSignal) => Promise<unknown>) => {
    await b.start({ lbMusicOff: "1", lbSoundOff: "1" });
    b.opus = "maybe";
    vi.resetModules();
    const asked: string[] = [];
    vi.stubGlobal("fetch", (url: string, o: { signal: AbortSignal }) => (asked.push(url), answer(url, o.signal)));
    return { asked, load: (await import("../../src/audio/files")).load };
  };
  const cut = (stop: AbortSignal) => new Promise<never>((_, no) => stop.addEventListener("abort", () => no(Object.assign(new Error("cut"), { name: "AbortError" }))));

  it("a slow file is waited for as long as it goes on coming, and comes whole", async () => {
    let left = 9;
    const { asked, load } = await net(async () => ({ ok: true, body: { getReader: () => ({ read: () => new Promise((r) => void setTimeout(() => r(left-- ? { value: new Uint8Array([left, 7]) } : { done: true }), K.patience * 0.8)) }) } }));
    const got = load(["a.ogg", "a.m4a"], async (d) => [...new Uint8Array(d)]);
    await b.pass((K.patience / 1000) * 9, K.patience / 5000);
    expect(await got).toEqual([8, 7, 7, 7, 6, 7, 5, 7, 4, 7, 3, 7, 2, 7, 1, 7, 0, 7]);
    expect(asked).toEqual(["a.ogg"]);
  });
  it("one that has stopped coming is given up, and the bigger file is not begun", async () => {
    const { asked, load } = await net((_, stop) => cut(stop));
    const got = load(["a.ogg", "a.m4a"], async () => 1).catch((e: Error) => e.name);
    await b.pass(K.patience / 1000 + 1);
    expect(await got).toBe("AbortError");
    expect(asked).toEqual(["a.ogg"]);
  });
  it("Opus is given up only by a phone that never could play it", async () => {
    const { asked, load } = await net(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
    const bad = async (_: ArrayBuffer, aac: boolean): Promise<string> => { if (!aac) throw new Error("bad"); return "aac"; };
    await load(["a.ogg", "a.m4a"], async () => 1);
    expect(await load(["b.ogg", "b.m4a"], bad)).toBe("aac");
    await load(["c.ogg", "c.m4a"], async () => 1);
    expect(asked).toEqual(["a.ogg", "b.ogg", "b.m4a", "c.ogg"]);
  });
  it("a finger on a sound that stands does not hold back its restart", async () => {
    await b.start();
    await b.pass(3);
    b.stuck = true;
    await b.pass(1);
    const n = b.suspended;
    for (let i = 0; i < 6; i++) {
      for (const fn of b.heard.pointerup) fn({ type: "pointerup" });
      await b.pass(1);
    }
    expect(b.suspended).toBeGreaterThan(n);
  });
  it("a tune whose last piece came after its end is let go", async () => {
    const e = await b.start({ lbSoundOff: "1" });
    const tune = tunes(e).tune!, last = Math.ceil(told[tune.track.name].seconds / SEG) - 1;
    while (tune.given < last) await b.pass(1);
    let open!: () => void;
    b.holds = { [tune.track.name]: new Promise<void>((r) => (open = r)) };
    while (b.t < tune.ends + 1) await b.pass(1);
    open();
    await b.settle();
    await b.pass(2);
    expect(tunes(e).leaving).toBeNull();
    expect(tune.gain.links).toBe(0);
  });
});
