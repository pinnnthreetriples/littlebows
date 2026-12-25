// What a press on the ruby lets out: a ribbon of magic that flies round the theatre and home, a thin one winding about it, cards that whirl in it, stars it leaves
// behind. It is all pictures made once, in one container of the plain blend (one draw call with what lies round it); where each is is a function of the time since the
// press, so a slow frame lands further along the same way. Nobody waits for it: the reels already run under it.
import { Container, type Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { magicLook as L } from "../../design/parts/reelsMagic";
import { bell, clamp01, grey, lerp, smooth, TAU } from "../../fx/curves";
import { scaled } from "../../fx/particles";
import { blink, middle, spr, whiteLight } from "./parts";
import { Ribbon, Way } from "./ribbon";

const C = L.cards, S = L.stars, OFF = -1, ARCH = reelsLook.arch.bulbs;
interface Card { s: Sprite; lag: number; side: number; flip: number; roll: number; k: number; phase: number }
interface Star { s: Sprite; at: number; life: number; side: number; vx: number; vy: number; size: number; turn: number }
const between = (a: readonly [number, number] | readonly number[]): number => lerp(a[0], a[1], Math.random());

export class Magic {
  /** over the arch and the console, under the lights */
  readonly body = new Container({ label: "spinMagic" });
  private readonly way = new Way(L.fine);
  private readonly ribbons = L.places.map((n) => new Ribbon(n));
  /** the star at its head, the light round it */
  private readonly head = { glow: middle(whiteLight()), star: spr("rl_vd_burst") };
  private readonly cards: Card[];
  private readonly stars: Star[];
  /** where on the way each lamp of the arch is passed */
  private readonly lit = new Float32Array(ARCH.length);
  private t: number = OFF;
  private mode: typeof L.full | typeof L.brief | typeof L.tease = L.full;
  constructor(private readonly bulbs: readonly Sprite[]) {
    this.cards = Array.from({ length: C.n }, (_, i) => ({ s: blink(i % 2 ? "rl_cd_back" : "rl_cd_star"), lag: C.lag[0] + i * C.lag[1], side: (i % 2 ? 1 : -1) * lerp(C.side[0], C.side[1], ((i * 2) % C.n) / C.n), flip: 1, roll: 1, k: 1, phase: 0 }));
    this.stars = Array.from({ length: scaled(S.n) }, (_, i) => {
      const s = blink(i % 2 ? "rl_glow" : "rl_twinkle");
      s.tint = S.tints[i % S.tints.length];
      s.blendMode = "normal";
      return { s, at: 0, life: 1, side: 0, vx: 0, vy: 0, size: 1, turn: 0 };
    });
    // the thin ribbon goes behind the broad one, half of the cards between them
    const back = this.cards.filter((_, i) => i % 2), front = this.cards.filter((_, i) => i % 2 === 0);
    this.body.addChild(this.ribbons[1], ...back.map((c) => c.s), this.ribbons[0], this.head.glow, this.head.star, ...front.map((c) => c.s), ...this.stars.map((s) => s.s));
    this.head.glow.tint = L.head.tint;
    this.body.eventMode = "none";
    this.body.visible = false;
  }
  /** `foot`: the console's upper edge; the ruby's middle */
  place(top: number, foot: number, gemX: number, gemY: number): void {
    const points: number[] = [];
    for (const p of L.way) points.push(p.gem !== undefined ? gemX : p.x, p.gem !== undefined ? gemY : p.foot !== undefined ? foot - p.foot : p.mid !== undefined ? lerp(top, foot, p.mid) : p.top!);
    this.way.lay(points);
    // the nearest place of the way to every lamp
    for (let i = 0; i < ARCH.length; i++) {
      let best = Infinity;
      for (let n = 0; n <= L.fine; n++) {
        const w = this.way.at(n / L.fine), d = Math.hypot(w.x - ARCH[i][0], w.y - ARCH[i][1]);
        if (d < best) (best = d), (this.lit[i] = n / L.fine);
      }
    }
  }
  /** `brief`: one of a row, or the quick mode */
  start(brief: boolean): void {
    this.fling(brief ? L.brief : L.full);
  }
  /** nobody plays: it goes round once by itself and home into the ruby; s until it is there */
  tease(): number {
    this.fling(L.tease);
    return L.tease.s;
  }
  private fling(mode: Magic["mode"]): void {
    this.mode = mode;
    this.t = 0;
    this.body.visible = true;
    for (let i = 0; i < this.cards.length; i++) {
      const c = this.cards[i];
      c.flip = between(C.flip);
      c.roll = C.roll * (Math.random() - 0.5) * 2;
      c.k = between(C.k);
      c.phase = Math.random() * TAU;
      c.s.visible = false;
    }
    const n = this.stars.length * this.mode.stars;
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      s.s.visible = false;
      s.at = i < n ? (i + Math.random()) / n : Infinity;
      s.life = between(S.s);
      s.side = (Math.random() - 0.5) * S.side;
      s.vx = (Math.random() - 0.5) * 2 * S.drift;
      s.vy = (Math.random() - 0.5) * 2 * S.drift;
      s.size = lerp(S.size[0], S.size[1], Math.random() ** 2);
      s.turn = (Math.random() - 0.5) * 2 * S.turn;
    }
  }
  /** at once */
  stop(): void {
    this.t = OFF;
    this.body.visible = false;
  }
  /** how far along its way what set off `lag` s after the head is */
  private far(lag: number): number {
    const M = this.mode, u = clamp01((this.t - M.wait - lag) / M.s);
    return lerp(u, u * u * (3 - 2 * u), L.ease);
  }
  step(dt: number): void {
    if (this.t === OFF) return;
    const M = this.mode, t = (this.t += dt), head = this.far(0), tail = this.far(M.tail), left = 1 - smooth(0, M.out, t - M.wait - M.s - M.tail * 0.5); // not-look: it goes out as the last of it comes home
    for (let i = 0; i < this.ribbons.length; i++) {
      const r = this.ribbons[i], W = L.ribbons[i];
      r.visible = head > 0 && head > tail && left > 0;
      if (!r.visible) continue;
      r.alpha = W.a * M.a * left;
      r.lay(this.way, tail, head, W, W.turnW * t, M.wide * smooth(0, 0.12, head) * (0.45 + 0.55 * left)); // not-look: it swells as it leaves the stone
    }
    const { glow, star } = this.head, K = L.head, on = head > 0 && head < 1;
    glow.visible = star.visible = on;
    if (on) {
      const w = this.way.at(head), k = M.wide * Math.sqrt(bell(head));
      glow.position.set(w.x, w.y);
      star.position.copyFrom(glow.position);
      glow.scale.set(K.glow * k);
      star.scale.set(K.star * k);
      star.rotation = K.turn * t;
    }
    this.fly(t);
    this.shine(t, dt);
    this.lamps(head);
    if (t > M.wait + M.s + M.tail + S.s[1] + M.out) this.stop();
  }
  private fly(t: number): void {
    for (let i = 0; i < this.cards.length; i++) {
      const c = this.cards[i], s = this.far(c.lag);
      c.s.visible = i < this.mode.cards && s > 0 && s < 1;
      if (!c.s.visible) continue;
      const w = this.way.at(s), off = c.side * Math.sin(t * C.sideW + c.phase) * bell(s) ** 0.5, turn = Math.cos(t * c.flip + c.phase), k = c.k * smooth(0, C.inS, s) * (1 - smooth(C.outAt, 1, s)); // not-look: at the stone they are on the way itself
      c.s.position.set(w.x + w.nx * off, w.y + w.ny * off);
      c.s.scale.set(k * turn, k);
      c.s.rotation = c.roll * t + c.phase;
      // it is dark as it turns its edge to the eye
      c.s.tint = grey(lerp(C.dim, 1, Math.abs(turn)));
    }
  }
  private shine(t: number, dt: number): void {
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      if (s.at === Infinity) continue;
      // born where the head goes by, and left there
      if (!s.s.visible) {
        if (s.at > 1 || this.far(0) < s.at) continue;
        const w = this.way.at(s.at);
        s.s.position.set(w.x + w.nx * s.side, w.y + w.ny * s.side);
        s.at = 2 + t; // not-look: over any place of the way: it is born
        s.s.visible = true;
      }
      const u = (t - (s.at - 2)) / s.life;
      if (u >= 1) {
        s.at = Infinity;
        s.s.visible = false;
        continue;
      }
      s.s.x += s.vx * dt;
      s.s.y += (s.vy + S.fall * u) * dt;
      s.s.rotation = s.turn * u;
      s.s.scale.set(s.size * Math.sqrt(bell(u)));
      s.s.alpha = 1 - u * u;
    }
  }
  /** the arch's lamps light up as it flies by them */
  private lamps(head: number): void {
    const G = L.lamps;
    for (let i = 0; i < this.lit.length; i++) {
      const d = head - this.lit[i];
      if (d < -G.near || head <= 0) continue;
      const glow = d < G.near ? 1 : Math.exp(-(d - G.near) / G.glow);
      this.bulbs[i].alpha = Math.max(this.bulbs[i].alpha, glow);
    }
  }
}
