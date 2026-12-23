// The arch's counter: as many cells as the sum has digits, the row always in the middle between two gears, the digits on drums. In place of
// a sum it can say a gift («−20%», a video, a key).
import { Container, type Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { spinLook } from "../../design/parts/reelsSpin";
import { winLook } from "../../design/parts/reelsWin";
import { approach, bell, clamp01, lerp, mixTint, outBack, outCubic, outQuad, TAU } from "../../fx/curves";
import { Digits, digitAt, long, Roll } from "./digits";
import { bake, middle, spr } from "./parts";
import { shock } from "./win/ring";

const C = reelsLook.arch.counter, K = winLook.counter, E = spinLook.charged.edge, SIGNS = reelsLook.digit.signs, SIGN0 = 10;
/** the pictures among its glyphs (-1: nothing) */
const PICS = { video: -2, key: -3 } as const;
/** a sign or a digit of the word, or a picture in its cell */
export type Glyph = string | "video" | "key";
/** `old`: what stood in it before and rolls out as the new one rolls in (also out of a cell that folds); -1: nothing */
interface Slot { bg: Sprite; open: number; from: number; goal: number; t: number; x: number; glyph: number; drop: number; old: number }

/** the edge of its plate as a line of light, to be tinted */
const edge = (): Texture => {
  const w = E.w + 2 * E.pad, h = E.h + 2 * E.pad;
  return bake("rl:counterEdge", w, h, (c) => {
    for (const [line, a] of E.line) {
      c.beginPath();
      c.roundRect(E.pad, E.pad, E.w, E.h, E.h / 2);
      c.lineWidth = line;
      c.globalAlpha = a;
      c.strokeStyle = "#fff"; // not-look: white, its tint gives the colour
      c.stroke();
    }
  });
};

export class Counter extends Container {
  private readonly digits = new Digits("rl_dw", C.most * 2);
  private readonly roll = new Roll();
  private readonly slots: Slot[] = [];
  private readonly gears: Sprite[];
  private readonly icons: Record<"video" | "key", Sprite>;
  private icon: { s: Sprite; slot: number; t: number; k: number } | null = null;
  private count = 0;
  private turn = 0;
  private said = false;
  private dirty = true;
  private hit: number = C.punch.s;
  private top: number = C.punch.k;
  /** the light on it, for the layer over the arch: it is warmer and warmer as it counts; the blow at its end */
  readonly light = new Container({ label: "counterLight" });
  private readonly glow = spr("rl_glow", C.x, C.y);
  private readonly burst = spr("rl_vd_burst", C.x, C.y);
  private readonly hoop = middle(shock(), C.x, C.y);
  private readonly edge = middle(edge(), E.x, E.y);
  private readonly runner = spr("rl_fm_streak");
  /** how warm it is, 0..1, and how warm it is to be; s since a star's knock, since the last blow */
  private warm = 0;
  private heat = 0;
  private knock: number = K.knock.s;
  private last = Infinity;
  /** what it says is at stake now: it burns so hot, 0..1 */
  burns = 0;
  /** it is so for its edge, s since then or since it was over; the edge's light at that moment */
  private staked = false;
  private stakedT: number = E.outS;
  private edgeA = 0;
  private force = 1;
  private dyed = 0;
  /** the sum runs on the field: here it is only repeated, dimly */
  private echo = false;
  private readonly at = { d: 0, f: 0, whole: 0 };
  constructor() {
    super({ label: "counter" });
    this.position.set(C.x, C.y);
    this.gears = [spr("rl_gear_g", 0, C.gearY, C.gear), spr("rl_gear_g", 0, C.gearY, C.gear)];
    this.addChild(...this.gears);
    for (let i = 0; i < C.most; i++) {
      const bg = spr("rl_cell");
      this.addChild(bg);
      this.slots.push({ bg, open: i ? 0 : 1, from: 0, goal: i ? 0 : 1, t: 1, x: 0, glyph: 0, drop: 1, old: -1 });
    }
    this.icons = { video: spr("rl_fm_video"), key: spr("nt_key") };
    this.addChild(this.digits, this.icons.video, this.icons.key);
    this.icons.video.visible = this.icons.key.visible = false;
    this.count = 1;
    this.glow.tint = K.heat.color;
    this.hoop.tint = this.burst.tint = this.edge.tint = this.runner.tint = winLook.colors.warm;
    this.runner.anchor.set(0.9, 0.5); // not-look: the light's own middle in its picture
    for (const s of [this.glow, this.burst, this.hoop, this.edge, this.runner]) {
      s.blendMode = "add";
      s.visible = false;
      this.light.addChild(s);
    }
    this.light.eventMode = "none";
    this.place();
  }
  get value(): number {
    return this.roll.goal;
  }
  get speaks(): boolean {
    return this.said;
  }
  private fit(n: number): void {
    if (n === this.count) return;
    this.count = n;
    for (let i = 0; i < C.most; i++) {
      const s = this.slots[i], goal = i < n ? 1 : 0;
      if (s.goal === goal) continue;
      s.goal = goal;
      if (goal) s.old = -1;
      s.from = s.open;
      s.t = 0;
    }
  }
  set(v: number): void {
    this.leave(v);
    this.roll.set(v);
    this.fit(Math.min(C.most, long(v)));
    // at once: whoever sets it shows the same sum in this very frame
    this.place();
  }
  /** the sum that runs on the field: it is repeated here, dimly, until `set` says that it has come */
  follow(v: number): void {
    if (this.said) this.leave(v);
    this.roll.set(v);
    this.fit(Math.min(C.most, long(v)));
    this.echo = this.dirty = true;
  }
  /** rolls to a sum; resolves when it stands */
  to(v: number, s: number, ease: (u: number) => number): Promise<void> {
    this.leave(0);
    return this.roll.go(v, s, ease);
  }
  hurry(): void {
    this.roll.hurry();
  }
  /** what stood in the cell `i` */
  private keep(i: number): void {
    const s = this.slots[i];
    digitAt(this.roll.v, i, this.at);
    s.old = s.open > C.minOpen && s.goal ? (this.said ? s.glyph : this.at.d) : -1;
  }
  /** a sum in place of a word: its signs roll out of the cells, the sum's digits roll in */
  private leave(v: number): void {
    if (this.said) {
      for (let i = 0; i < C.most; i++) {
        const s = this.slots[i];
        this.keep(i);
        digitAt(v, i, this.at);
        // into the empty counter the whole sum has flown: nothing rolls in
        s.drop = !this.count || (i < long(v) && s.old === this.at.d) ? C.dropS : 0;
      }
    }
    this.hush();
  }
  private hush(): void {
    this.said = this.echo = false;
    this.icon = null;
    this.icons.video.visible = this.icons.key.visible = false;
    this.dirty = true;
  }
  /** a gift instead of a sum, a glyph a cell; said over another, only what differs falls in, and at once */
  say(glyphs: readonly Glyph[]): void {
    const over = this.said;
    for (let i = 0; i < C.most; i++) {
      this.keep(i);
      // what folds rolls out too: the rest of the old word is not read together with the new one
      if (i >= glyphs.length) this.slots[i].drop = 0;
    }
    this.hush();
    this.roll.set(0);
    this.said = true;
    glyphs.forEach((g, k) => {
      const i = glyphs.length - 1 - k, s = this.slots[i], sign = SIGNS.indexOf(g);
      const glyph = g === "video" || g === "key" ? PICS[g] : sign >= 0 ? SIGN0 + sign : Number(g);
      s.drop = s.old === glyph ? C.dropS : over ? 0 : -C.dropGap * (k + 1);
      s.glyph = glyph;
      if (g !== "video" && g !== "key") return;
      const pic = this.icons[g], w = pic.texture.width, h = pic.texture.height;
      this.icon = { s: pic, slot: i, t: s.drop, k: C.icon / Math.max(w, h) };
    });
    this.fit(glyphs.length);
  }
  /** something has flown into it: it leaps */
  punch(): void {
    this.hit = 0;
    this.top = C.punch.k;
  }
  /** a star has fallen into it while it counts; the whole sum stands still */
  tap(): void {
    if (this.roll.moving) this.knock = 0;
  }
  /** the sum stands: the last blow, `k`: how strong */
  finish(k: number): void {
    this.hit = 0;
    this.top = lerp(1, K.last.punch, k);
    this.last = 0;
    this.force = k;
  }
  /** the light on it: what is left of the heat, the blow */
  private shine(dt: number): void {
    const { glow, burst, hoop } = this, L = K.last, H = K.heat;
    this.heat = this.roll.moving && this.roll.goal > 0 ? lerp(H.low, 1, this.roll.share) : this.burns;
    this.warm = approach(this.warm, this.heat, 1 / (this.heat ? H.inS : H.outS), dt);
    this.last += dt;
    const blow = 1 - clamp01(this.last / L.burst.s), knock = bell(this.knock / K.knock.s), hot = Math.max(this.warm * (1 + knock / 4), blow * this.force);
    glow.visible = hot > 0.01; // not-look: under this it is not seen
    glow.alpha = H.a * Math.min(1, hot);
    glow.scale.set(H.kx, H.ky * (1 + knock / 4));
    const u = clamp01(this.last / L.burst.s), v = clamp01(this.last / L.hoop.s);
    burst.visible = u < 1;
    burst.scale.set(L.burst.k * this.force * outCubic(4 * u) * (1 + u / 4));
    burst.alpha = L.burst.a * blow ** 2;
    burst.rotation = L.burst.turn * u;
    hoop.visible = v < 1 && this.force >= L.ring;
    hoop.scale.set(lerp(L.hoop.from, L.hoop.to * this.force, outCubic(v)));
    hoop.alpha = (1 - v) ** 2;
    // a word keeps its colours: only a sum grows warm
    const hotter = this.echo ? -1 : this.said ? 0 : Math.min(1, this.warm);
    if (hotter === this.dyed) return;
    this.dyed = hotter;
    this.digits.tint = this.echo ? K.echo : mixTint(winLook.colors.white, H.tint, hotter);
    const tile = this.echo ? K.echo : mixTint(winLook.colors.white, H.tile, hotter);
    for (const s of this.slots) s.bg.tint = tile;
  }
  /** the chance it says is played for in this spin: light runs once round its edge, then the edge beats, the last time as the fourth reel strikes */
  private stake(dt: number): void {
    const { edge, runner } = this, on = this.burns > 0;
    if (on !== this.staked) {
      this.staked = on;
      this.stakedT = 0;
      this.edgeA = edge.alpha;
    } else if (!on && !edge.visible) return;
    this.stakedT += dt;
    const t = this.stakedT - E.wait, u = clamp01(t / E.runS), v = clamp01(this.stakedT / E.outS);
    edge.alpha = !on ? Math.max(this.edgeA * (1 - v), E.a * bell(v)) : t < E.runS ? E.a * u : lerp(E.low, E.a, (1 + Math.cos((TAU * (t - E.runS)) / E.beat)) / 2);
    edge.visible = on || v < 1;
    runner.visible = on && u > 0 && u < 1;
    if (runner.visible) this.run(u);
  }
  /** the light at the share `u` of its way round, from the middle of the upper edge to the right */
  private run(u: number): void {
    const { runner } = this, r = E.h / 2, half = E.w / 2 - r, bend = Math.PI * r, all = 4 * half + 2 * bend, d = ((u + half / all) % 1) * all, low = d >= 2 * half + bend, on = low ? d - 2 * half - bend : d, side = low ? -1 : 1, turn = Math.max(0, on - 2 * half) / r;
    // along a straight side, then round the end of it; the lower half is the upper one turned round
    runner.position.set(E.x + side * (Math.min(on, 2 * half) - half + r * Math.sin(turn)), E.y - side * r * Math.cos(turn));
    runner.rotation = turn + (low ? Math.PI : 0);
    runner.scale.set(E.tail[0] * (turn ? E.bend : 1), E.tail[1]);
    runner.alpha = Math.min(1, 4 * (1 - u)); // not-look: it goes out in the last quarter
  }
  step(dt: number): void {
    this.stake(dt);
    if (this.hit < C.punch.s || this.knock < K.knock.s) {
      this.hit += dt;
      this.knock += dt;
      this.scale.set(lerp(1, this.top, bell(Math.sqrt(clamp01(this.hit / C.punch.s))) ** 2) * (1 + K.knock.k * bell(this.knock / K.knock.s)));
    }
    this.shine(dt);
    // the sum stands somewhere else: nothing is read here, only the two wheels turn
    if (this.said && !this.count) {
      this.turn += dt * C.spin * K.idle;
      this.dirty = true;
    }
    if (this.roll.moving) {
      this.roll.step(dt);
      this.turn += dt * C.spin;
      this.fit(Math.min(C.most, long(this.roll.v)));
      this.dirty = true;
    }
    for (const s of this.slots) {
      if (s.open !== s.goal) {
        s.t += dt;
        const u = clamp01(s.t / (s.goal ? C.open : C.shut));
        s.open = u >= 1 ? s.goal : s.from + (s.goal - s.from) * (s.goal ? outBack(u) : u * u);
        this.dirty = true;
      }
      if (s.drop < C.dropS) {
        s.drop += dt;
        if (s.drop >= C.dropS && s.goal) s.old = -1;
        this.dirty = true;
      }
    }
    if (this.dirty) this.place();
  }
  private place(): void {
    this.dirty = false;
    let wide = 0;
    for (const s of this.slots) wide += s.open * C.step;
    let right = wide / 2;
    const D = this.digits, h = C.h / 2;
    D.begin();
    for (let i = 0; i < C.most; i++) {
      const s = this.slots[i], open = s.open;
      s.bg.visible = open > C.minOpen;
      s.x = right - (open * C.step) / 2;
      right -= open * C.step;
      if (!s.bg.visible) continue;
      s.bg.x = s.x;
      s.bg.scale.x = open;
      const k = C.digit * open, u = outBack(clamp01(s.drop / C.dropS)), y = C.dy - (s.goal ? C.roll * (1 - u) : 0);
      if (s.old >= 0) D.put(s.old, s.x, C.dy + C.roll * u, k, C.digit, -h, h);
      if (!s.goal && (this.said || s.old >= 0)) continue;
      if (this.said) {
        if (s.glyph >= 0) D.put(s.glyph, s.x, y, k, C.digit, -h, h);
        continue;
      }
      digitAt(this.roll.v, i, this.at);
      const { d, f } = this.at;
      // a cell that shuts takes its needless nought with it
      if (!s.goal && !d && !f) continue;
      D.put(d, s.x, y - f * C.roll, k, C.digit, -h, h);
      if (f > 0) D.put((d + 1) % SIGN0, s.x, y + (1 - f) * C.roll, k, C.digit, -h, h);
    }
    D.end();
    if (this.icon) {
      const { s, slot, k } = this.icon, u = outQuad(clamp01(this.slots[slot].drop / C.dropS));
      s.visible = u > 0;
      s.x = this.slots[slot].x;
      s.scale.set(k * u);
    }
    this.gears[0].x = -wide / 2 - C.gearX;
    this.gears[1].x = wide / 2 + C.gearX;
    this.gears[0].rotation = (this.turn - wide) / C.gearR;
    this.gears[1].rotation = (wide - this.turn) / C.gearR;
  }
}
