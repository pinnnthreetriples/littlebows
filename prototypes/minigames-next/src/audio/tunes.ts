// The music: one tune after another, without a seam (docs/SOUND.md). A tune decoded whole took up to 36 MiB, two of them as one gave way to the
// next. Its file is a row of small files of SEG seconds (tools/cut-sound.py), so only what is about to be heard is decoded: about 3 MiB
// each, two or three at once. All of them stand on the tune's one timetable, to the sample; the next one begins PRE early inside itself and
// takes over from the one before while both play the same music.
import { playback as K } from "../design/parts/audioGraph";
import { decode, type File, load, zero } from "./files";
import told from "./tunes.json";
import themeOgg from "./files/littlebows-theme.ogg?url";
import themeM4a from "./files/littlebows-theme.m4a?url";
import carouselOgg from "./files/golden-carousel.ogg?url";
import carouselM4a from "./files/golden-carousel.m4a?url";
import fortuneOgg from "./files/clockwork-fortune.ogg?url";
import fortuneM4a from "./files/clockwork-fortune.m4a?url";
import boutiqueOgg from "./files/midnight-boutique.ogg?url";
import boutiqueM4a from "./files/midnight-boutique.m4a?url";
import crystalOgg from "./files/crystal-wishes.ogg?url";
import crystalM4a from "./files/crystal-wishes.m4a?url";
import masqueradeOgg from "./files/grand-masquerade.ogg?url";
import masqueradeM4a from "./files/grand-masquerade.m4a?url";
import velvetOgg from "./files/velvet-dreams.ogg?url";
import velvetM4a from "./files/velvet-dreams.m4a?url";

const M = K.music;
interface Track { name: keyof typeof told; file: File }
const TUNES: readonly Track[] = [
  { name: "littlebows-theme", file: [themeOgg, themeM4a] },
  { name: "golden-carousel", file: [carouselOgg, carouselM4a] },
  { name: "clockwork-fortune", file: [fortuneOgg, fortuneM4a] },
  { name: "midnight-boutique", file: [boutiqueOgg, boutiqueM4a] },
  { name: "crystal-wishes", file: [crystalOgg, crystalM4a] },
  { name: "grand-masquerade", file: [masqueradeOgg, masqueradeM4a] },
  { name: "velvet-dreams", file: [velvetOgg, velvetM4a] },
];
const score: Partial<Record<string, Track["name"]>> = {
  wheel: "golden-carousel", reels: "clockwork-fortune", room: "grand-masquerade",
  shop: "midnight-boutique", chest: "crystal-wishes", streak: "crystal-wishes", profile: "velvet-dreams",
};
/** s: a piece, how early it begins inside itself, and the packets with the mark before that (11 of Opus, 10 of AAC) */
const SEG = 8, PRE = 0.32, HEAD = { ogg: 0.22, m4a: 10240 / 48000 }; // not-look: written by tools/cut-sound.py

/** A piece as it was decoded; `from`: where its own part of the tune begins in it, s. */
interface Piece { buffer: AudioBuffer; from: number }
interface Recording { track: Track; data: ArrayBuffer; aac: boolean; first: Piece | null }
/** `at`: when its time 0 is, by the context's clock; `given`: how many of its pieces the phone has got;
 *  `rewound`: its first piece was asked for once more */
interface Tune extends Recording { gain: GainNode; at: number; ends: number; given: number; reading: boolean; rewound: boolean; srcs: Set<AudioBufferSourceNode> }

export class Tunes {
  private order: Track[] = [];
  private scene = "home";
  private sheet = "";
  private readyAt = Infinity;
  private wanted?: Track["name"];

  private tune: Tune | null = null;
  /** the one before it, until it has rung out */
  private leaving: Tune | null = null;
  private next: Recording | null = null;
  private reading: Promise<void> | null = null;
  private request: AbortController | null = null;
  private release = new Map<AudioBufferSourceNode, () => void>();
  private missed = 0;
  private notBefore = 0;

  /** `out`: where the music goes, once there is a context */
  constructor(private readonly on: () => boolean, private readonly ctx: () => AudioContext | null, private readonly out: () => GainNode) {}

  /** A prewarmed scene is immediately restored. Only act if the player actually stays there. */
  need(where: string, over: boolean): void {
    if (over) this.sheet = where;
    else this.scene = where;
    const name = score[this.sheet] ?? score[this.scene];
    if (name === this.wanted) return;
    this.wanted = name;
    this.readyAt = name ? (this.ctx()?.currentTime ?? 0) + M.stay : Infinity;
  }

  /** The music is off: no tune is fetched or held. */
  stop(): void {
    this.request?.abort();
    this.request = this.reading = null;
    const c = this.ctx();
    // (their own gain: turned on again at once, the next tune must not bring them back)
    if (c) for (const was of [this.tune, this.leaving]) {
      if (!was) continue;
      if (!was.srcs.size) {
        was.gain.disconnect();
        continue;
      }
      was.gain.gain.cancelScheduledValues(c.currentTime);
      was.gain.gain.setTargetAtTime(0, c.currentTime, K.out);
      for (const src of was.srcs) src.stop(c.currentTime + K.out * 6); // not-look: it is silent by then
    }
    this.tune = this.leaving = this.next = null;
  }

  /** The page is silent already. A suspended clock cannot finish a fade or deliver its ended event. */
  quiet(): void {
    for (const [src, done] of this.release) {
      if (this.tune?.srcs.has(src) || this.leaving?.srcs.has(src)) continue;
      src.stop(0);
      done();
    }
  }

  /** The first tune, read ahead of the first touch. */
  async start(): Promise<void> {
    if (!this.tune) await this.read();
  }
  /** Reads the tune that comes next: every one is heard before any comes again, and never the same twice in a row. */
  read(): Promise<void> {
    if (this.reading) return this.reading;
    if (this.next || !this.on() || performance.now() < this.notBefore) return Promise.resolve();
    this.request = new AbortController();
    return (this.reading = this.fetch(this.request.signal));
  }
  private async fetch(signal: AbortSignal): Promise<void> {
    try {
      if (!this.order.length) {
        this.order = [...TUNES];
        // The first visit always opens with the signature. Later rounds shuffle all seven.
        const first = this.tune ? 0 : 1;
        for (let i = this.order.length - 1; i > first; i--) {
          const j = first + Math.floor(Math.random() * (i + 1 - first));
          [this.order[i], this.order[j]] = [this.order[j], this.order[i]];
        }
        if (this.order[0] === this.tune?.track) this.order.push(this.order.shift()!);
      }
      const track = this.order[0];
      const got = await load(track.file, async (data, aac) => {
        const r: Recording = { track, data, aac, first: null };
        r.first = await this.piece(r, 0);
        return r;
      }, { signal });
      if (signal.aborted) return;
      this.missed = 0;
      // turned off meanwhile: nothing is held
      if (!this.on()) return;
      this.next = got;
      this.order.shift();
      this.turn();
    } catch (e) {
      if (signal.aborted) return;
      // One broken file must not block the rest of the playlist.
      if (this.order[0].name === this.wanted) this.readyAt = Infinity;
      this.order.push(this.order.shift()!);
      this.miss(e);
    } finally {
      if (!signal.aborted) this.request = this.reading = null;
    }
  }

  private requestScene(): void {
    if (performance.now() < this.notBefore) return;
    const i = this.order.findIndex((track) => track.name === this.wanted);
    if (i < 0) {
      this.readyAt = Infinity;
      return;
    }
    // A track loaded for an earlier visit can wait its turn without holding a decoded piece.
    if (this.next) {
      this.order.push(this.next.track);
      this.next = null;
    }
    this.order.unshift(...this.order.splice(i, 1));
    void this.read();
  }

  /** Now and then: is the next tune due, or the next piece of this one? Both are given to the phone ahead, to the sample. A tune comes in as
   *  the one before has struck its last. */
  turn(): void {
    const c = this.ctx(), was = this.tune;
    if (!c || c.state !== "running" || !this.on()) return;
    const t = c.currentTime;
    if (this.leaving) this.feed(this.leaving);
    if (was) this.feed(was);
    let due = was ? was.ends - M.over : t;
    // A scene can bring its tune forward once per round. Keep playing until the first piece
    // has decoded. A slow response for a scene we left stays queued for the normal join.
    const settled = was && !this.leaving && t >= this.readyAt && t - was.at >= M.stay;
    const changing = settled && this.next && this.next.track.name === this.wanted && t < due;
    if (changing) due = t;
    else if (settled && !this.reading && t < due - M.readAhead) this.requestScene();
    if (!this.next && due - t < M.readAhead) void this.read();
    if (due - t > M.sure) return;
    // no next one in time: this one again, from its first piece
    if (!this.next && was && !was.first) this.rewind(was);
    const incoming = this.next ?? (due - t <= M.fallback && was?.first ? was : null);
    if (!incoming) return;
    this.next = null;
    const { track, data, aac, first } = incoming;
    if (track.name === this.wanted) this.readyAt = Infinity;
    // (what is asked for at this very moment begins a little later than it says, and the pieces after it would not fit)
    // (and on a whole sample: between two the browser would work out every one anew from its neighbours, and the highs go)
    const at = Math.round(Math.max(t + M.soon, due) * c.sampleRate) / c.sampleRate, gain = c.createGain();
    gain.connect(this.out());
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, at);
    gain.gain.setTargetAtTime(M.level, at, (was && was.ends > t ? M.change : M.first) / 3);
    if (was) was.first = null;
    if (was && was.ends > at) {
      if (changing) {
        // Already scheduled pieces may extend well beyond the new end.
        was.ends = at + M.over;
        was.gain.gain.setTargetAtTime(0, at, M.sceneFade);
        for (const src of was.srcs) src.stop(was.ends);
      } else was.gain.gain.setTargetAtTime(0, at + M.tail.normal, M.tail.fall);
      this.leaving = was;
    }
    if (was) this.over(was);
    this.tune = { track, data, aac, first: null, gain, at, ends: at + told[track.name].seconds, given: 0, reading: false, rewound: false, srcs: new Set() };
    this.give(this.tune, first!);
  }

  private miss(e: unknown): void {
    console.warn("sound:", "music", e);
    this.notBefore = performance.now() + Math.min(K.retryMax, K.again * 2 ** this.missed++);
  }
  private async piece({ track, data, aac }: Recording, k: number): Promise<Piece> {
    const kind = aac ? "m4a" : "ogg", from = told[track.name][kind];
    const buffer = await decode(this.ctx(), data.slice(from[k], from[k + 1]));
    // (an Opus tune's first piece is as the tune began, with no mark)
    return { buffer, from: k || aac ? zero(buffer) + HEAD[kind] + PRE : 0 };
  }
  private rewind(was: Tune): void {
    if (was.rewound) return;
    was.rewound = true;
    void this.piece(was, 0).then((p) => {
      if (this.tune !== was) return;
      was.first = p;
      this.turn();
    }, (e) => console.warn("sound:", was.track.name, e));
  }
  /** The next piece of a tune that plays, in good time. */
  private feed(tune: Tune): void {
    const k = tune.given, starts = tune.at + k * SEG;
    if (tune.reading || starts >= tune.ends || starts - this.ctx()!.currentTime > M.lead) return;
    tune.reading = true;
    void this.piece(tune, k).then((p) => {
      if (this.tune === tune || this.leaving === tune) this.give(tune, p);
    }, (e) => {
      // what it has got is played to its end, and the next tune comes in there
      tune.ends = Math.min(tune.ends, starts);
      this.over(tune);
      console.warn("sound:", tune.track.name, e);
    }).finally(() => (tune.reading = false));
  }
  /** Has it played all it will? */
  private over(tune: Tune): void {
    const goes = this.tune === tune || this.leaving === tune;
    if (tune.srcs.size || (goes && tune.at + tune.given * SEG < tune.ends)) return;
    tune.gain.disconnect();
    if (this.leaving === tune) this.leaving = null;
  }
  private give(tune: Tune, p: Piece): void {
    const c = this.ctx()!, k = tune.given++, starts = tune.at + k * SEG;
    const last = starts + SEG >= tune.ends, ends = last ? tune.ends : starts + SEG + M.join;
    // (one that came late begins where the tune is by then)
    const at = k && starts < c.currentTime ? c.currentTime + M.soon : starts;
    if (at >= ends) return this.over(tune);
    const src = c.createBufferSource(), gain = c.createGain(), g = gain.gain;
    src.buffer = p.buffer;
    src.connect(gain).connect(tune.gain);
    if (k) {
      // (an event may fall a sample after the source it belongs to: till then a new gain is 1, and that one sample clicks)
      g.value = 0;
      g.setValueAtTime(0, at);
      g.linearRampToValueAtTime(1, at + M.join);
    }
    if (!last) {
      g.setValueAtTime(1, ends - M.join);
      g.linearRampToValueAtTime(0, ends);
    }
    tune.srcs.add(src);
    const done = (): void => {
      this.release.delete(src);
      src.onended = null;
      // its samples go now, not when the source is collected
      src.buffer = null;
      src.disconnect();
      gain.disconnect();
      tune.srcs.delete(src);
      this.over(tune);
    };
    this.release.set(src, done);
    src.onended = done;
    src.start(at, p.from + at - starts, ends - at);
  }
}
