// What plays: one AudioContext, one file with all the effects, the tunes one after another. Levels and times: design/parts/audioGraph.ts;
// how the files are made: tools/build-sound.py; whose music it is: docs/SOUND.md.
//  - The context is made at the first touch (no browser plays before one) and sleeps while the page is not seen.
//  - The effects are decoded before that touch, so that the touch itself is heard; what is asked while the context wakes is played as it has.
//  - `play(name, hitIn)` puts the sound's BLOW `hitIn` s from now, less what the phone needs to be heard (`latency`): what is known ahead
//    is asked for ahead. Asked for too late, the sound starts nearer to its blow, never after it.
//  - A decoded tune takes about 33 MB: two at most are held, and only while one changes into the other.
//  - Nothing that is heard long (the music, the wind, all of it as the page is left) is cut: it goes and comes over a time of its own.
import { prizeLevel, soundOn, type Part } from "../core/sound";
import { on as tgOn } from "../core/telegram";
import { grade, type Prize } from "../design/catalog";
import { winLook } from "../design/parts/win";
import { mixer, playback as K } from "../design/parts/audioGraph";
import { reelMix } from "../design/parts/reelsSound";
import { studio } from "../design/parts/studio";
import { soundLook } from "../design/parts/sound";
import { awards, Mix, rank, type Award, type Bed } from "./mix";
import places from "./places.json";
import { makeSpin, type SpinSound, type SpinState } from "./wheel";
import effectsOgg from "./files/effects.ogg?url";
import effectsM4a from "./files/effects.m4a?url";
import blackWaltzOgg from "./files/black-waltz.ogg?url";
import blackWaltzM4a from "./files/black-waltz.m4a?url";
import showMustBeGoOgg from "./files/show-must-be-go.ogg?url";
import showMustBeGoM4a from "./files/show-must-be-go.m4a?url";
import oneEyedMaestroOgg from "./files/one-eyed-maestro.ogg?url";
import oneEyedMaestroM4a from "./files/one-eyed-maestro.m4a?url";
import magicEscapeRoomOgg from "./files/magic-escape-room.ogg?url";
import magicEscapeRoomM4a from "./files/magic-escape-room.m4a?url";
import snowQueenOgg from "./files/snow-queen.ogg?url";
import snowQueenM4a from "./files/snow-queen.m4a?url";
import carnivaleIntrigueOgg from "./files/carnivale-intrigue.ogg?url";
import carnivaleIntrigueM4a from "./files/carnivale-intrigue.m4a?url";

/** the same sound as Opus and, for what cannot decode it (iPhones before iOS 18.4), as AAC */
type File = readonly [ogg: string, m4a: string];
export type Sfx = Exclude<keyof typeof places, Bed>;
export type MusicUnder = keyof typeof K.music.under;
const EFFECTS: File = [effectsOgg, effectsM4a];
interface Track { file: File; trim?: number; held?: boolean }
const TUNES: readonly Track[] = [
  { file: [blackWaltzOgg, blackWaltzM4a] },
  { file: [showMustBeGoOgg, showMustBeGoM4a] },
  { file: [oneEyedMaestroOgg, oneEyedMaestroM4a] },
  { file: [magicEscapeRoomOgg, magicEscapeRoomM4a], trim: K.music.magicGain },
  { file: [snowQueenOgg, snowQueenM4a] },
  { file: [carnivaleIntrigueOgg, carnivaleIntrigueM4a], held: true },
];
/** where tools/build-sound.py puts the mark a file of effects starts with, s; how loud a sample of it is at least */
const MARK = 0.05, MARK_LEVEL = 0.3; // not-look: written by tools/build-sound.py
const LOOK_MS = 1000, RATE = 48000; // not-look: how often the tunes are looked at; the files' own rate
const WHOLE = 0.5; // not-look: the ends of the curve everything goes through are twice the full scale
const OGG = !!document.createElement("audio").canPlayType('audio/ogg; codecs="opus"');

interface Voice { end: number; when: number; src: AudioBufferSourceNode; gain: GainNode; hitAt: number; name: Sfx; level: number; rate: number; side: number }
export interface Wind { set(level: number, rate: number, bright: number, turn: number): void; stop(): void }

async function bytes(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`sound ${r.status}`);
  return r.arrayBuffer();
}

/** The last thing before the phone: under `from` as it was, over it rounded off, so that no blow is cut flat (as deep as the signal
 *  gets: twice the full scale). */
function rounded(): Float32Array<ArrayBuffer> {
  const { from, to } = K.peaks, n = 2049, c = new Float32Array(n); // not-look: steps of the curve
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 4 - 2, a = Math.abs(x);
    c[i] = a < from ? x : Math.sign(x) * (from + (to - from) * Math.tanh((a - from) / (to - from)));
  }
  return c;
}

interface Recording { track: Track; buffer: AudioBuffer }
interface Tune extends Recording { src: AudioBufferSourceNode; gain: GainNode; ends: number }

export class Engine {
  private ctx: AudioContext | null = null;
  private effects!: GainNode;
  private mix!: Mix;
  private flourish: Voice | null = null;
  private lastAward = -Infinity;
  private music!: GainNode;
  /** everything, right before the phone: it goes and comes softly as the page is left and come back to */
  private whole!: GainNode;
  /** the player's own switches, after everything else that moves the levels */
  private doors!: Record<Part, GainNode>;
  private on = { music: soundOn("music"), effects: soundOn("effects") };
  /** how loud the music is where the player is, while nothing happens */
  private place: MusicUnder = "rest";
  /** what it was asked for last */
  private what: MusicUnder = "rest";
  private sounds: AudioBuffer | null = null;
  private readingEffects = false;
  /** what did not come (no net, or a phone that cannot decode it): how many times in a row, and not asked for again before this, ms */
  private missed = { effects: 0, music: 0 };
  private notBefore = { effects: 0, music: 0 };
  /** asked for before the context is there or while it wakes up (the very first touch): the last one is played as it has */
  private early: { name: Sfx; level: number; rate: number; side: number; at: number } | null = null;
  /** where the file's own time 0 is in what the browser decoded */
  private zero = 0;
  private voices = new Set<Voice>();
  private lastSpin = -Infinity;
  private strain = 0;
  private lastGem = -Infinity;
  private lastGlow = -Infinity;
  private showing: Voice | null = null;
  /** asked for ahead of their blows: a show the player hurries takes them with it */
  private ahead = new Set<Voice>();
  private winds = new Set<{ retune(): void; mute(): void }>();
  /** A new rotation can overtake the previous bearing's natural decay. */
  private tails: Partial<Record<Bed, () => void>> = {};
  private order: number[] = [];
  private tune: Tune | null = null;
  /** the one before it, until it has rung out */
  private leaving: Tune | null = null;
  private next: Recording | null = null;
  private reading = false;
  private sleeping: ReturnType<typeof setTimeout> | 0 = 0;

  constructor() {
    // (the first tune with them: read only at the first touch, it came seconds after it)
    void this.readEffects().then(() => { if (!this.tune) void this.readTune(); });
    // a finger's press alone does not let a page sound: its lift does (a mouse's press does)
    const touched = (e: Event): void => {
      // (a key's press asks for nothing: what waits is of long ago)
      if (e.type === "keydown") this.early = null;
      // A late click or touchend must never renew an expired press.
      this.wake();
    };
    for (const ev of ["pointerup", "touchend", "click", "keydown"]) addEventListener(ev, touched, { capture: true, passive: true });
    addEventListener("pointerdown", (e) => {
      this.early = null; // what an earlier press asked for is not this one's
      if (e.pointerType === "mouse") this.wake();
    }, { capture: true, passive: true });
    const seen = (): void => (document.hidden ? this.sleep() : this.wake());
    document.addEventListener("visibilitychange", seen);
    addEventListener("pagehide", () => this.sleep());
    addEventListener("pageshow", () => { if (this.ctx) seen(); });
    tgOn("deactivated", () => this.sleep());
    tgOn("activated", seen);
    if (navigator.userActivation?.hasBeenActive) this.wake();
  }

  /** From the moment a sound is given to the phone to the moment it is heard, s. */
  get latency(): number {
    const c = this.ctx;
    if (!c) return 0;
    return K.limiter.looks + (c.outputLatency ? Math.min(K.latency.most, c.outputLatency + (c.baseLatency || 0)) : K.latency.unknown);
  }

  /** Earliest audible impact, including the rise of an immediate sound. */
  get earliest(): number { return this.latency + K.head; }

  private wake(): void {
    if (document.hidden) return;
    if (!this.ctx) return this.open();
    if (this.ctx.state !== "running") void this.ctx.resume().catch(() => undefined);
    if (!this.sleeping) return;
    clearTimeout(this.sleeping);
    this.sleeping = 0;
    this.whole.gain.setTargetAtTime(WHOLE, this.ctx.currentTime, K.wake / 3);
  }
  private sleep(): void {
    const c = this.ctx;
    this.early = null;
    if (!c || this.sleeping) return;
    this.clearAward();
    for (const stop of Object.values(this.tails)) stop();
    for (const v of this.voices) this.fade(v);
    this.whole.gain.setTargetAtTime(0, c.currentTime, K.sleep / 4);
    this.sleeping = setTimeout(() => void c.suspend().catch(() => undefined), K.sleep * 1000);
  }

  private flushEarly(): void {
    const e = this.early;
    if (!e || !this.sounds || this.ctx?.state !== "running") return;
    this.early = null;
    if (performance.now() - e.at < K.wakes) this.play(e.name, 0, e.level, e.rate, e.side);
  }

  private open(): void {
    const c = (this.ctx = new AudioContext());
    const L = K.limiter, limit = c.createDynamicsCompressor();
    for (const k of ["threshold", "knee", "ratio", "attack", "release"] as const) limit[k].value = L[k];
    // (a limiter lets a blow's first 2 ms through)
    const round = c.createWaveShaper();
    this.whole = c.createGain();
    this.whole.gain.value = WHOLE;
    round.curve = rounded();
    limit.connect(this.whole).connect(round).connect(c.destination);
    c.onstatechange = () => {
      if (c.state !== "running") return;
      this.turnTunes();
      this.flushEarly();
    };
    this.effects = c.createGain();
    this.effects.gain.value = K.effects;
    this.music = c.createGain();
    this.music.gain.value = K.music.under[this.what === "rest" ? this.place : this.what];
    this.doors = { effects: c.createGain(), music: c.createGain() };
    for (const part of ["effects", "music"] as const) {
      this.doors[part].gain.value = this.on[part] ? 1 : 0;
      this.doors[part].connect(limit);
    }
    this.effects.connect(this.doors.effects);
    this.mix = new Mix(c, this.effects, this.music, this.doors.music);
    void this.readTune();
    setInterval(() => {
      if (this.sleeping || document.hidden) return;
      this.turnTunes();
      // (no net when they were asked for)
      void this.readEffects();
    }, LOOK_MS);
  }

  /** (not by the context that plays: there is none before the first touch) */
  private async decode(f: File): Promise<AudioBuffer> {
    const c = this.ctx ?? new OfflineAudioContext(2, 1, RATE);
    try {
      if (OGG) return await c.decodeAudioData(await bytes(f[0]));
    } catch {
      // A missing Opus file and a decoder that rejects it both have an AAC alternative.
    }
    return c.decodeAudioData(await bytes(f[1]));
  }

  /** every next try comes twice as late: a phone that cannot play a file must not download it every second */
  private miss(part: Part, e: unknown): void {
    console.warn("sound:", part, e);
    this.notBefore[part] = performance.now() + Math.min(K.retryMax, K.again * 2 ** this.missed[part]++);
  }

  // ------------------------------------------------------------------ effects
  private async readEffects(): Promise<void> {
    if (this.sounds || this.readingEffects || performance.now() < this.notBefore.effects) return;
    this.readingEffects = true;
    try {
      const b = await this.decode(EFFECTS);
      const x = b.getChannelData(0);
      let i = 0;
      while (i < b.sampleRate && Math.abs(x[i]) < MARK_LEVEL) i++;
      this.zero = i < b.sampleRate ? i / b.sampleRate - MARK : 0;
      this.sounds = b;
      this.flushEarly();
      for (const w of this.winds) w.retune();
    } catch (e) {
      this.miss("effects", e);
    } finally {
      this.readingEffects = false;
    }
  }

  /** how long before its blow a sound of a show is asked for, s: its own rise and the slowest phone's delay */
  lead(name: Sfx, rate = 1): number {
    return places[name][2] / rate + K.latency.most + K.limiter.looks;
  }
  /** Keep the closest attacks, dropping quiet, nearly spent details first. */
  private admit(name: Sfx, now: number): boolean {
    const detail: readonly string[] = K.detail;
    if (detail.includes(name)) return this.voices.size < K.voices - K.reserve;
    if (this.voices.size < K.voices) return true;
    const critical: readonly string[] = mixer.critical;
    if (!critical.includes(name)) return false;
    let victim: Voice | undefined, cost = Infinity;
    for (const v of this.voices) {
      if (critical.includes(v.name) || v === this.flourish || v === this.showing) continue;
      const weight = detail.includes(v.name) ? 1 : mixer.priority;
      const value = weight * v.level * Math.max(0, v.end - now);
      if (value < cost) { cost = value; victim = v; }
    }
    if (!victim) return false;
    this.fade(victim, K.edge);
    return true;
  }

  private spinLoad(): number {
    const now = performance.now() / 1000, F = mixer.fatigue;
    this.strain = Math.min(1, this.strain * Math.exp(-Math.max(0, now - this.lastSpin - F.rest) / F.rest) + 1 / F.spins);
    this.lastSpin = now;
    return this.strain;
  }

  play(name: Sfx, hitIn = 0, level = 1, rate = 1, side = 0): Voice | null {
    const c = this.ctx, b = this.sounds;
    if (!this.on.effects || this.sleeping || document.hidden) return null;
    if (!c || !b || c.state !== "running") {
      if (!hitIn) this.early = { name, level, rate, side, at: performance.now() };
      return null;
    }
    // Rest and repeat intervals include time spent with the audio context suspended.
    const F = mixer.fatigue, t = performance.now() / 1000;
    if (name === "glow" && t - this.lastGlow < studio.room.interval) return null;
    if (!this.admit(name, c.currentTime)) return null;
    if (name === "glow") this.lastGlow = t;
    if (name.startsWith("gem")) {
      level *= 1 - F.pressure * Math.max(0, 1 - (t - this.lastGem) / F.rapid);
      this.lastGem = t;
    }
    if ((K.detail as readonly string[]).includes(name) || name.startsWith("gem")) {
      level *= 1 - this.strain * F.ease * Math.exp(-Math.max(0, t - this.lastSpin - F.rest) / F.rest);
    }
    name = this.mix.variation(name);
    // the same sound over and over: never quite the same
    const vary = (K.vary as Partial<Record<Sfx, number>>)[name];
    if (vary) rate *= 1 + (Math.random() * 2 - 1) * vary;
    return this.schedule(name, hitIn, level, rate, side);
  }

  /** A hurried voice already has its slot, take, pitch and fatigue adjustment. */
  private schedule(name: Sfx, hitIn: number, level: number, rate: number, side: number): Voice | null {
    const c = this.ctx!;
    const [at, len, hit] = places[name];
    const now = c.currentTime, hitAt = now + Math.max(K.head, hitIn - this.latency);
    if (name === "count") {
      for (const v of this.voices) {
        if (v.name === name && Math.abs(hitAt - v.hitAt) < mixer.fatigue.tick) return null;
      }
    }
    const when = Math.max(now, hitAt - hit / rate), skip = Math.max(0, hit - (hitAt - when) * rate);
    const src = c.createBufferSource(), gain = c.createGain();
    src.buffer = this.sounds;
    src.playbackRate.value = rate;
    // started inside the file, it must not click
    const end = when + (len - skip) / rate;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(level, when + (skip ? K.edge : K.boundary));
    gain.gain.setValueAtTime(level, end - K.boundary);
    gain.gain.linearRampToValueAtTime(0, end);
    src.connect(gain);
    const channel = this.mix.output(name);
    if (side && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = side;
      gain.connect(p).connect(channel);
    } else gain.connect(channel);
    const v: Voice = { end, when, src, gain, hitAt, name, level, rate, side };
    this.voices.add(v);
    if (hitIn - this.latency > K.head) this.ahead.add(v);
    src.onended = () => {
      src.onended = null;
      this.voices.delete(v);
      gain.disconnect();
      if (this.flourish === v) this.flourish = null;
      if (this.showing === v) this.showing = null;
      this.ahead.delete(v);
    };
    src.start(when, this.zero + at + skip, len - skip);
    return v;
  }
  private fade(v: Voice, duration: number = K.out): void {
    const c = this.ctx!;
    this.ahead.delete(v);
    if (!this.voices.delete(v)) return;
    // A source that has not started needs no fade. Cancelling its gain envelope
    // alone can briefly expose the default unity gain on a near-future attack.
    if (v.when >= c.currentTime) return v.src.stop(c.currentTime);
    v.gain.gain.cancelScheduledValues(c.currentTime);
    v.gain.gain.setTargetAtTime(0, c.currentTime, duration / 4);
    v.src.stop(c.currentTime + duration * 2);
  }
  /** Invoked by the visible reveal, never by the preloaded result or a loss. */
  award(stars: number, rarity: Award, videos: number, quick: boolean): void {
    const c = this.ctx, A = mixer.award;
    if (!this.on.music || !this.on.effects || !this.sounds || c?.state !== "running" || document.hidden || this.sleeping) return;
    const tier = rank(stars, rarity, videos);
    const now = performance.now() / 1000;
    if (quick && tier < 3 && now - this.lastAward < A.repeat * (1 + this.strain)) return;
    const name = awards[quick && tier < 3 ? 0 : tier];
    this.clearAward();
    const voice = this.play(name, this.latency + A.lead[tier], quick && tier < 3 ? A.quick : 1);
    if (!voice) return;
    this.flourish = voice;
    this.lastAward = now;
    this.mix.focus(c.currentTime, voice.end - c.currentTime);
  }
  clearAward(): void {
    if (!this.flourish) return;
    this.fade(this.flourish);
    this.flourish = null;
    this.mix.focus(this.ctx!.currentTime);
  }
  /** the bigger the prize, the longer and louder */
  win(p: Prize, wait: number): void {
    const tier = Math.max(winLook.draw.WinWindow.minTier, p.rarity);
    this.show(`win${tier === 3 ? 3 : tier === 2 ? 2 : 1}`, wait + grade[tier].charge + winLook.motion.land, prizeLevel(p, tier));
  }
  show(name: Sfx, hitIn: number, level = 1): void {
    this.under(name === "miss" ? "spin" : "show");
    const was = this.showing;
    if (was && this.ctx) {
      // the same show, told again now that its window is open: kept unless the window came late
      if (was.name === name && Math.abs(was.hitAt + this.latency - this.ctx.currentTime - hitIn) < soundLook.win.late) return;
      this.fade(was);
    }
    this.showing = this.play(name, hitIn, level);
  }
  /** The show goes on `speed` times faster: what is on its way jumps nearer to its blow. */
  hurry(speed: number): void {
    const c = this.ctx;
    if (!c || c.state !== "running" || this.sleeping || document.hidden || !this.on.effects) return;
    const now = c.currentTime, pending = [...this.ahead].filter(v => v.hitAt > now);
    for (const v of pending) this.fade(v);
    for (const v of pending) {
      const left = v.hitAt - now;
      const near = this.schedule(v.name, (left + this.latency) / speed, v.level, v.rate, v.side);
      if (v === this.showing) this.showing = near;
      if (v === this.flourish) {
        this.flourish = near;
        const t = this.ctx!.currentTime;
        this.mix.focus(t, near ? near.end - t : 0);
      }
    }
  }
  /** `again`: the next spin is on its way, the music must not come up for a moment before it */
  endShow(again: boolean): void {
    this.early = null;
    this.clearAward();
    if (this.showing) this.fade(this.showing);
    this.showing = null;
    // a blow still to come has nothing left on the screen to fall on; what has struck rings out
    for (const v of this.ahead) if (v.hitAt > this.ctx!.currentTime) this.fade(v);
    this.under("rest", again ? soundLook.win.again : 0);
  }

  spin(S: SpinState, n: number, ahead: (s: number) => number): SpinSound {
    this.clearAward();
    this.spinLoad();
    return makeSpin(this, S, n, ahead);
  }
  /** One controller for five layers. Different rates and lengths keep their beats from locking. */
  reels(): Wind {
    const strain = this.spinLoad();
    const air = this.wind("roll"), paper = this.wind("ribbon"), axle = this.wind("axle");
    const gear = this.wind("gear"), motor = this.wind("motor"), R = mixer.reels;
    return {
      set: (level, rate, bright) => {
        const rush = Math.min(1, rate / reelMix.roll.high), detail = level * (1 - strain * R.soften);
        const torque = 1 - R.relief * rush;
        air.set(detail * R.air * rush * rush, rate, bright, 0);
        paper.set(detail * R.ribbon * rush, rate * R.paperRate, Math.min(bright * 2, R.wide), 0);
        axle.set(level * R.axle * torque, rate * R.caseRate, Math.min(bright, R.low), 0);
        gear.set(detail * R.gear * (1 + R.drag - rush), rate * R.metalRate, Math.min(bright, R.edge), 0);
        motor.set(level * R.motor * (1 + R.shift * rush), R.bearingRate + rate * R.spinUp, R.low, 0);
      },
      stop: () => {
        air.stop();
        paper.stop();
        axle.stop();
        gear.stop();
        motor.stop();
      },
    };
  }
  /** The wheel moves around the head. The drums already have their own stereo image. */
  wind(bed: Bed = "wind"): Wind {
    const c = this.ctx;
    if (!c) return { set: () => {}, stop: () => {} };
    const follow = mixer.reels.follow[bed], coast = mixer.reels.coast[bed];
    const W = K.wheel.wind, gain = c.createGain(), low = c.createBiquadFilter(), pan = bed === "wind" ? c.createPanner() : null;
    low.type = "lowpass";
    gain.gain.value = 0;
    gain.connect(low);
    const channel = this.mix.output(bed);
    if (pan) {
      pan.panningModel = "HRTF";
      pan.distanceModel = "linear";
      pan.rolloffFactor = 0;
      const dip = c.createBiquadFilter();
      dip.type = "peaking";
      dip.frequency.value = W.dip.hz;
      dip.Q.value = W.dip.q;
      dip.gain.value = W.dip.db;
      low.connect(dip).connect(pan).connect(channel);
    } else if ((bed === "gear" || bed === "ribbon") && c.createStereoPanner) {
      const side = c.createStereoPanner();
      side.pan.value = bed === "gear" ? mixer.reels.side : -mixer.reels.side;
      low.connect(side).connect(channel);
    } else low.connect(channel);
    let src: AudioBufferSourceNode | null = null, speed = 1, muted = false;
    let volume = 0;
    const retire = (): void => {
      gain.gain.setTargetAtTime(0, c.currentTime, K.edge);
      src?.stop(c.currentTime + K.edge * 6); // not-look: falls below -52 dB
      if (this.tails[bed] === retire) delete this.tails[bed];
    };
    const loop = {
      mute: () => {
        if (!src || muted) return;
        muted = true;
        retire();
      },
      retune: () => {
        if (src || !this.on.effects || !this.sounds) return;
        this.tails[bed]?.();
        const [at, len] = places[bed];
        src = c.createBufferSource();
        src.buffer = this.sounds;
        src.playbackRate.value = speed;
        src.loop = true;
        src.loopStart = this.zero + at;
        src.loopEnd = this.zero + at + len;
        muted = false;
        const source = src;
        source.onended = () => {
          source.onended = null;
          if (source !== src) return;
          if (this.tails[bed] === retire) delete this.tails[bed];
          source.disconnect();
          src = null;
          if (!this.winds.has(loop)) pan?.disconnect();
          else if (muted) loop.retune();
        };
        gain.gain.setTargetAtTime(volume, c.currentTime, follow);
        src.connect(gain);
        src.start(0, src.loopStart);
      },
    };
    loop.retune();
    this.winds.add(loop);
    return {
      set: (level, rate, bright, turn) => {
        const t = c.currentTime;
        speed = rate;
        volume = level;
        if (!muted) gain.gain.setTargetAtTime(level, t, follow);
        low.frequency.setTargetAtTime(bright, t, follow);
        src?.playbackRate.setTargetAtTime(rate, t, follow);
        if (!pan) return;
        const x = Math.sin(turn) * W.radius, z = -Math.cos(turn) * W.radius;
        if (pan.positionX) {
          pan.positionX.setTargetAtTime(x, t, follow);
          pan.positionY.setTargetAtTime(W.ear, t, follow);
          pan.positionZ.setTargetAtTime(z, t, follow);
        } else pan.setPosition(x, W.ear, z);
      },
      stop: () => {
        if (!this.winds.delete(loop)) return;
        if (!muted && src) {
          gain.gain.setTargetAtTime(0, c.currentTime, coast / 4);
          this.tails[bed]?.();
          this.tails[bed] = retire;
          src.stop(c.currentTime + coast * 2);
        }
        if (!src) pan?.disconnect();
      },
    };
  }

  // ------------------------------------------------------------------ music
  /** "rest": what the place the player is in has while nothing happens (`at`). `wait`: not before so many seconds, and not at all if
   *  something else comes first */
  under(what: MusicUnder, wait = 0): void {
    const c = this.ctx, k = what === "rest" ? this.place : what;
    this.what = what;
    if (!c) return;
    const g = this.music.gain, t = c.currentTime;
    // (what was asked for at this very moment goes on until then)
    g.cancelScheduledValues(wait ? t + wait / 2 : t);
    g.setTargetAtTime(K.music.under[k], t + wait, K.music.move[k]);
  }
  at(place: MusicUnder): void {
    this.place = place;
    if (this.what === "rest") this.under("rest");
  }
  /** One of the player's switches. The music off: no tune is fetched or held. */
  turn(part: Part, on: boolean): void {
    if (!on) this.clearAward();
    this.on[part] = on;
    if (!on && part === "music") this.next = null;
    if (!on && part === "effects") this.early = null;
    const c = this.ctx;
    if (!c) return;
    this.doors[part].gain.setTargetAtTime(on ? 1 : 0, c.currentTime, on ? K.edge : K.out);
    if (part === "effects") {
      if (on) {
        for (const w of this.winds) w.retune();
      } else {
        for (const v of this.voices) this.fade(v, K.edge);
        for (const stop of Object.values(this.tails)) stop();
        for (const w of this.winds) w.mute();
      }
      return;
    }
    if (on) return this.turnTunes();
    // (their own gain: turned on again at once, the next tune must not bring them back)
    for (const was of [this.tune, this.leaving]) {
      was?.gain.gain.cancelScheduledValues(c.currentTime);
      was?.gain.gain.setTargetAtTime(0, c.currentTime, K.out);
      was?.src.stop(c.currentTime + K.out * 6); // not-look: it is silent by then
    }
    this.tune = this.leaving = this.next = null;
  }
  /** Reads the tune that comes next: every one is heard before any comes again, and never the same twice in a row. */
  private async readTune(): Promise<void> {
    if (this.reading || this.next || !this.on.music || performance.now() < this.notBefore.music) return;
    this.reading = true;
    try {
      if (this.order.length < 2) {
        const rest = TUNES.map((_, i) => i).filter((i) => !this.order.includes(i));
        for (let i = rest.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [rest[i], rest[j]] = [rest[j], rest[i]];
        }
        this.order.push(...rest);
      }
      const track = TUNES[this.order[0]], buffer = await this.decode(track.file);
      this.missed.music = 0;
      // turned off meanwhile: nothing is held
      if (!this.on.music) return;
      this.next = { track, buffer };
      this.order.shift();
      this.turnTunes();
    } catch (e) {
      // One broken file must not block the rest of the playlist.
      this.order.push(this.order.shift()!);
      this.miss("music", e);
    } finally {
      this.reading = false;
    }
  }
  /** Now and then: is the next tune due? It is given to the phone ahead, to the sample: it comes in as the one before has struck its last. */
  private turnTunes(): void {
    const c = this.ctx, M = K.music, t = c?.currentTime ?? 0, was = this.tune;
    if (!c || c.state !== "running" || !this.on.music) return;
    const due = was ? was.ends - M.over : t;
    if (!this.next && due - t < M.readAhead) void this.readTune();
    if (due - t > M.sure) return;
    const incoming = this.next ?? (due - t <= M.fallback ? was : null);
    if (!incoming) return;
    const { buffer, track } = incoming;
    this.next = null;
    const at = Math.max(t, due), src = c.createBufferSource(), gain = c.createGain();
    src.buffer = buffer;
    src.connect(gain).connect(this.music);
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, at);
    gain.gain.setTargetAtTime(M.level * (track.trim ?? 1), at, (was && was.ends > t ? M.change : M.first) / 3);
    if (was && was.ends > at) {
      const tail = was.track.held ? M.tail.held : M.tail.normal;
      was.gain.gain.setTargetAtTime(0, at + tail, M.tail.fall);
      this.leaving = was;
    }
    src.onended = () => {
      gain.disconnect();
      // Release the previous decoded buffer before preloading the next one.
      if (this.leaving?.src === src) this.leaving = null;
    };
    src.start(at);
    this.tune = { track, buffer, src, gain, ends: at + buffer.duration };
  }
}

export const startEngine = (): Engine | null => (typeof AudioContext === "undefined" ? null : new Engine());
