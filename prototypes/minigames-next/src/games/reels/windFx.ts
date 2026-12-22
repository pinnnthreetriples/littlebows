// What «Завод» looks like: the cog and key stamped under a finger, the stars that fly from it to the lamps, the jewels round the emerald, the
// cogs that rise from behind the console, the light at a stage and the climax. Everything is made once; a tap only writes where a piece starts
// and how old it is, and `step` moves it: no tween and no new sprite for a touch of the page.
import { Container, Sprite, Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { approach } from "../../fx/curves";
import { Emitter, scaled } from "../../fx/particles";
import type { Desk } from "./desk";
import { bake, middle, round, spr } from "./parts";

const W = reelsLook.wind, F = W.fx, DESK = reelsLook.console, ARCH = reelsLook.arch.bulbs.length;
const STAGE = reelsLook.stage.w, TURN = Math.PI * 2;

const clamp = (u: number): number => (u < 0 ? 0 : u > 1 ? 1 : u);
const outCubic = (u: number): number => 1 - (1 - u) ** 3;
/** up to `over` and back to 1 */
const pop = (u: number, from: number, over: number): number => (u < 0.6 ? from + (over - from) * outCubic(u / 0.6) : over + (1 - over) * ((u - 0.6) / 0.4)); // not-look: the top of the leap at three fifths of the way

const shockTex = (): Texture => {
  const S = F.shock, s = 2 * (S.r + S.line / 2 + S.edge + S.pad);
  return bake("rl:windShock", s, s, (c) => {
    for (let i = 0; i < 2; i++) { // not-look: the dark rim, then the gold on it
      c.beginPath();
      c.arc(s / 2, s / 2, S.r, 0, TURN);
      c.lineWidth = i ? S.line : S.line + 2 * S.edge;
      c.strokeStyle = i ? S.gold : S.rim;
      c.stroke();
    }
  });
};
/** a jewel of the crown in its gold seat; `tone` -1: out */
const jewelTex = (tone: number): Texture => {
  const C = F.crown, r = C.size / 2;
  return bake(`rl:windJewel:${tone}`, C.size, C.size, (c) => {
    round(c, r, r, r, C.rim);
    round(c, r, r, r * 0.86, C.gold); // not-look: the seat's ring
    round(c, r, r, r * 0.68, C.rim); // not-look: as above
    const colors = tone < 0 ? C.off : C.on[tone], g = c.createRadialGradient(r * 0.78, r * 0.7, 0, r, r, r * 0.62); // not-look: where the light sits in the stone
    for (let i = 0; i < colors.length; i++) g.addColorStop(i / (colors.length - 1), colors[i]);
    round(c, r, r, r * 0.62, g); // not-look: the stone in its seat
  });
};
const raysTex = (): Texture => {
  const R = F.rays, r = R.r;
  return bake("rl:windRays", 2 * r, 2 * r, (c) => {
    const g = c.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0.2, R.color); // not-look: the rays are full under the plate
    g.addColorStop(1, R.edge);
    c.fillStyle = g;
    for (let i = 0; i < R.n; i++) {
      c.beginPath();
      c.moveTo(r, r);
      c.arc(r, r, r, (i / R.n) * TURN, ((i + 0.5) / R.n) * TURN);
      c.fill();
    }
  });
};

interface Stamp { box: Container; key: Sprite; ring: Sprite; t: number; k: number }
interface Flyer { star: Sprite; trail: Sprite; x0: number; y0: number; cx: number; cy: number; x1: number; y1: number; t: number }
interface Pop { glow: Sprite; star: Sprite; t: number }
interface Cog { box: Container; wheel: Sprite; shade: Sprite; side: number; small: boolean }

export interface FxHost { over: Container; lights: Container; desk: Desk; bulbs: readonly Sprite[] }

export class WindFx {
  private readonly stamps: Stamp[] = [];
  private readonly flyers: Flyer[] = [];
  private readonly pops: Pop[] = [];
  private readonly cogs: Cog[] = [];
  private readonly jewels: { box: Container; on: Sprite; t: number; lit: boolean; k: number }[] = [];
  private readonly crown = new Container({ label: "windCrown" });
  private readonly shards = new Emitter();
  private readonly veil = middle(Texture.WHITE);
  private readonly flash = middle(Texture.WHITE);
  private readonly sweep: Sprite;
  private readonly blast: Sprite;
  private readonly lampX = new Float32Array(2 * W.full);
  private readonly lampY = new Float32Array(2 * W.full);
  private rays: Sprite | null = null;
  private readonly trim: Sprite[] = [];
  private trimKey: Sprite | null = null;
  private stampAt = 0;
  private flyAt = 0;
  private popAt = 0;
  private top = 0;
  private tall = 0;
  private deskY = 0;
  private punch = -1;
  private sweepT = -1;
  private blastT = -1;
  private drawn = -1;
  private rise: number = F.cogs.rise[0];
  private riseV = 0;
  private kick = 0;
  private turn = 0;
  private clock = 0;
  /** anything of its own still moves */
  private hot = false;

  constructor(private readonly h: FxHost) {
    const S = F.stamp;
    this.veil.tint = F.veil.color;
    this.flash.tint = F.flash.color;
    this.sweep = spr("rl_glow", STAGE / 2);
    this.sweep.tint = F.sweep.tint;
    this.blast = middle(shockTex());
    for (const s of [this.veil, this.flash, this.sweep, this.blast]) {
      s.alpha = 0;
      s.visible = false;
    }
    this.veil.anchor.set(0);
    this.flash.anchor.set(0);
    h.over.addChild(this.veil, this.sweep);
    // two cogs a side that mesh: a big gold one and a small copper one, each with its shadow
    for (let i = 0; i < 4; i++) { // not-look: two sides, two cogs
      const side = i < 2 ? 1 : -1, small = i % 2 === 1, art = small ? "rl_big_c" : "rl_big_g", box = new Container({ label: "windCog" });
      const shade = spr(art, F.cogs.dx, F.cogs.dy), wheel = spr(art);
      shade.tint = F.cogs.shadow;
      shade.alpha = F.cogs.shadowA;
      box.addChild(shade, wheel);
      box.scale.set(small ? F.cogs.smallK : F.cogs.k);
      box.visible = false;
      h.over.addChild(box);
      this.cogs.push({ box, wheel, shade, side, small });
    }
    const C = F.crown;
    for (let n = 0; n < W.full; n++) {
      const a = ((C.from + ((C.to - C.from) * n) / (W.full - 1)) * Math.PI) / 180, box = new Container(); // not-look: degrees
      box.position.set(DESK.gem.x + Math.cos(a) * C.r, DESK.gem.y + Math.sin(a) * C.r);
      const big = n + 1 === W.full || (W.stages as readonly number[]).includes(n + 1), tone = n < W.stages[0] ? 0 : n < W.stages[1] ? 1 : 2;
      const on = middle(jewelTex(tone)), k = big ? C.big : 1;
      on.alpha = 0;
      box.addChild(middle(jewelTex(-1)), on);
      box.scale.set(k);
      this.crown.addChild(box);
      this.jewels.push({ box, on, t: 1, lit: false, k });
    }
    this.crown.visible = false;
    this.crown.eventMode = "none";
    h.desk.addChild(this.crown);
    const flyers = new Container({ label: "windFlyers" }), trails = new Container({ label: "windTrails" }), glows = new Container({ label: "windGlows" });
    for (let i = 0; i < S.n; i++) {
      const box = new Container({ label: "windStamp" }), shade = spr("rl_big_g", 0, S.shadowDy), cog = spr("rl_big_g"), key = spr("rl_wkey", 0, 0, S.keyK), ring = middle(shockTex());
      shade.tint = S.shadow;
      shade.alpha = S.shadowA;
      box.addChild(shade, cog, key);
      box.visible = ring.visible = false;
      flyers.addChild(ring, box);
      this.stamps.push({ box, key, ring, t: -1, k: 1 });
    }
    for (let i = 0; i < F.fly.n; i++) {
      const trail = spr("rl_glow"), star = spr("rl_star");
      trail.tint = F.fly.tint;
      trail.visible = star.visible = false;
      trails.addChild(trail);
      flyers.addChild(star);
      this.flyers.push({ star, trail, x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0, t: -1 });
    }
    for (let i = 0; i < F.pop.n; i++) {
      const glow = spr("rl_glow"), star = spr("rl_star");
      glow.tint = F.pop.tint;
      glow.blendMode = "add";
      glow.visible = star.visible = false;
      glows.addChild(glow);
      flyers.addChild(star);
      this.pops.push({ glow, star, t: -1 });
    }
    // what is added to the picture goes with the lamps before it, the rest after: one draw call each
    h.lights.addChild(glows, this.flash, this.blast, trails, flyers, this.shards);
  }
  /** `peak`: the plate of the full wind; it gets its rays, its cogs and the key over it */
  dress(peak: Container): void {
    const P = F.peak;
    this.rays = middle(raysTex(), 0, 0, F.rays.k);
    for (let side = -1; side <= 1; side += 2) { // not-look: left and right
      const c = spr("rl_big_g", side * P.cogX, 0, P.cogK);
      peak.addChildAt(c, 0); // behind the plate: they peek above and under it
      this.trim.push(c);
    }
    peak.addChildAt(this.rays, 0);
    this.trimKey = spr("rl_wkey", 0, P.keyY, P.keyK);
    peak.addChild(this.trimKey);
  }
  place(top: number, tall: number): void {
    this.top = top;
    this.tall = tall;
    this.deskY = top + tall - DESK.over;
    for (const s of [this.veil, this.flash]) {
      s.position.set(0, top);
      s.setSize(STAGE, tall);
    }
    const bulbs = this.h.bulbs;
    for (let i = 0; i < bulbs.length; i++) {
      const b = bulbs[i], k = i < ARCH ? 1 : DESK.k;
      this.lampX[i] = b.x * k;
      this.lampY[i] = b.y * k + (i < ARCH ? 0 : this.deskY);
    }
    const x = DESK.gem.x * DESK.k;
    this.blast.position.set(x, this.deskY + DESK.gem.y * DESK.k);
  }

  // ---- what happens ----
  /** a finger: at (x, y) of the stage; `calm`: the theatre is wound to the top, only a small mark so the words stay readable */
  tap(x: number, y: number, calm = false): void {
    const s = this.stamps[this.stampAt++ % F.stamp.n], H = F.shard;
    s.t = 0;
    s.k = calm ? F.stamp.small : 1;
    s.box.position.set(x, y);
    s.ring.position.set(x, y);
    s.box.visible = this.hot = true;
    s.ring.visible = !calm;
    for (let i = 0, n = calm ? 0 : scaled(H.n); i < n; i++) {
      const a = (i / n) * TURN + Math.random(), v = H.vMin + Math.random() * (H.vMax - H.vMin);
      this.shards.add({
        art: H.arts[i % H.arts.length], x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - H.lift, g: H.g, drag: H.drag, vr: H.spin * (Math.random() - 0.5) * 2,
        size: H.sizeMin + Math.random() * (H.sizeMax - H.sizeMin), life: H.lifeMin + Math.random() * (H.lifeMax - H.lifeMin), fade: H.fade,
      });
    }
  }
  /** a tap that counts: the emerald is punched, the cogs are kicked, two stars leave for the lamps `a` and `b` */
  wound(x: number, y: number, a: number, b: number): void {
    this.punch = 0;
    this.kick = F.cogs.kick;
    this.launch(x, y, a);
    this.launch(x, y, b);
  }
  private launch(x: number, y: number, lamp: number): void {
    const f = this.flyers[this.flyAt++ % F.fly.n];
    f.t = 0;
    f.x0 = x;
    f.y0 = y;
    f.x1 = this.lampX[lamp];
    f.y1 = this.lampY[lamp];
    f.cx = (x + f.x1) / 2 + (f.x1 < STAGE / 2 ? -F.fly.arc : F.fly.arc);
    f.cy = (y + f.y1) / 2;
    f.star.visible = f.trail.visible = this.hot = true;
  }
  private land(x: number, y: number): void {
    const p = this.pops[this.popAt++ % F.pop.n];
    p.t = 0;
    p.glow.position.set(x, y);
    p.star.position.set(x, y);
    p.glow.visible = p.star.visible = true;
  }
  /** the 4th or the 8th tap: light runs up the reels */
  stage(): void {
    this.sweepT = 0;
    this.sweep.visible = this.hot = true;
  }
  /** the 12th: the reels dim while the theatre draws breath */
  breath(): void {
    this.veil.visible = this.hot = true;
    this.drawn = 0;
  }
  /** and strikes */
  strike(): void {
    const N = F.fountain, H = F.shard, x = this.blast.x, y = this.blast.y;
    this.drawn = -1;
    this.punch = -1;
    this.blastT = 0;
    this.blast.visible = this.flash.visible = this.hot = true;
    this.sweepT = 0;
    this.sweep.visible = true;
    for (let i = 0, n = scaled(N.n); i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2 * N.spread, v = N.vMin + Math.random() * (N.vMax - N.vMin);
      this.shards.add({
        art: H.arts[i % H.arts.length], x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: N.g, drag: H.drag, vr: H.spin * (Math.random() - 0.5) * 2,
        size: N.sizeMin + Math.random() * (N.sizeMax - N.sizeMin), life: N.life * (0.6 + Math.random() * 0.4), fade: H.fade, // not-look: not all at once
      });
    }
  }

  // ---- every frame ----
  /** `level`: pairs alight; `on`: the reels turn and the winding is shown; `live`: not yet braking; `full`: wound to the top */
  step(dt: number, level: number, on: boolean, live: boolean, full: boolean): void {
    this.clock += dt;
    const lit = Math.floor(level);
    this.gears(dt, live ? (full ? 4 : lit >= W.stages[1] ? 3 : lit >= W.stages[0] ? 2 : lit > 0 ? 1 : 0) : 0); // not-look: the steps of `rise`
    this.jewelled(dt, on, lit, full);
    if (this.punch >= 0) this.punched(dt);
    if (this.rays?.parent?.visible) this.peaked(dt);
    if (!this.hot) return;
    let busy = this.shards.count > 0;
    this.shards.step(dt * 1000); // not-look: the sparks count in ms
    busy = this.stamped(dt) || busy;
    busy = this.flown(dt) || busy;
    busy = this.popped(dt) || busy;
    busy = this.struck(dt) || busy;
    this.hot = busy;
  }
  private stamped(dt: number): boolean {
    const S = F.stamp, R = F.shock;
    let on = false;
    for (let i = 0; i < this.stamps.length; i++) {
      const s = this.stamps[i];
      if (s.t < 0) continue;
      s.t += dt;
      const u = s.t / S.s, r = s.t / R.s;
      if (u >= 1 && r >= 1) {
        s.t = -1;
        s.box.visible = s.ring.visible = false;
        continue;
      }
      on = true;
      const k = S.k * s.k * (s.t < S.inS ? pop(s.t / S.inS, S.from, S.over) : 1);
      s.box.scale.set(k);
      s.box.alpha = clamp((1 - u) / S.out);
      s.box.rotation = S.turn * outCubic(clamp(u));
      s.key.rotation = -s.box.rotation;
      s.key.scale.x = S.keyK * Math.cos(s.t * S.keyTwist);
      s.ring.scale.set(R.from + (R.to - R.from) * outCubic(clamp(r)));
      s.ring.alpha = 1 - clamp(r) ** 2;
    }
    return on;
  }
  private flown(dt: number): boolean {
    const Y = F.fly;
    let on = false;
    for (let i = 0; i < this.flyers.length; i++) {
      const f = this.flyers[i];
      if (f.t < 0) continue;
      f.t += dt;
      const u = f.t / Y.s;
      if (u >= 1) {
        f.t = -1;
        f.star.visible = f.trail.visible = false;
        this.land(f.x1, f.y1);
        on = true;
        continue;
      }
      on = true;
      const q = u * u * (2 - u), a = (1 - q) * (1 - q), b = 2 * (1 - q) * q, c = q * q; // not-look: a curve that gathers speed
      const x = a * f.x0 + b * f.cx + c * f.x1, y = a * f.y0 + b * f.cy + c * f.y1;
      f.star.position.set(x, y);
      f.star.rotation = u * Y.spin;
      f.star.scale.set(Y.k * (1 - u / 3)); // not-look: a third smaller at the lamp
      // the trail lies back along the way it came
      const vx = 2 * ((1 - q) * (f.cx - f.x0) + q * (f.x1 - f.cx)), vy = 2 * ((1 - q) * (f.cy - f.y0) + q * (f.y1 - f.cy));
      const len = Math.hypot(vx, vy) || 1;
      f.trail.position.set(x - (vx / len) * f.star.width, y - (vy / len) * f.star.width);
      f.trail.rotation = Math.atan2(vy, vx);
      f.trail.scale.set(Y.trail, Y.trail / 3); // not-look: long and thin
      f.trail.alpha = Y.trailA * Math.min(1, u * 4); // not-look: it grows out of the finger
    }
    return on;
  }
  private popped(dt: number): boolean {
    const P = F.pop;
    let on = false;
    for (let i = 0; i < this.pops.length; i++) {
      const p = this.pops[i];
      if (p.t < 0) continue;
      p.t += dt;
      const u = p.t / P.s;
      if (u >= 1) {
        p.t = -1;
        p.glow.visible = p.star.visible = false;
        continue;
      }
      on = true;
      p.glow.scale.set(P.glow * (0.4 + 0.6 * outCubic(u))); // not-look: from the lamp outwards
      p.glow.alpha = 1 - u * u;
      p.star.scale.set(P.star * (1 - u));
      p.star.rotation = u * F.fly.spin;
      p.star.alpha = 1 - u * u;
    }
    return on;
  }
  private struck(dt: number): boolean {
    let on = false;
    if (this.drawn >= 0) {
      this.drawn += dt;
      this.veil.alpha = F.veil.a * clamp(this.drawn / F.veil.inS);
      on = true;
    } else if (this.veil.visible) {
      this.veil.alpha = Math.max(0, this.veil.alpha - (F.veil.a * dt) / F.veil.outS);
      this.veil.visible = this.veil.alpha > 0;
      on = true;
    }
    if (this.blastT >= 0) {
      this.blastT += dt;
      const B = F.blast, u = clamp(this.blastT / B.s), f = clamp(this.blastT / F.flash.s);
      this.blast.scale.set(B.from + (B.to - B.from) * outCubic(u));
      this.blast.alpha = B.a * (1 - u) ** 2;
      this.flash.alpha = F.flash.a * (1 - f);
      this.flash.visible = f < 1;
      if (u >= 1) {
        this.blastT = -1;
        this.blast.visible = false;
      }
      on = true;
    }
    if (this.sweepT >= 0) {
      this.sweepT += dt;
      const S = F.sweep, u = this.sweepT / S.s;
      if (u >= 1) {
        this.sweepT = -1;
        this.sweep.visible = false;
      } else {
        this.sweep.y = this.top + this.tall * (1 - u);
        this.sweep.scale.set(S.w, S.h);
        this.sweep.alpha = S.a * Math.sin(u * Math.PI);
        on = true;
      }
    }
    return on;
  }
  private punched(dt: number): void {
    const T = W.tap, g = this.h.desk.gem, a = this.h.desk.arrow;
    this.punch += dt;
    const u = clamp(this.punch / T.punchS), k = 1 - T.punch * Math.sin(u * Math.PI * 2) * (1 - u) * 1.6; // not-look: pressed, then a little over
    g.scale.set(k);
    a.scale.set(DESK.arrow.k * k);
    if (u >= 1) this.punch = -1;
  }
  /** the cogs rise on a spring (they go past their place and settle) and turn, faster after a tap */
  private gears(dt: number, at: number): void {
    const C = F.cogs, to = C.rise[at], h = Math.min(dt, 0.033); // not-look: a long frame does not throw the spring
    this.riseV += ((to - this.rise) * C.stiff - this.riseV * C.ease) * h;
    this.rise += this.riseV * h;
    this.kick = approach(this.kick, 0, C.damp, dt);
    const gone = at === 0 && this.rise < C.rise[0] + 2; // not-look: as good as down
    if (!gone) this.turn += (C.speed[at] + this.kick) * dt;
    for (let i = 0; i < this.cogs.length; i++) {
      const c = this.cogs[i];
      c.box.visible = !gone;
      if (gone) continue;
      c.box.x = STAGE / 2 - c.side * (STAGE / 2 - (c.small ? C.smallX : C.x));
      c.box.y = this.deskY + (c.small ? C.smallY : C.y) - this.rise;
      c.wheel.rotation = c.shade.rotation = c.side * (c.small ? -this.turn * (C.k / C.smallK) : this.turn);
    }
  }
  private jewelled(dt: number, shown: boolean, lit: number, full: boolean): void {
    const C = F.crown, c = this.crown;
    if (!shown && !c.visible) return;
    c.visible = true;
    c.alpha = approach(c.alpha, shown ? 1 : 0, C.rate, dt);
    if (!shown && c.alpha < 0.02) c.visible = false; // not-look: as good as out
    for (let n = 0; n < this.jewels.length; n++) {
      const j = this.jewels[n], on = n < lit;
      if (on && !j.lit) j.t = 0;
      j.lit = on;
      j.t = Math.min(1, j.t + dt / C.popS);
      j.on.alpha = approach(j.on.alpha, on ? 1 : 0, C.rate * 2, dt);
      const beat = full ? C.beat * Math.sin(this.clock * C.beatHz * TURN - n / 2) : 0; // not-look: a wave along the crown
      j.box.scale.set(j.k * (1 + C.pop * Math.sin(j.t * Math.PI) * (1 - j.t) + beat));
    }
  }
  private peaked(dt: number): void {
    const P = F.peak;
    this.rays!.rotation += F.rays.turn * dt;
    for (let i = 0; i < this.trim.length; i++) this.trim[i].rotation += (i ? -P.spin : P.spin) * dt;
    this.trimKey!.scale.x = P.keyK * Math.cos(this.clock * P.twist);
  }
}
