// What the theatre itself does while nobody plays, an act now and then, one after another: a wave runs through the symbols; a white glove leans out from under the arch, snaps its
// fingers and a symbol whirls; the counter's drums go round; the ruby beats twice and its light runs up to the crown;
// it lets its ribbon fly round the theatre. Between them, as the wait gets longer, the symbols call (calls.ts); those that stir one by one are life.ts's.
// Each act is a function of the time since it began; `stop` puts everything back at once: a spin never waits for it.
import { Container, type Sprite } from "pixi.js";
import { ONE, reelsLook } from "../../design/parts/reels";
import { revueLook as L } from "../../design/parts/reelsRevue";
import { bell, clamp01, grey, lerp, outBack, outCubic, smooth, TAU } from "../../fx/curves";
import { type Emitter, fly } from "../../fx/particles";
import type { Calls } from "./calls";
import type { Counter } from "./counter";
import { awayAt, drawnAt, reachOf } from "./glove";
import type { Lamps } from "./lamps";
import type { Magic } from "./magic";
import type { Marquee } from "./marquee";
import { part, spr } from "./parts";
import type { Cell, Reel } from "./reel";

const G = L.glove, W = G.whirl, ROWS = 4, OFF = -1;
const ACTS = ["heart", "wave", "glove", "drums", "magic"] as const;
export interface RevueHost {
  reels: readonly Reel[]; calls: Calls; counter: Counter; magic: Magic; lamps: Lamps; marquee: Marquee; sparks: Emitter;
  /** a blow the theatre feels; a star at a place */
  quake: (units: number) => void; /** a ring runs out of the ruby */ ring: () => void; /** sparks out of the ruby */ gem: (n: number) => void; star: (x: number, y: number, k: number) => void;
}

export class Revue {
  /** the glove: over the reels, under the arch; its star is with the lights */
  readonly body = new Container({ label: "revue" });
  readonly star = spr("rl_vd_burst");
  private readonly glove: Sprite = spr("rl_gv_a");
  private readonly held = part("rl_gv_a");
  private readonly open = part("rl_gv_b");
  private readonly reach = reachOf(G, this.held);
  private next = 0;
  private rest = 0;
  private wait: number = L.first;
  private act: (typeof ACTS)[number] | "call" | "" = "";
  /** the act now on is the symbols' own; when the ruby answers it, when it is over */
  private called = true;
  private answer = 0;
  private over = 0;
  private t: number = OFF;
  private snapped = false;
  private beats = 0;
  private side = 1;
  /** the symbol that whirls */
  private cell: Cell | null = null;
  private top = 0;
  /** how hard the ruby beats in its act, 0..1 */
  thump = 0;
  constructor(private readonly h: RevueHost) {
    this.glove.anchor.set(G.wrist[0], G.wrist[1]);
    this.glove.visible = this.star.visible = false;
    this.body.eventMode = "none";
    this.body.addChild(this.glove);
  }
  place(top: number): void {
    this.top = top;
  }
  /** an act is on, or what flew out of it still flies: the picture is not at rest; the symbols' own act keeps to the pace of the rest */
  get on(): boolean {
    return this.t !== OFF && !this.called;
  }
  /** it acts now: the symbols watch */
  get acts(): boolean {
    return this.act !== "";
  }
  /** the first act of a visit comes as soon as the reels are at rest */
  early(): void {
    this.wait = 0;
  }
  /** everything stands as it stood, at once */
  stop(): void {
    this.rest = 0;
    this.wait = L.first;
    this.called = true;
    this.end();
    this.t = OFF;
  }
  private end(): void {
    if (this.act === "drums") this.h.counter.whirl(Infinity, 0);
    if (this.act === "magic") this.h.magic.stop();
    this.act = "";
    this.thump = 0;
    this.glove.visible = this.star.visible = false;
    this.sit();
  }
  private sit(): void {
    const c = this.cell;
    if (!c) return;
    c.scale.set(ONE.x);
    c.pivot.y = 0;
    c.mute(0xffffff); // not-look: no tint
    this.cell = null;
  }
  /** every frame the reels are at rest */
  step(dt: number): void {
    this.rest += dt;
    if (this.t === OFF) {
      if (this.rest > this.wait) this.begin();
      return;
    }
    this.t += dt;
    const { act, t } = this;
    if (!act) {
      if (this.called || t > L.tail) this.t = OFF;
      return;
    }
    if (act === "glove") this.wave(t);
    else if (act === "drums") this.h.counter.whirl(t, dt);
    else if (act === "heart") this.beat(t);
    else if (act === "magic") this.home(t);
    else if (act === "call") this.reply(t);
    if (t < (act === "call" ? this.over : L[act].over)) return;
    this.end();
    this.t = 0;
  }
  private begin(): void {
    const { h } = this;
    this.called = !this.called;
    this.act = this.called ? "call" : ACTS[this.next++ % ACTS.length];
    this.t = 0;
    this.rest = 0;
    this.wait = this.called ? L.every : L.calls.after;
    this.snapped = false;
    this.beats = 0;
    if (this.act === "call") {
      const { beat, over } = h.calls.begin();
      this.answer = beat;
      this.over = Math.max(over, beat + L.calls.rest);
      return;
    }
    this.side = -this.side;
    if (this.act === "wave") {
      const V = L.wave;
      for (let i = 0; i < ROWS; i++) h.reels[this.side > 0 ? i : ROWS - 1 - i].hop(i * V.lag, V.up, V.lag, V.s, V.big);
      h.marquee.sweep();
    } else if (this.act === "heart") h.lamps.rise(L.heart.rise);
    else if (this.act === "magic") this.comes = h.magic.tease();
    else if (this.act === "glove") {
      this.glove.texture = this.held;
      this.glove.visible = true;
    }
  }
  /** the ruby answers the symbols: one beat, a ring runs out of it */
  private reply(t: number): void {
    const d = (t - this.answer) / L.calls.soft;
    this.thump = L.calls.beat * Math.exp(-d * d);
    if (this.beats || d < 0) return;
    this.beats = 1;
    this.h.ring();
    this.h.quake(L.calls.thump);
  }
  /** the ribbon sets out with a beat of the ruby and comes home with a harder one */
  private comes = 0;
  private home(t: number): void {
    const M = L.magic, back = (t - this.comes) / M.soft;
    this.thump = Math.max(Math.exp(-((t / M.soft - 1) ** 2)) / 2, Math.exp(-back * back)); // not-look: the first one half as hard
    if (this.beats || back < 0) return;
    this.beats = 1;
    this.h.quake(L.heart.thump);
    this.h.gem(M.n);
  }
  private beat(t: number): void {
    const H = L.heart, was = this.beats;
    this.thump = 0;
    for (let i = 0; i < H.beats.length; i++) {
      const d = (t - H.beats[i]) / H.soft;
      this.thump = Math.max(this.thump, Math.exp(-d * d));
      if (this.beats === i && t >= H.beats[i]) this.beats++;
    }
    if (this.beats > was && this.beats <= H.beats.length) this.h.quake(H.thump);
    // the light sets out with the harder one
    if (this.beats > was && this.beats === H.beats.length) this.h.ring();
    if (this.beats > H.beats.length || t < H.rise + this.h.lamps.climb) return;
    // the light has come to the crown
    this.beats = H.beats.length + 1;
    this.h.star(H.crown[0], H.crown[1], H.star);
    this.h.marquee.sweep();
  }
  /** the glove: it leans out, draws its fingers together, snaps them, is gone */
  private wave(t: number): void {
    const g = this.glove, edge = reelsLook.edges[2], x = edge, y = this.top + G.y, out = clamp01((t - G.away) / G.outS), off = awayAt(G, t, out);
    const since = t - G.snap, turn = G.lean + G.turn * off + drawnAt(G, t, smooth(G.inS, G.snap, t), since), [rx, ry] = this.reach, L0 = G.lean, s = this.side;
    g.position.set(x - s * (rx * Math.cos(L0) + ry * Math.sin(L0)), y + rx * Math.sin(L0) + ry * Math.cos(L0) + G.from * off);
    g.rotation = -s * turn;
    g.scale.set(s * G.k, -G.k);
    g.visible = out < 1;
    if (since < 0) return;
    if (!this.snapped) {
      this.snapped = true;
      g.texture = this.open;
      this.star.position.set(x, y);
      this.star.visible = true;
      fly(this.h.sparks, G.spit, x, y, G.n);
      this.pick();
    }
    const S = G.star, q = clamp01(since / S.s);
    this.star.scale.set(S.k * outCubic(q));
    this.star.rotation = q;
    this.star.alpha = (1 - q) ** 1.5; // not-look: quick at first
    this.star.visible = q < 1;
    this.whirl(since - W.at);
  }
  /** the symbol under its fingers that stands still */
  private pick(): void {
    const { reels } = this.h, a = this.side > 0 ? 2 : 1;
    for (let i = 0; i < 2 * ROWS && !this.cell; i++) { // not-look: the reels at both sides of it
      const c = reels[i % 2 ? 3 - a : a].row((1 + (i >> 1)) % ROWS); // not-look: the second row first
      if (c.pic.visible) this.cell = c;
    }
  }
  /** it whirls round like a coin and stands with a little weight */
  private whirl(t: number): void {
    const c = this.cell;
    if (!c || t < 0) return;
    const u = clamp01(t / W.s), face = Math.cos(TAU * W.turns * outBack(u, 0.9)), up = bell(outCubic(u)), k = 1 + W.k * up, land = W.land * bell((t - W.s * 0.6) / (W.s * 0.4)); // not-look: a little past its place and back; it lands in the last two fifths
    c.scale.set(k * face + land, k - land);
    c.pivot.y = W.up * up;
    c.mute(grey(lerp(W.dark, 1, Math.abs(face))));
    if (u >= 1) this.sit();
  }
}
