// What plays: one AudioContext, the effects in parts (bank.ts), the tunes one after another (tunes.ts). Levels and times:
// design/parts/audioGraph.ts; how the files are made: tools/build-sound.py; whose music it is: docs/SOUND.md.
//  - The context is made at the first touch (no browser plays before one) and sleeps while the page is not seen or both switches are off.
//  - The effects are decoded before that touch, so that the touch itself is heard; what is asked while the context wakes is played as it has.
//  - `play(name, hitIn)` puts the sound's BLOW `hitIn` s from now, less what the phone needs to be heard (`latency`): what is known ahead
//    is asked for ahead. Asked for too late, the sound starts nearer to its blow, never after it.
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
import { Bank, placeOf } from "./bank";
import places from "./places.json";
import { Tunes } from "./tunes";
import { makeSpin, type SpinSound, type SpinState } from "./wheel";

export type Sfx = Exclude<keyof typeof places, Bed>;
export type MusicUnder = keyof typeof K.music.under;
const LOOK_MS = 1000; // not-look: how often the tunes and the parts are looked at
const WHOLE = 0.5; // not-look: the ends of the curve everything goes through are twice the full scale

/** the sound of a show, of a prize: there is one of each at a time, and it goes with what it tells of */
type Role = "show" | "award";
interface Voice { end: number; when: number; src: AudioBufferSourceNode; gain: GainNode; hitAt: number; name: Sfx; level: number; rate: number; side: number }
/** Sets a parameter on its way to a value; one that is there already, or as near as nobody hears, is left alone. */
type Glide = (what: keyof typeof K.near, param: AudioParam, value: number) => void;
export interface Wind { set(level: number, rate: number, bright: number, turn: number): void; stop(): void }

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
  /** asked for before the context is there or while it wakes up (the very first touch): the last one is played as it has */
  private early: { name: Sfx; level: number; rate: number; side: number; at: number } | null = null;
  /** asked for before their part of the effects had come: played as it does, if their blow (`at`, ms) is not long past by then */
  private coming: { name: Sfx; level: number; rate: number; side: number; at: number; as?: Role }[] = [];
  private bank = new Bank(() => this.on.effects, () => this.ctx, () => this.came(), () => this.what === "spin");
  private tunes = new Tunes(() => this.on.music, () => this.ctx, () => this.music, () => this.what === "spin");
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
  private sleeping: ReturnType<typeof setTimeout> | 0 = 0;
  /** both switches are off: the context stops once the last sound has gone */
  private resting: ReturnType<typeof setTimeout> | 0 = 0;
  /** it was told to stop (what it says of itself comes later) */
  private halted = false;
  /** where its clock was seen last, and when that was, ms */
  private clock = { at: -1, seen: 0 };

  constructor() {
    // (the first tune with them: read only at the first touch, it came seconds after it)
    void this.bank.fill().then(() => this.tunes.start()).then(() => {
      this.bank.ahead = true;
      return this.bank.fill();
    });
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
    if (document.hidden || !(this.on.music || this.on.effects)) return;
    if (!this.ctx) return this.open();
    // (a finger on a sound that stands does not make it go: the watch over its clock runs on)
    const rests = this.ctx.state !== "running" || this.halted;
    if (rests || this.sleeping) this.clock.seen = performance.now();
    if (rests) this.resume();
    if (!this.sleeping) return;
    clearTimeout(this.sleeping);
    this.sleeping = 0;
    this.whole.gain.setTargetAtTime(WHOLE, this.ctx.currentTime, K.wake / 3);
  }
  private resume(): void {
    this.halted = false;
    void this.ctx!.resume().catch(() => undefined);
  }
  private halt(): void {
    this.halted = true;
    // (woken before it had stopped: some browsers forget that)
    void this.ctx!.suspend().then(() => { if (!this.halted) this.resume(); }, () => undefined);
    this.tunes.quiet();
    this.bank.look(true);
  }
  /** After a call or with other headphones an iPhone says "running" while its clock stands: stopped and started, it goes again. */
  private unstick(c: AudioContext): void {
    const now = performance.now();
    if (c.currentTime !== this.clock.at || c.state !== "running") this.clock = { at: c.currentTime, seen: now };
    else if (now - this.clock.seen > K.stuck) {
      this.clock.seen = now;
      void c.suspend().then(() => { if (!this.halted) this.resume(); }, () => undefined);
    }
  }
  private sleep(): void {
    const c = this.ctx;
    this.early = null;
    this.coming.length = 0;
    if (!c || this.sleeping) return;
    this.clearAward();
    for (const stop of Object.values(this.tails)) stop();
    for (const v of this.voices) this.fade(v);
    this.whole.gain.setTargetAtTime(0, c.currentTime, K.sleep / 4);
    this.sleeping = setTimeout(() => this.halt(), K.sleep * 1000);
  }

  private flushEarly(): void {
    const e = this.early;
    if (!e || this.ctx?.state !== "running" || !this.bank.find(e.name)) return;
    this.early = null;
    if (performance.now() - e.at < K.wakes) this.play(e.name, 0, e.level, e.rate, e.side);
  }
  /** A part of the effects has come. */
  private came(): void {
    this.flushEarly();
    const now = performance.now(), here: typeof this.coming = [], still: typeof this.coming = [];
    for (const e of this.coming) if (now - e.at < K.wakes) (this.bank.find(e.name) ? here : still).push(e);
    this.coming = still;
    // (clicks that should have been heard by now would all fall on one moment: the last is enough)
    const click = (e: typeof here[number]): boolean => e.at < now && !e.as && (K.detail as readonly string[]).includes(e.name);
    const last = here.filter(click).pop();
    here.forEach((e) => {
      if (e !== last && click(e)) return;
      const voice = this.play(e.name, Math.max(0, e.at - now) / 1000, e.level, e.rate, e.side);
      if (e.as === "show") this.showing = voice;
      else if (e.as === "award" && voice) this.crown(voice);
    });
    for (const w of this.winds) w.retune();
  }
  /** The player is on his way to a place with sounds of its own (bank.ts). */
  need(where: string, over: boolean): void {
    this.bank.need(where, over);
    this.tunes.need(where, over);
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
      this.tunes.turn();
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
    void this.tunes.start();
    setInterval(() => {
      if (this.sleeping || document.hidden) return;
      this.bank.look();
      if (this.resting || this.halted) return;
      this.unstick(c);
      this.tunes.turn();
    }, LOOK_MS);
  }

  // ------------------------------------------------------------------ effects
  /** how long before its blow a sound of a show is asked for, s: its own rise and the slowest phone's delay */
  lead(name: Sfx, rate = 1): number {
    // (a show is being put together: its part of the effects is read by the time it is played)
    this.bank.find(name);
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

  /** `as`: whose it is, if it has to wait for its part. */
  play(name: Sfx, hitIn = 0, level = 1, rate = 1, side = 0, as?: Role): Voice | null {
    const c = this.ctx;
    if (!this.on.effects || this.sleeping || document.hidden) return null;
    const here = this.bank.find(name);
    if (!c || c.state !== "running") {
      if (!hitIn) this.early = { name, level, rate, side, at: performance.now() };
      return null;
    }
    if (!here) {
      const now = performance.now();
      this.coming = this.coming.filter((e) => now - e.at < K.wakes);
      const detail: readonly string[] = K.detail, critical: readonly string[] = mixer.critical;
      if (detail.includes(name) && this.coming.length >= K.voices - K.reserve) return null;
      if (this.coming.length >= K.voices) {
        if (!as && !critical.includes(name)) return null;
        let i = this.coming.findIndex((e) => detail.includes(e.name));
        if (i < 0) i = this.coming.findIndex((e) => !e.as && !critical.includes(e.name));
        if (i < 0) return null;
        this.coming.splice(i, 1);
      }
      this.coming.push({ name, level, rate, side, at: now + hitIn * 1000, as });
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
    const c = this.ctx!, from = this.bank.find(name);
    if (!from) return null;
    const [, len, hit] = places[name];
    const now = c.currentTime, hitAt = now + Math.max(K.head, hitIn - this.latency);
    if (name === "count") {
      for (const v of this.voices) {
        if (v.name === name && Math.abs(hitAt - v.hitAt) < mixer.fatigue.tick) return null;
      }
    }
    const when = Math.max(now, hitAt - hit / rate);
    // Subtracting two large clock readings can invent a fractional skip and trigger the longer cut-in fade.
    const skip = when > now ? 0 : Math.max(0, hit - (hitAt - now) * rate);
    const src = c.createBufferSource(), gain = c.createGain();
    src.buffer = from.buffer;
    src.playbackRate.value = rate;
    // started inside the file, it must not click
    const end = when + (len - skip) / rate;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(level, when + (skip ? K.edge : K.boundary));
    gain.gain.setValueAtTime(level, end - K.boundary);
    gain.gain.linearRampToValueAtTime(0, end);
    src.connect(gain);
    const channel = this.mix.output(name);
    let p: StereoPannerNode | null = null;
    if (side && c.createStereoPanner) {
      p = c.createStereoPanner();
      p.pan.value = side;
      gain.connect(p).connect(channel);
    } else gain.connect(channel);
    const v: Voice = { end, when, src, gain, hitAt, name, level, rate, side };
    this.voices.add(v);
    if (hitIn - this.latency > K.head) this.ahead.add(v);
    src.onended = () => {
      src.onended = null;
      this.voices.delete(v);
      src.disconnect();
      gain.disconnect();
      p?.disconnect();
      if (this.flourish === v) this.flourish = null;
      if (this.showing === v) this.showing = null;
      this.ahead.delete(v);
    };
    src.start(when, placeOf(name, from) + skip, len - skip);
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
    const A = mixer.award;
    if (!this.on.music || !this.on.effects || this.ctx?.state !== "running" || document.hidden || this.sleeping) return;
    const tier = rank(stars, rarity, videos);
    const now = performance.now() / 1000;
    if (quick && tier < 3 && now - this.lastAward < A.repeat * (1 + this.strain)) return;
    const name = awards[quick && tier < 3 ? 0 : tier];
    this.clearAward();
    const voice = this.play(name, this.latency + A.lead[tier], quick && tier < 3 ? A.quick : 1, 1, 0, "award");
    if (voice) this.crown(voice);
  }
  private crown(voice: Voice): void {
    const t = this.ctx!.currentTime;
    this.flourish = voice;
    this.lastAward = performance.now() / 1000;
    this.mix.focus(t, voice.end - t);
  }
  /** What waits as this is not wanted any more. */
  private drop(as: Role): void {
    this.coming = this.coming.filter((e) => e.as !== as);
  }
  clearAward(): void {
    this.drop("award");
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
    const was = this.showing, waits = this.coming.find((e) => e.as === "show");
    if (waits?.name === name && Math.abs((waits.at - performance.now()) / 1000 - hitIn) < soundLook.win.late) return;
    this.drop("show");
    if (was && this.ctx) {
      // the same show, told again now that its window is open: kept unless the window came late
      if (was.name === name && Math.abs(was.hitAt + this.latency - this.ctx.currentTime - hitIn) < soundLook.win.late) return;
      this.fade(was);
    }
    this.showing = this.play(name, hitIn, level, 1, 0, "show");
  }
  /** The show goes on `speed` times faster: what is on its way jumps nearer to its blow. */
  hurry(speed: number): void {
    const c = this.ctx;
    if (!c || c.state !== "running" || this.sleeping || document.hidden || !this.on.effects) return;
    const now = c.currentTime, pending = [...this.ahead].filter(v => v.hitAt > now);
    const ms = performance.now();
    for (const e of this.coming) if (e.at > ms) e.at = ms + (e.at - ms) / speed;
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
    this.coming.length = 0;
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
  /** The wheel moves around the head. The drums already have their own stereo image. The nodes are made with the source and go with it:
   *  with the effects off, or before they have come, nothing is there to be counted for every sample. */
  wind(bed: Bed = "wind"): Wind {
    const c = this.ctx;
    if (!c) return { set: () => {}, stop: () => {} };
    const follow = mixer.reels.follow[bed], coast = mixer.reels.coast[bed], W = K.wheel.wind;
    /** what it was set to last: its level, speed, brightness and side */
    let volume = 0, speed = 1, open = NaN, side = NaN;
    let nodes: { src: AudioBufferSourceNode; gain: GainNode; low: BiquadFilterNode; pan: PannerNode | null; glide: Glide } | null = null, muted = false;
    const retire = (): void => {
      if (nodes) {
        nodes.gain.gain.setTargetAtTime(0, c.currentTime, K.edge);
        nodes.src.stop(c.currentTime + K.edge * 6); // not-look: falls below -52 dB
      }
      if (this.tails[bed] === retire) delete this.tails[bed];
    };
    const place = (glide: Glide, pan: PannerNode): void => {
      const x = Math.sin(side) * W.radius, z = -Math.cos(side) * W.radius;
      if (pan.positionX) {
        glide("x", pan.positionX, x);
        glide("y", pan.positionY, W.ear);
        glide("z", pan.positionZ, z);
      } else pan.setPosition(x, W.ear, z);
    };
    const loop = {
      mute: () => {
        if (!nodes || muted) return;
        muted = true;
        retire();
      },
      retune: () => {
        if (nodes || !this.on.effects) return;
        const from = this.bank.find(bed);
        if (!from) return;
        this.tails[bed]?.();
        const src = c.createBufferSource(), gain = c.createGain(), low = c.createBiquadFilter(), chain: AudioNode[] = [src, gain, low];
        let pan: PannerNode | null = null;
        low.type = "lowpass";
        // (worked out anew for every sample, the filter took a fifth of all a spin costs; every 3 ms is as smooth to the ear)
        low.frequency.automationRate = "k-rate";
        gain.gain.value = 0;
        if (bed === "wind") {
          pan = c.createPanner();
          pan.panningModel = "HRTF";
          pan.distanceModel = "linear";
          pan.rolloffFactor = 0;
          const dip = c.createBiquadFilter();
          dip.type = "peaking";
          dip.frequency.value = W.dip.hz;
          dip.Q.value = W.dip.q;
          dip.gain.value = W.dip.db;
          chain.push(dip, pan);
        } else if ((bed === "gear" || bed === "ribbon") && c.createStereoPanner) {
          const to = c.createStereoPanner();
          to.pan.value = bed === "gear" ? mixer.reels.side : -mixer.reels.side;
          chain.push(to);
        }
        chain.reduce((a, b) => a.connect(b)).connect(this.mix.output(bed));
        const at = placeOf(bed, from), was: Partial<Record<keyof typeof K.near, number>> = {};
        src.buffer = from.buffer;
        src.playbackRate.value = speed;
        src.loop = true;
        src.loopStart = at;
        src.loopEnd = at + places[bed][1];
        muted = false;
        const glide: Glide = (what, param, value) => {
          const last = was[what], [share, least] = K.near[what];
          // (silence is always reached)
          if (last !== undefined && (value === last || (value && Math.abs(value - last) <= least + share * Math.abs(last)))) return;
          was[what] = value;
          param.setTargetAtTime(value, c.currentTime, follow);
        };
        nodes = { src, gain, low, pan, glide };
        src.onended = () => {
          src.onended = null;
          if (this.tails[bed] === retire) delete this.tails[bed];
          for (const n of chain) n.disconnect();
          nodes = null;
          if (muted && this.winds.has(loop)) loop.retune();
        };
        glide("level", gain.gain, volume);
        // (made again in the middle of a turn: it goes on from where the wheel is)
        if (open === open) low.frequency.value = open;
        if (pan && side === side) place(glide, pan);
        src.start(0, at);
      },
    };
    loop.retune();
    this.winds.add(loop);
    return {
      set: (level, rate, bright, turn) => {
        volume = level;
        speed = rate;
        open = bright;
        side = turn;
        if (!nodes) return;
        const { glide, src, gain, low, pan } = nodes;
        if (!muted) glide("level", gain.gain, level);
        glide("rate", src.playbackRate, rate);
        glide("bright", low.frequency, bright);
        if (pan) place(glide, pan);
      },
      stop: () => {
        if (!this.winds.delete(loop) || muted || !nodes) return;
        nodes.gain.gain.setTargetAtTime(0, c.currentTime, coast / 4);
        this.tails[bed]?.();
        this.tails[bed] = retire;
        nodes.src.stop(c.currentTime + coast * 2);
      },
    };
  }

  // ------------------------------------------------------------------ music
  /** "rest": what the place the player is in has while nothing happens (`at`). `wait`: not before so many seconds, and not at all if
   *  something else comes first */
  under(what: MusicUnder, wait = 0): void {
    const c = this.ctx, k = what === "rest" ? this.place : what, was = this.what;
    this.what = what;
    if (was === "spin" && what !== "spin") {
      void this.bank.fill();
      if (c?.state === "running") this.tunes.turn();
    }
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
  /** One of the player's switches. */
  turn(part: Part, on: boolean): void {
    if (!on) this.clearAward();
    this.on[part] = on;
    const c = this.ctx;
    if (c) this.doors[part].gain.setTargetAtTime(on ? 1 : 0, c.currentTime, on ? K.edge : K.out);
    if (on) {
      clearTimeout(this.resting);
      this.resting = 0;
      this.wake();
    } else if (c && !this.resting && !(this.on.music || this.on.effects)) {
      this.resting = setTimeout(() => this.halt(), K.out * 6000); // not-look: it is silent by then
    }
    if (part === "music") {
      if (!on) this.tunes.stop();
      else if (this.ctx) this.tunes.turn();
      return;
    }
    if (on) {
      void this.bank.fill();
      for (const w of this.winds) w.retune();
      return;
    }
    this.early = null;
    this.coming.length = 0;
    this.bank.left();
    for (const v of this.voices) this.fade(v, K.edge);
    for (const stop of Object.values(this.tails)) stop();
    for (const w of this.winds) w.mute();
  }
}

export const startEngine = (): Engine | null => (typeof AudioContext === "undefined" ? null : new Engine());
