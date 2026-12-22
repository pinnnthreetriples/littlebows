// The rare moment of «Барабаны»: a video has come. The field goes dark, the winning pictures fly together into a golden clockwork lens, it
// strains three times and bursts open, and the screen comes out through it in a storm of light and film. And the three ways it goes: wound
// up into a reel and off to the chat, melted into a key, or shut behind the lens' blades and gone in smoke, as in a conjurer's trick.
// Built once, ahead; every move is a function of its time, so a slow frame only lands further along.
import { Container, Mesh, MeshGeometry, Sprite, Texture } from "pixi.js";
import { haptic } from "../../core/telegram";
import type { ArtName } from "../../design/art";
import { ONE, reelsLook } from "../../design/parts/reels";
import { bell, clamp01, inCubic, lerp, outBack, outCubic, outQuad, smooth, TAU } from "../../fx/curves";
import { type Emitter, scaled } from "../../fx/particles";
import { rays } from "../../fx/textures";
import { words } from "../../i18n/reels/ru";
import type { Card } from "./card";
import type { Fate } from "./film";
import { burst, middle, part, spr, tapRing, word } from "./parts";

const P = reelsLook.film.premiere, L = P.lens, I = P.icons, B = P.beat, O = P.open, H = P.hero, V = P.ribbon, K = P.keep, S = P.sell, G = P.gone, W = reelsLook.stage.w;

/** a film ribbon: tiles of one picture along a wave, their corners moved in place */
class Ribbon extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  constructor(private readonly phase: number, private readonly side: 1 | -1) {
    const n = V.tiles, uvs = new Float32Array(n * 8), idx = new Uint32Array(n * 6); // not-look: four corners, two triangles a tile
    for (let i = 0, k = 0; i < n; i++) {
      const v = i * 4, l = (i % V.cut) / V.cut, r = l + 1 / V.cut; // not-look: a tile shows one `cut` of the picture's length
      uvs.set([l, 0, r, 0, r, 1, l, 1], v * 2);
      for (const c of [v, v + 1, v + 2, v, v + 2, v + 3]) idx[k++] = c;
    }
    const geometry = new MeshGeometry({ positions: new Float32Array(n * 8), uvs, indices: idx }); // not-look: as above
    geometry.batchMode = "batch";
    super({ geometry, texture: part("rl_vd_strip"), label: "ribbon" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
  }
  /** `grow`: how much of it has come out of the point it comes from; `t`: the time of its wave */
  lay(grow: number, t: number): void {
    const p = this.pos, n = V.tiles, reach = V.reach * grow, wave = V.amp * Math.min(1, grow);
    let x0 = 0, y0 = 0, nx0 = 0, ny0 = 0;
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * 2 - 1, far = Math.abs(u), a = u * V.waves + this.phase - t * V.flow;
      const x = u * reach, y = this.side * (V.slope * u * grow + Math.sin(a) * wave * (V.calm + (1 - V.calm) * far));
      const dx = reach * 2, dy = this.side * (V.slope * 2 * grow + Math.cos(a) * V.waves * wave * 2), long = Math.hypot(dx, dy) || 1;
      const twist = (V.h / 2) * (V.thin + (1 - V.thin) * Math.cos(u * V.twists + this.phase + t * V.turn)), nx = (-dy / long) * twist, ny = (dx / long) * twist;
      if (i) {
        const o = (i - 1) * 8; // not-look: the tile's four corners
        p[o] = x0 - nx0;
        p[o + 1] = y0 - ny0;
        p[o + 2] = x - nx;
        p[o + 3] = y - ny;
        p[o + 4] = x + nx;
        p[o + 4 + 1] = y + ny;
        p[o + 4 + 2] = x0 + nx0;
        p[o + 4 + 3] = y0 + ny0;
      }
      x0 = x;
      y0 = y;
      nx0 = nx;
      ny0 = ny;
    }
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}

export interface PremiereHost {
  sparks: Emitter; flakes: Emitter; shake: (y: number, s: number) => void;
  /** the screen with the video in it, and its card */
  screen: Container; card: Card;
  /** it stands at its place: the choice may come up; the key has reached the counter; it is over */
  settled: () => void; key: () => void; over: (f: Fate) => void;
}
type Act = "none" | "show" | "rest" | Fate;

export class Premiere {
  /** under the screen */
  readonly back = new Container({ label: "filmBack" });
  /** over the screen */
  readonly lens = new Container({ label: "lens" });
  readonly front = new Container({ label: "filmFront" });
  private readonly veil = middle(Texture.WHITE);
  private readonly fan: Sprite;
  private readonly burstBack = spr("rl_vd_burst");
  private readonly ribbons = [new Ribbon(0, 1), new Ribbon(V.shift, -1)];
  private readonly blades: Sprite[] = [];
  private readonly ring = spr("rl_vd_iris");
  private readonly seam = spr("rl_glow");
  private readonly icons: Sprite[];
  private readonly from = Array.from({ length: I.n }, () => ({ x: 0, y: 0 }));
  private readonly reel = spr("rl_vd_reel");
  private readonly key = spr("nt_key");
  private readonly shards: Sprite[];
  private readonly flash = middle(Texture.WHITE);
  private readonly flare = spr("rl_vd_burst");
  private readonly hoops = [middle(tapRing()), middle(tapRing())];
  private title: ReturnType<typeof word> | null = null;
  private act: Act = "none";
  private t = 0;
  private was = 0;
  /** the time of what never stops: the rays, the ribbons' wave */
  private clock = 0;
  private hurried = false;
  private count = 0;
  /** the middle of the field, how much everything shrinks on a short phone */
  private mid = { x: W / 2, y: 0 };
  private fit = 1;
  private home = { x: 0, y: 0 };
  /** where the screen stood when it was let go */
  private at = { x: 0, y: 0, turn: 0 };
  private blow = { x: 0, y: 0, t: -1 };
  constructor(private readonly h: PremiereHost) {
    this.veil.tint = P.veil.color;
    this.fan = middle(rays("reels", "gold7", 1));
    this.fan.setSize(P.rays.r * 2);
    this.back.addChild(this.veil, this.fan, this.burstBack, ...this.ribbons);
    const X = L.blade, tex = part("rl_vd_blade");
    for (let i = 0; i < L.n; i++) {
      const b = new Sprite(tex);
      b.anchor.set((X.px + X.ox) / tex.width, (X.py + X.oy) / tex.height);
      this.blades.push(b);
    }
    this.icons = this.from.map(() => spr("ic_video"));
    this.lens.addChild(...this.blades, this.ring);
    this.shards = Array.from({ length: S.shards.n }, (_, i) => spr(S.shards.arts[i % S.shards.arts.length]));
    this.seam.tint = L.seam.tint;
    for (const s of [this.fan, this.burstBack, this.seam, this.flash, this.flare, ...this.hoops]) s.blendMode = "add";
    this.flash.tint = P.flash.tint;
    this.front.addChild(...this.icons, ...this.shards, this.reel, this.key, this.seam, this.flare, ...this.hoops, this.flash);
    for (const c of [this.back, this.lens, this.front]) c.eventMode = "none";
    this.hide();
  }
  steps(): (() => void)[] {
    return [() => {
      this.title = word(words.video, "win", H.title.w / H.title.k, H.title.k);
      this.title.visible = false;
      this.front.addChildAt(this.title, 0);
    }];
  }
  private hide(): void {
    this.back.visible = this.lens.visible = this.front.visible = false;
    for (const c of this.front.children) c.visible = false;
    for (const r of this.ribbons) r.visible = false;
    this.fan.visible = this.burstBack.visible = false;
  }
  get playing(): boolean {
    return this.act === "show";
  }
  /** a tap: the rest of the way in goes quicker */
  hurry(): void {
    if (this.act === "show") this.hurried = true;
  }

  // ---- the way in ----
  begin(cells: readonly { x: number; y: number }[], home: { x: number; y: number }, top: number, floor: number): void {
    this.hide();
    this.act = "show";
    this.t = this.was = 0;
    this.hurried = false;
    this.blow.t = -1;
    this.fit = Math.min(1, (floor - top) / P.tall);
    this.mid.y = (top + floor) / 2 + P.down;
    this.home.x = home.x;
    this.home.y = home.y;
    this.back.visible = this.lens.visible = this.front.visible = true;
    for (const s of [this.veil, this.flash]) {
      s.position.set(W / 2, (top + floor) / 2);
      s.setSize(W, floor - top + 2 * reelsLook.paper.above);
    }
    this.veil.alpha = 0;
    this.count = Math.min(I.n, cells.length);
    for (let i = 0; i < this.count; i++) {
      this.from[i].x = cells[i].x;
      this.from[i].y = cells[i].y;
      this.icons[i].visible = true;
    }
    this.h.screen.visible = false;
    this.lens.visible = false;
    haptic("press");
  }
  private gone(at: number): boolean {
    return this.was < at && this.t >= at;
  }
  step(dt: number): void {
    if (this.act === "none") return;
    this.clock += dt;
    const d = this.hurried && this.act === "show" ? dt * P.hurry : dt;
    this.was = this.t;
    this.t += d;
    if (this.act === "show") this.come();
    else if (this.act === "keep") this.wind();
    else if (this.act === "sell") this.melt();
    else if (this.act === "gone") this.conjure();
    this.air(d);
  }
  /** what goes on by itself: the rays turn, the ribbons wave, the light of the last blow dies away */
  private air(dt: number): void {
    this.fan.rotation = this.clock * P.rays.turn;
    this.burstBack.rotation = -this.clock * P.rays.turn / 2;
    if (this.blow.t < 0) return;
    this.blow.t += dt;
    const F = P.flash, R = P.hoop, u = clamp01(this.blow.t / F.s), f = clamp01(this.blow.t / P.flare.s);
    this.flash.alpha = F.a * (1 - u) * (1 - u);
    this.flare.scale.set(lerp(P.flare.from, P.flare.to, outCubic(f)) * this.fit);
    this.flare.alpha = 1 - f * f;
    this.flare.rotation = f * P.flare.turn;
    for (let i = 0; i < this.hoops.length; i++) {
      const h = this.hoops[i], r = clamp01((this.blow.t - i * R.lag) / R.s);
      h.scale.set(lerp(R.from, R.to, outCubic(r)) * this.fit);
      h.alpha = R.a * (1 - r);
      h.visible = r > 0 && r < 1;
    }
    this.flash.visible = u < 1;
    this.flare.visible = f < 1;
    if (u >= 1 && f >= 1 && this.blow.t > R.s + R.lag) this.blow.t = -1;
  }
  private bang(x: number, y: number, power: number): void {
    this.blow.t = 0;
    for (const s of [this.flare, ...this.hoops]) s.position.set(x, y);
    this.h.shake(P.shake.y * power, P.shake.s);
    haptic("big");
  }
  /** the lens: its size, its turn, how far its blades stand open (0 is shut) */
  private pose(x: number, y: number, k: number, turn: number, open: number, spin: number): void {
    const X = L.blade;
    this.lens.position.set(x, y);
    this.lens.scale.set(k);
    this.ring.rotation = turn;
    for (let i = 0; i < L.n; i++) {
      const b = this.blades[i], a = (i / L.n) * TAU + spin, c = Math.cos(a), s = Math.sin(a), out = 1 + X.out * open;
      b.position.set((X.px * c - X.py * s) * out, (X.px * s + X.py * c) * out);
      b.rotation = a + X.swing * open;
      b.scale.set(lerp(1, X.small, open));
      b.visible = open < 1;
    }
  }
  /** the ribbons come out of (x, y) */
  private stream(x: number, y: number, grow: number, k: number): void {
    for (const r of this.ribbons) {
      r.visible = grow > P.least;
      if (!r.visible) continue;
      r.position.set(x, y);
      r.scale.set(k);
      r.lay(grow, this.clock);
    }
  }
  private come(): void {
    const { t } = this, { x, y } = this.mid, C = P.at, k = this.fit, { screen, card } = this.h;
    this.veil.alpha = P.veil.a * smooth(0, P.veil.inS, t) * lerp(1, P.veil.rest, smooth(C.home, C.end, t));
    // the pictures of the win fly together
    for (let i = 0; i < this.count; i++) {
      const s = this.icons[i], a = i * I.lag, u = clamp01((t - a) / I.s), f = this.from[i], e = u * u * (3 - 2 * u);
      const turn = I.swirl * bell(u), dx = (f.x - x) * (1 - e), dy = (f.y - y) * (1 - e), c = Math.cos(turn * (1 - u)), n = Math.sin(turn * (1 - u));
      s.position.set(x + dx * c - dy * n, y + dx * n + dy * c - I.up * bell(u));
      s.scale.set(lerp(I.k, I.end, inCubic(u)) * (1 + I.grow * bell(u)));
      s.rotation = I.turn * e;
      s.visible = u < 1;
      if (this.gone(a + I.s)) this.arrive(x, y);
      else if (u > 0 && u < 1 && Math.floor(t / I.trail) !== Math.floor(this.was / I.trail)) burst(this.h.sparks, s.x, s.y, I.sparks);
    }
    // the lens rises, beats, bursts open, and flies past the eye
    const rise = clamp01((t - C.lens) / L.riseS), charge = clamp01((t - C.beat) / (C.bang - C.beat)), past = clamp01((t - C.bang) / O.s);
    this.lens.visible = rise > 0 && past < 1;
    if (this.lens.visible) {
      let open = 0;
      for (let i = 0; i < B.n; i++) open = Math.max(open, (B.open + i * B.more) * bell((t - C.beat - i * B.every) / B.s));
      const shiver = B.shiver * charge * Math.sin(t * B.hz), breath = 1 + B.swell * open - O.breath * smooth(C.bang - O.breathS, C.bang, t);
      const grown = 1 + (O.grow - 1) * past * past;
      this.pose(x + shiver, y, k * L.k * lerp(L.from, 1, outBack(rise)) * breath * grown, L.turn * (1 - outCubic(rise)) + charge * charge * L.charge + past * L.fling, Math.max(open, outQuad(past / O.blades)), -L.turn * (1 - outCubic(rise)) / 2);
      this.lens.alpha = clamp01(rise * 4) * (1 - inCubic(past));
      this.seam.visible = t > C.beat - B.s && past < 1;
      this.seam.position.set(x, y);
      this.seam.scale.set(k * lerp(L.seam.from, L.seam.to, charge) * (1 + open * L.seam.beat));
      this.seam.alpha = clamp01(charge * L.seam.a + open * 2) * (1 - past);
      // light gathers behind it, blow by blow
      this.fan.visible = charge > 0;
      this.fan.position.set(x, y);
      this.fan.alpha = P.rays.a * P.rays.charge * charge * (1 - open);
    } else this.seam.visible = false;
    for (let i = 0; i < B.n; i++) if (this.gone(C.beat + i * B.every)) this.thump(x, y, i);
    if (this.gone(C.bang)) this.premiere(x, y);
    if (t < C.bang) return;
    // the screen comes through it, stands large in the light, then goes home
    const s = t - C.bang, come = clamp01(s / H.s), go = smooth(C.home, C.end, t), live = t - C.bang - H.s;
    const big = lerp(H.from, H.k, outBack(come, H.over)) * k * (1 + H.breath * Math.sin(Math.max(0, live) * H.hz));
    screen.visible = true;
    card.turn((1 - outCubic(clamp01(s / H.turnS))) * H.turns * TAU);
    screen.scale.set(lerp(big, 1, go) * (1 + H.dip * bell(go)));
    screen.position.set(lerp(x, this.home.x, go), lerp(y, this.home.y, go) - H.up * bell(go));
    screen.rotation = H.sway * Math.sin(Math.max(0, live) * H.swayHz) * (1 - go);
    const light = lerp(P.rays.charge, 1, smooth(0, H.lightS, s)) * (1 - go);
    this.fan.visible = this.burstBack.visible = light > 0;
    this.fan.position.set(x, y);
    this.burstBack.position.set(x, y);
    this.fan.alpha = P.rays.a * light;
    this.burstBack.alpha = P.rays.burstA * light;
    this.burstBack.scale.set(P.rays.burst * k * (1 + H.breath * Math.sin(live * H.hz)));
    this.stream(screen.x, screen.y, outCubic(clamp01(s / V.s)) * (1 - inCubic(go)), k);
    const w = this.title, T = H.title, a = clamp01((s - T.at) / T.s);
    if (w) {
      w.visible = a > 0 && go < 1;
      w.position.set(x, y - T.y * k);
      w.alpha = clamp01(a * 3) * (1 - clamp01(go * 3));
      w.scale.set(T.k * k * lerp(T.from, 1, outBack(a, T.over)));
      if (this.gone(C.bang + T.at + T.s / 2)) burst(this.h.sparks, x, y - T.y * k, T.sparks, T.w);
    }
    if (t < C.end) return;
    screen.scale.set(ONE.x);
    screen.rotation = 0;
    screen.position.copyFrom(this.home);
    this.act = "rest";
    this.stream(x, y, 0, k);
    this.fan.visible = this.burstBack.visible = false;
    if (w) w.visible = false;
    burst(this.h.sparks, this.home.x, this.home.y, H.land.sparks, H.land.w);
    this.h.shake(H.land.shake, H.land.s);
    haptic("land");
    this.h.settled();
  }
  private arrive(x: number, y: number): void {
    haptic("tick");
    burst(this.h.sparks, x, y, I.hit);
  }
  private thump(x: number, y: number, i: number): void {
    haptic(i === B.n - 1 ? "land" : "press");
    this.h.shake(P.shake.beat, B.s);
    burst(this.h.sparks, x, y, B.sparks);
  }
  private premiere(x: number, y: number): void {
    this.bang(x, y, 1);
    this.h.card.peek.play();
    this.smoke(x, y, O.smoke);
    this.glitter(x, y, O.stars);
    burst(this.h.sparks, x, y, O.sparks);
  }
  /** thick puffs thrown out in a ring */
  private smoke(x: number, y: number, { n, v: speed, r }: { n: number; v: number; r: number }): void {
    const M = P.smoke, e = this.h.flakes;
    for (let i = 0, all = scaled(n); i < all; i++) {
      const a = ((i + Math.random()) / all) * TAU, v = speed * (0.35 + Math.random()); // not-look: a share of the look's speed
      e.add({
        art: `rl_vd_smoke${i % 4}` as ArtName, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: Math.cos(a) * v, vy: Math.sin(a) * v - M.up, g: M.g, drag: M.drag, vr: (Math.random() - 0.5) * M.turn,
        size: lerp(M.size, M.sizeMax, Math.random()) * this.fit, life: M.life * (0.5 + Math.random() / 2), grow: M.grow, alpha: M.alpha, fade: M.fade, tint: M.colors[i % M.colors.length],
      });
    }
  }
  /** gold stars and small gears that rise and come down slowly, turning in the light */
  private glitter(x: number, y: number, n: number): void {
    const M = P.glitter, e = this.h.flakes;
    for (let i = 0, all = scaled(n); i < all; i++) {
      const a = Math.random() * TAU, v = M.v * (0.3 + Math.random()); // not-look: a share of the look's speed
      e.add({ art: M.arts[i % M.arts.length], x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - M.up, g: M.g, drag: M.drag, vf: lerp(M.flip, M.flipMax, Math.random()), sway: M.sway, size: lerp(M.size, M.sizeMax, Math.random()), life: M.life * (0.5 + Math.random() / 2), fade: M.fade });
    }
  }

  // ---- the ways out ----
  leave(f: Fate): void {
    const { screen } = this.h;
    this.act = f;
    this.t = this.was = 0;
    this.at.x = screen.x;
    this.at.y = screen.y;
    this.at.turn = screen.rotation;
  }
  private lift(from: number, s: number): void {
    this.veil.alpha = P.veil.a * P.veil.rest * (1 - smooth(from, from + s, this.t));
  }
  private finish(f: Fate): void {
    this.act = "none";
    this.hide();
    this.h.over(f);
  }
  /** kept: the video is wound up into a golden reel, which spins up and shoots off to the chat */
  private wind(): void {
    const { t, at } = this, { screen, card } = this.h, u = clamp01(t / K.rollS), e = u * u * (3 - 2 * u), x = lerp(at.x, K.x, e), y = at.y - K.up * bell(u);
    screen.visible = u < 1;
    card.turn(e * K.turns * TAU);
    screen.scale.set(lerp(1, K.k, e));
    screen.position.set(x, y);
    screen.rotation = at.turn * (1 - e);
    const born = clamp01((t - K.reelAt) / K.reelS), out = clamp01((t - K.goAt) / K.goS), pull = bell(clamp01((t - K.goAt + K.pullS) / (K.pullS * 2)));
    // the film runs out of the light on both sides into the reel
    const band = smooth(K.ribbonFrom, K.ribbonAt, t) * (1 - smooth(K.ribbonAt, K.goAt - K.pullS, t));
    this.stream(x, y, band * K.band, K.bandK);
    this.reel.visible = born > 0 && out < 1;
    const q = out * out;
    this.reel.position.set(lerp(x, K.toX, q) + K.pull * pull * (1 - out), y - K.arc * Math.sin(out * Math.PI * K.bow) + K.drop * q);
    this.reel.scale.set(K.reelK * outBack(born, K.over) * (1 + K.beat * band * Math.sin(t * K.beatHz)) * lerp(1, K.end, q));
    this.reel.rotation = -(t * t) * K.spin;
    if (this.gone(K.reelAt)) burst(this.h.sparks, x, y, K.sparks);
    if (this.gone(K.goAt - K.pullS)) {
      this.bang(x, y, K.power);
      this.glitter(x, y, K.stars);
      haptic("win");
    }
    if (out > 0 && out < 1 && Math.floor(t / I.trail) !== Math.floor(this.was / I.trail)) burst(this.h.sparks, this.reel.x, this.reel.y, K.trail);
    this.lift(K.goAt, K.goS);
    if (t > K.end2) this.finish("keep");
  }
  /** sold: the card spins till it bursts into gold, the gold runs together into a key, and the key flies up to the counter */
  private melt(): void {
    const { t, at } = this, { screen, card } = this.h, u = clamp01(t / S.spinS), e = u ** S.power, D = S.shards, x = lerp(at.x, S.at, smooth(0, S.spinS, t)), y = at.y - S.up * smooth(0, S.spinS, t);
    screen.visible = u < 1;
    card.turn(e * S.turns * TAU);
    screen.scale.set(lerp(1, S.k, e));
    screen.position.set(x, y);
    screen.rotation = at.turn * (1 - u);
    if (this.gone(S.spinS)) {
      this.bang(x, y, S.power2);
      burst(this.h.sparks, x, y, S.sparks);
    }
    const s = t - S.spinS, o = clamp01(s / D.outS), i = clamp01((s - D.outS - D.hold) / D.inS), far = D.r * outCubic(o) * (1 - i * i);
    for (let n = 0; n < D.n; n++) {
      const g = this.shards[n], a = (n / D.n) * TAU + s * D.turn + i * D.swirl, r = far * (n % 2 ? 1 : D.near);
      g.visible = s > 0 && i < 1;
      g.position.set(x + Math.cos(a) * r, y + Math.sin(a) * r * D.flat);
      g.scale.set(D.k * outBack(o) * (1 - i / 2));
      g.rotation = s * D.spin * (n % 2 ? 1 : -1);
    }
    const born = S.spinS + D.outS + D.hold + D.inS;
    if (this.gone(born)) {
      this.bang(x, y, S.power2);
      this.glitter(x, y, S.stars);
      haptic("win");
    }
    const b = clamp01((t - born) / S.bornS), f = clamp01((t - S.flyAt) / S.flyS), q = f * f, glow = b * (1 - f);
    this.key.visible = b > 0 && f < 1;
    this.key.position.set(lerp(x, S.toX, q) + S.arc * bell(f), lerp(y, S.toY, q));
    this.key.scale.set(S.key * outBack(b, S.over) * lerp(1, S.end, q));
    this.key.rotation = S.tilt * (1 - outCubic(b)) + S.sway * Math.sin((t - born) * S.swayHz) * (1 - f) - f * S.whirl;
    this.burstBack.visible = this.fan.visible = glow > 0;
    this.burstBack.position.copyFrom(this.key);
    this.fan.position.copyFrom(this.key);
    this.burstBack.scale.set(S.light * b);
    this.burstBack.alpha = glow;
    this.fan.alpha = P.rays.a * glow;
    if (f > 0 && f < 1 && Math.floor(t / I.trail) !== Math.floor(this.was / I.trail)) burst(this.h.sparks, this.key.x, this.key.y, S.trail);
    if (this.gone(S.flyAt + S.flyS)) {
      burst(this.h.sparks, S.toX, S.toY, S.land);
      haptic("land");
      this.h.key();
    }
    this.lift(S.flyAt, S.flyS);
    if (t > S.flyAt + S.flyS + S.stay) this.finish("sell");
  }
  /** nobody chose: the lens comes back, shuts its blades over the video, whirls into a point, a beat of nothing, and a cloud of smoke */
  private conjure(): void {
    const { t, at } = this, { screen, card } = this.h, { x, y } = at, come = clamp01(t / G.comeS), shut = clamp01((t - G.shutAt) / G.shutS), whirl = clamp01((t - G.whirlAt) / (G.point - G.whirlAt)), w = inCubic(whirl);
    screen.visible = shut < 1;
    screen.scale.set(lerp(1, G.small, smooth(0, G.shutAt + G.shutS, t)) * (1 + G.breath * bell(t / G.comeS)));
    card.turn(smooth(0, G.shutAt + G.shutS, t) * G.turns * TAU);
    screen.rotation = at.turn * (1 - come);
    this.lens.visible = whirl < 1;
    if (this.lens.visible) {
      this.pose(x, y, lerp(lerp(G.from, G.k, outCubic(come)), G.last, w), -G.turn * (1 - outCubic(come)) + G.spin * w, 1 - inCubic(shut), G.spin * w);
      this.lens.alpha = clamp01(come * 2);
    }
    if (this.gone(G.shutAt + G.shutS)) {
      haptic("land");
      this.h.shake(P.shake.beat, B.s);
      this.h.card.peek.stop();
      burst(this.h.sparks, x, y, G.clack);
    }
    this.seam.visible = whirl > 0 && t < G.poof;
    this.seam.position.copyFrom(at);
    this.seam.scale.set(lerp(G.seam, G.seamEnd, whirl));
    this.seam.alpha = whirl;
    if (this.gone(G.poof)) {
      this.bang(x, y, 1);
      this.smoke(x, y, G.smoke);
      this.glitter(x, y, G.stars);
      burst(this.h.sparks, x, y, G.sparks);
    }
    this.lift(G.poof + G.stay, G.liftS);
    if (t > G.poof + G.stay + G.liftS) this.finish("gone");
  }
}
