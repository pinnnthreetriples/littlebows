// The wheel's clicks: one for each peg, at the moment it meets the pointer, however uneven the frames are.
import { afterEach, describe, expect, it, vi } from "vitest";
import { rank } from "../../src/audio/mix";
import parts from "../../src/audio/parts.json";
import places from "../../src/audio/places.json";
import tunes from "../../src/audio/tunes.json";
import type { Engine } from "../../src/audio/engine";
import { makeSpin, meets, pegAt } from "../../src/audio/wheel";
import { spinLook } from "../../src/design/parts/spin";
import { wheelLook } from "../../src/design/parts/wheel";
import { mixer, playback as soundLook } from "../../src/design/parts/audioGraph";

const N = 10, STEP = (Math.PI * 2) / N, LATENCY = 0.05;
/** slower than SLOW (rad/s) a peg bends the pointer and lets it go BENDS of a sector later: the click is heard then */
const { k14: BENDS, k15: SLOW } = wheelLook.draw.update;

/** Plays the wheel along `theta(t)` in frames of `frame()` s and gives the moments (s) its clicks are heard. */
function clicks(theta: (t: number) => number, seconds: number, frame: () => number): number[] {
  const S = { theta: theta(0), omega: 0, energy: 0 }, heard: number[] = [];
  let t = 0;
  const E = {
    latency: LATENCY,
    wind: () => ({ set: () => {}, stop: () => {} }),
    under: () => {},
    play: (name: string, hitIn: number) => void (/^tongue/.test(name) && heard.push(t + Math.max(hitIn, LATENCY))),
  } as unknown as Engine;
  const spin = makeSpin(E, S, N, (s) => theta(t + s));
  while (t < seconds) {
    const d = frame();
    t += d;
    S.omega = (theta(t) - S.theta) / d;
    S.theta = theta(t);
    spin.step(d);
  }
  return heard;
}

/** The moments the pointer is let go, found on a fine grid: by a fast wheel at the peg itself, by a slow one a little after it. */
function releases(theta: (t: number) => number, seconds: number): number[] {
  const out: number[] = [], fine = 1e-4;
  let passed = pegAt(theta(0), STEP);
  for (let t = 0; t < seconds; t += fine) {
    const slow = theta(t + fine) - theta(t) <= SLOW * fine;
    if (pegAt(theta(t + fine) - (slow ? BENDS * STEP : 0), STEP) <= passed) continue;
    passed++;
    out.push(t + fine);
  }
  return out;
}

describe("the wheel's clicks", () => {
  // from full speed down to a stop 0.52 of a sector past a divider, as a near miss does
  // (it stands for a moment first: a click cannot be heard sooner than the phone needs to play it)
  const slowing = (t: number): number => 20.52 * STEP * (1 - (1 - Math.min(1, Math.max(0, t - 0.2) / 5.5)) ** 3);

  it.each([["even frames", () => 1 / 60], ["a slow phone", () => 1 / 30], ["uneven frames", vi.fn(() => 0.01 + Math.random() * 0.05)]])("%s: every peg once and in time", (_, frame) => {
    const want = releases(slowing, 6), got = clicks(slowing, 6, frame);
    expect(got).toHaveLength(want.length);
    // (the one peg met as the wheel becomes slow may be taken either way)
    const late = got.filter((g, i) => Math.abs(g - want[i]) > 0.003);
    expect(late.length).toBeLessThanOrEqual(1);
  });
  it("keeps the same divider count through fifty slowdowns", () => {
    const expected = releases(slowing, 6).length;
    for (let i = 0; i < 50; i++) {
      expect(clicks(slowing, 6, () => 1 / (24 + i))).toHaveLength(expected);
    }
  });
  it("clicks once more when the wheel falls back over a divider", () => {
    const back = (t: number): number => (0.52 - 0.42 * Math.min(1, Math.max(0, t - 0.4) / 0.5)) * STEP;
    expect(clicks(back, 1.2, () => 1 / 60)).toHaveLength(1);
  });
  it("a guess that comes out short does not click back", () => {
    let t = 0;
    const heard: string[] = [], S = { theta: 0.49 * STEP, omega: 1, energy: 0 };
    const E = { latency: 0.05, wind: () => ({ set: () => {}, stop: () => {} }), under: () => {}, play: (n: string) => void heard.push(n) } as unknown as Engine;
    const spin = makeSpin(E, S, N, (s) => S.theta + (t ? 0.01 : 1) * s);
    spin.step(0.016);
    t = 1;
    spin.step(0.016);
    expect(heard).toHaveLength(1);
  });
  it("clicks with the pointer that trembles on a border, evenly, and not after it", () => {
    let t = 0;
    const heard: number[] = [], S = { theta: 0.3 * STEP, omega: 0, energy: 0 };
    const E = { latency: LATENCY, wind: () => ({ set: () => {}, stop: () => {} }), under: () => {}, play: (_: string, hitIn: number) => void heard.push(t + hitIn) } as unknown as Engine;
    const spin = makeSpin(E, S, N, () => S.theta), { first, clicks: count } = soundLook.wheel.near, shake = (Math.PI * 2) / wheelLook.draw.update.k9;
    spin.slowing(3, 1);
    for (; t < 2.4; t += 1 / 60) spin.step(1 / 60);
    expect(heard).toHaveLength(count);
    heard.forEach((h, i) => expect(Math.abs(h - (1 + first + i * shake))).toBeLessThan(0.02));
    expect(first + (count - 1) * shake).toBeLessThan(spinLook.decay.nearHold);
  });
  it("keeps the wheel release after the stop even when the light is already on", () => {
    const play = vi.fn(), earliest = 0.12;
    const E = { earliest, wind: () => ({}), play } as unknown as Engine;
    const spin = makeSpin(E, { theta: 0, omega: 0, energy: 0 }, N, () => 0);
    for (const delay of [0, 0.3]) {
      spin.stands(delay);
      expect(play).toHaveBeenCalledWith("latch2", Math.max(earliest, delay) + mixer.wheel.release, mixer.wheel.final);
    }
  });
  it("finds the moment on both ways", () => {
    expect(meets((s) => s * 2, 0.1, 0.12)).toBeCloseTo(0.05, 3);
    expect(meets((s) => -s * 2, -0.1, 0.12)).toBeCloseTo(0.05, 3);
  });
});

describe("on a sound card", () => {
  const TUNE = new RegExp(Object.keys(tunes).join("|"));
  /** an engine on a card that only writes down what was started and stopped */
  async function engine() {
    const card = { t: 1, rest: 0, targets: [] as number[], ramps: [] as number[], look: () => {}, srcs: [] as { started: number; offset?: number; stopped: number | null; buffer?: { duration: number; tune: boolean } }[] };
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime(value: number) { if (value) card.ramps.push(value); }, setTargetAtTime(_value: number, _at: number, time: number) { card.targets.push(time); }, cancelScheduledValues() {}, setValueCurveAtTime() {} });
    const node = () => ({ disconnect() {}, gain: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect: <T>(to: T): T => to });
    class Card {
      sampleRate = 48000;
      state = "running"; outputLatency = LATENCY; baseLatency = 0;
      suspend = async () => {}; resume = async () => {};
      get currentTime() { return card.t; }
      createBiquadFilter = () => ({ ...node(), frequency: param() });
      createGain = node; createDynamicsCompressor = node; createWaveShaper = node;
      createBufferSource() {
        const s = { ...node(), playbackRate: param(), started: 0, stopped: null as number | null, offset: undefined as number | undefined, start(at: number, offset?: number) { s.started = at; s.offset = offset; }, stop(at: number) { s.stopped = at; } };
        card.srcs.push(s);
        return s;
      }
      // (the effects' files are given empty, the tunes' are not)
      decodeAudioData = async (data: ArrayBuffer) => ({ sampleRate: 1, getChannelData: () => [1], duration: 60, tune: data.byteLength > 0 });
    }
    vi.stubGlobal("performance", { now: () => (card.t + card.rest) * 1000 });
    vi.stubGlobal("document", { hidden: false, addEventListener() {}, createElement: () => ({ canPlayType: () => "" }) });
    vi.stubGlobal("window", {});
    vi.stubGlobal("addEventListener", () => undefined);
    vi.stubGlobal("navigator", { userActivation: { hasBeenActive: true } });
    vi.stubGlobal("AudioContext", Card);
    vi.stubGlobal("OfflineAudioContext", Card);
    vi.stubGlobal("fetch", async (url: string) => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(TUNE.test(url) ? 4e6 : 0) }));
    vi.stubGlobal("setInterval", (look: () => void) => ((card.look = look), 0));
    vi.resetModules();
    const e = (await import("../../src/audio/engine")).startEngine()!;
    // every part of the effects is here, as if the player had just been everywhere
    for (const where of ["sapper", "reels", "room"]) e.need(where, false);
    const { open } = (e as unknown as { bank: { open: Map<string, unknown> } }).bank;
    await vi.waitFor(() => expect(open.size).toBe(Object.keys(parts).length));
    e.need("home", false); // End the warmup in the lobby so the card follows the natural playlist.
    await vi.waitFor(() => expect(card.srcs.some((s) => s.buffer?.tune)).toBe(true));
    await vi.waitFor(() => expect(e.play("tap")).not.toBeNull());
    return { e, card };
  }
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the fast mute envelope when the motor stops immediately after mute", async () => {
    const { e, card } = await engine();
    const motor = e.wind("motor");
    motor.set(1, 1, 1200, 0);
    e.turn("effects", false);
    motor.stop();
    expect(card.targets.at(-1)).toBe(soundLook.edge);
  });

  it("counts time away even while the audio clock is frozen", async () => {
    const { e, card } = await engine();
    for (let i = 0; i < mixer.fatigue.spins; i++) e.reels().stop();
    expect(e.play("tap")!.level).toBeLessThan(1);
    expect(e.play("glow")).toBeTruthy();
    e.award(1, 0, 0, true);
    card.rest = 300;
    expect(e.play("tap")!.level).toBeCloseTo(1);
    expect(e.play("glow")).toBeTruthy();
    const n = card.srcs.length;
    e.award(1, 0, 0, true);
    expect(card.srcs).toHaveLength(n + 1);
  });

  it("keeps the reserve closed to every UI take", async () => {
    const { e } = await engine();
    for (let i = 0; i < soundLook.voices; i++) e.play("soft0");
    for (const name of ["soft3", "velvet2", "card1"] as const) expect(e.play(name)).toBeNull();
  });

  it("reschedules each impact once without repeating fatigue or pitch variation", async () => {
    const { e, card } = await engine();
    const tick = e.play("count", e.latency + 0.06)!;
    const gem = e.play("gem1", 0.5)!;
    const hat = e.play("hat", 0.6)!;
    expect(e.play("count", e.latency + 0.3)).toBeTruthy();
    expect(e.play("count", e.latency + 0.061)).toBeNull();
    card.ramps.length = 0;
    const n = card.srcs.length;
    e.hurry(1.5);
    expect(card.srcs).toHaveLength(n + 4);
    expect(tick.src).toMatchObject({ stopped: card.t });
    expect(card.srcs[n + 2]).toMatchObject({ playbackRate: { value: hat.rate } });
    expect(card.ramps[1]).toBe(gem.level);
  });

  it("starts muted reels only on demand and releases all five layers", async () => {
    const { e, card } = await engine();
    e.turn("effects", false);
    const n = card.srcs.length, reels = e.reels();
    reels.set(1, 1, 3000, 0);
    expect(card.srcs).toHaveLength(n);
    e.turn("effects", true);
    e.turn("effects", true);
    expect(card.srcs).toHaveLength(n + 5);
    reels.stop();
    expect(card.srcs.slice(n).every(s => s.stopped !== null)).toBe(true);
  });

  it("mute during rotation retires every layer, rapid unmute cannot double the motor", async () => {
    const { e, card } = await engine();
    const n = card.srcs.length, bed = e.reels();
    bed.set(1, 1, 1200, 0);
    e.turn("effects", false);
    e.turn("effects", true);
    expect(card.srcs).toHaveLength(n + 5);
    for (const source of card.srcs.slice(n)) {
      expect(source.stopped).not.toBeNull();
      (source as unknown as { onended(): void }).onended();
    }
    expect(card.srcs).toHaveLength(n + 10);
    bed.stop();
    expect(card.srcs.slice(n).every(s => s.stopped !== null)).toBe(true);
  });

  it("softens sustained runs, recovers after rest and keeps rare wins during auto", async () => {
    const { e, card } = await engine();
    const first = e.play("gem0")!.level;
    for (let i = 0; i < 100; i++) {
      const bed = e.reels();
      bed.set(1, 1, 1200, 0);
      bed.stop();
      card.t += 3;
    }
    expect(card.srcs.filter(s => s.stopped !== null)).toHaveLength(500);
    expect(e.play("gem0")!.level).toBeLessThan(first);
    e.award(1, 0, 0, true);
    card.t += 0.2;
    e.award(500, 0, 0, true);
    expect(card.srcs.at(-1)?.offset).toBeCloseTo(places.award4[3] - 0.05);
    card.t += 200;
    expect(e.play("gem0")!.level).toBeCloseTo(first);
  });

  it("a full card yields a quiet peg to an error, and counts do not pile up", async () => {
    const { e, card } = await engine();
    const quiet = e.play("tongue1", 0, 0.01)!;
    for (let i = 0; i < soundLook.voices; i++) e.play("tongue0");
    for (let i = 0; i < soundLook.reserve; i++) e.play("brake");
    expect(e.play("deny")).not.toBeNull();
    expect(quiet.src).toMatchObject({ stopped: card.t });
    card.t += 2;
    for (const source of card.srcs) if (source.offset !== undefined) (source as unknown as { onended(): void }).onended();
    expect(e.play("count")).not.toBeNull();
    expect(e.play("count")).toBeNull();
  });

  it("restarting cuts short the old coast, even when the previous scene is gone", async () => {
    const { e, card } = await engine();
    const first = e.reels();
    first.stop();
    const motor = card.srcs.at(-1)!;
    const coast = motor.stopped!;
    card.t += 0.04;
    const second = e.reels();
    expect(motor.stopped).toBeLessThan(coast);
    first.stop();
    expect(card.srcs.at(-1)!.stopped).toBeNull();
    second.stop();
  });

  it("profile switches survive denied storage in the open session", async () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("blocked"); }, removeItem() {} });
    const { soundOn, turnSound } = await import("../../src/core/sound");
    for (const part of ["music", "effects"] as const) {
      turnSound(part, false);
      expect(soundOn(part)).toBe(false);
      turnSound(part, true);
      expect(soundOn(part)).toBe(true);
    }
  });

  it("reserves long musical tails for the largest prizes", () => {
    expect([1, 9, 10, 49, 50, 99, 100, 499, 500].map(n => rank(n, 0))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4]);
    expect(rank(0, 2)).toBe(2);
    expect(rank(0, 2, 10)).toBe(4);
  });

  it.each(["music", "effects"] as const)("the %s switch also cancels a hurried fanfare", async part => {
    const { e, card } = await engine();
    e.award(50, 0, 0, false);
    expect(card.srcs.at(-1)?.offset).toBeCloseTo(places.award2[3] - 0.05);
    e.hurry(2);
    const near = card.srcs.at(-1)!;
    expect(near.stopped).toBeNull();
    e.turn(part, false);
    expect(near.stopped).not.toBeNull();
    const n = card.srcs.length;
    e.award(500, 0, 0, false);
    expect(card.srcs).toHaveLength(n);
  });

  it("keeps rapid rewards short and avoids consecutive identical taps across 20 simulated minutes", async () => {
    const { e, card } = await engine();
    let last = "";
    for (let round = 0; round < 240; round++) {
      const n = card.srcs.length;
      const tap = e.play("soft0")!;
      expect(tap.name).not.toBe(last);
      last = tap.name;
      e.award(50, 0, 0, true);
      card.t += 0.5;
      e.award(50, 0, 0, true);
      expect(card.srcs).toHaveLength(n + 2);
      expect(card.srcs.at(-1)?.offset).toBeCloseTo(places.award0[3] - 0.05);
      card.t += 4.5;
      for (const source of card.srcs.slice(n)) (source as unknown as { onended(): void }).onended();
    }
  });

  it("closed: the blows still to come are not heard, what has struck and the tap that closed it ring out", async () => {
    const { e, card } = await engine();
    const struck = e.play("take", 0.2)!, coming = e.play("crown", 0.6)!;
    card.t += 0.3;
    const tap = e.play("tap")!;
    e.endShow(false);
    const stopped = (v: typeof tap) => (v.src as unknown as { stopped: number | null }).stopped;
    expect([stopped(struck), stopped(tap)]).toEqual([null, null]);
    expect(stopped(coming)).toBeLessThan(coming.hitAt);
  });
  it("hurried: a blow still to come is told again so much sooner, once", async () => {
    const { e, card } = await engine();
    e.play("reveal", 0.65);
    const n = card.srcs.length;
    e.hurry(2);
    expect(card.srcs.length).toBe(n + 1);
    expect(card.srcs[n - 1].stopped).not.toBeNull();
  });
  it("a cancelled attack scheduled just ahead cannot bleed through a fade", async () => {
    const { e, card } = await engine();
    const v = e.play("tap", e.latency + 0.06)!;
    expect(v.when).toBeGreaterThan(card.t);
    e.endShow(false);
    expect(card.srcs[card.srcs.length - 1].stopped).toBe(card.t);
  });
  it("pegs cannot crowd out a stop, a payout and an error", async () => {
    const { e } = await engine();
    for (let n = 0; n < soundLook.voices; n++) e.play("tongue0");
    expect(e.play("count")).toBeNull();
    expect(e.play("stop")).not.toBeNull();
    expect(e.play("crown")).not.toBeNull();
    expect(e.play("deny")).not.toBeNull();
    expect(e.play("win1")).toBeNull();
  });
  it("speed changes the pre-roll but never the phone's latency", async () => {
    const { e } = await engine();
    expect(e.lead("reveal", 2)).toBeCloseTo(places.reveal[2] / 2 + soundLook.latency.most + soundLook.limiter.looks);
  });
  /** the tune that plays, and the moments pass for it as they do in the game: a look a second */
  const playing = (e: Engine) => (e as unknown as { tunes: { tune: { at: number; ends: number; track: unknown } } }).tunes.tune;
  async function pass(card: { t: number; look(): void }, until: number): Promise<void> {
    while (card.t < until) {
      card.t = Math.min(until, card.t + 1);
      card.look();
      await new Promise((r) => setTimeout(r));
    }
  }
  it("a stalled download reuses the current recording exactly once at the planned join", async () => {
    const { e, card } = await engine(), M = soundLook.music;
    const was = playing(e), due = was.ends - M.over;
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    await pass(card, due - M.sure + 0.5);
    const n = card.srcs.length;
    await pass(card, due - M.fallback - 0.1);
    expect(card.srcs).toHaveLength(n);
    card.t = due - M.fallback / 2;
    card.look();
    card.look();
    expect(card.srcs).toHaveLength(n + 1);
    const again = playing(e);
    expect(again).not.toBe(was);
    expect(again.track).toBe(was.track);
    expect(card.srcs[n].started).toBeCloseTo(due);
    e.turn("music", false);
    expect(card.srcs[n - 1].stopped).not.toBeNull();
    expect(card.srcs[n].stopped).not.toBeNull();
    card.t += 60;
    card.look();
    expect(card.srcs).toHaveLength(n + 1);
  });
  it("a muted effects bus cannot enqueue a tap for later", async () => {
    const { e } = await engine();
    e.turn("effects", false);
    expect(e.play("tap")).toBeNull();
    e.turn("effects", true);
    expect(e.play("tap")).not.toBeNull();
  });
  it("the next tune is given to the phone ahead and comes in as the one before comes to its rest; that one is not cut", async () => {
    const { e, card } = await engine(), M = soundLook.music, first = playing(e);
    expect(first.at).toBeGreaterThanOrEqual(1);
    const due = first.ends - M.over;
    await pass(card, due - M.sure - 0.1);
    const had = card.srcs.length;
    expect(playing(e)).toBe(first);
    card.t = due - M.sure + 0.5;
    card.look();
    expect(card.srcs).toHaveLength(had + 1);
    expect(playing(e).track).not.toBe(first.track);
    expect(card.srcs[had].started).toBe(Math.round(due * 48000) / 48000);
    expect(card.srcs.filter((s) => s.buffer?.tune).every((s) => s.stopped === null)).toBe(true);
  });
});

describe("the music", () => {
  it("steps back under a show and never goes, and no step is quick", () => {
    expect(Math.min(...Object.values(soundLook.music.under))).toBeGreaterThanOrEqual(0.5);
    expect(Math.min(...Object.values(soundLook.music.move))).toBeGreaterThanOrEqual(0.3);
  });
});

describe("the effects", () => {
  it("short ones have their blow in the first 20 ms", () => {
    const short = ["tongue0", "tongue1", "tongue2", "tap", "press", "tap0", "tap1", "tap2", "stage1", "stage2", "take", "count", "slam"] as const;
    for (const name of short) expect(places[name][2], name).toBeLessThanOrEqual(0.02);
  });
  it("the bigger the win, the longer its sound: a small win, a big one, the jackpot", () => {
    const { win1, win2, win3 } = places;
    expect(win1[1]).toBeLessThan(win2[1]);
    expect(win2[1]).toBeLessThan(win3[1]);
  });
  it("the hold before a near miss's end is longer than the look ahead", () => {
    expect(spinLook.decay.nearHold).toBeGreaterThan(soundLook.latency.most + soundLook.wheel.peg.ahead);
  });
});
