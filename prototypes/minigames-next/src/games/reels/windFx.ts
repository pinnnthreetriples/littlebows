// What «Завод» looks like: the jewelled gear that bites under a finger, the lights that fly from it to the lamps and run up the bars between the
// reels, the jewels round the emerald, the wheels that rise from behind the console, the climax with its plate. Everything is made once; a tap
// only writes where a piece starts and how old it is, and `step` moves it: no tween and no new sprite for a touch of the page.
import { Container, type Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { gearsLook } from "../../design/parts/reelsGears";
import { approach, inCubic, lerp, outBack } from "../../fx/curves";
import { Emitter, scaled } from "../../fx/particles";
import type { Desk } from "./desk";
import { Blows, throwBits, throwCoins, throwLights } from "./gears/blow";
import { Plate } from "./gears/plate";
import { bake, middle, round, spr } from "./parts";

const W = reelsLook.wind, F = gearsLook.wind, DESK = reelsLook.console, ARCH = reelsLook.arch.bulbs.length;
const STAGE = reelsLook.stage.w, TURN = Math.PI * 2;

const clamp = (u: number): number => (u < 0 ? 0 : u > 1 ? 1 : u);
const outCubic = (u: number): number => 1 - (1 - u) ** 3;
/** up to `over` and back to 1 */
const pop = (u: number, from: number, over: number): number => (u < 0.6 ? from + (over - from) * outCubic(u / 0.6) : over + (1 - over) * ((u - 0.6) / 0.4)); // not-look: the top of the leap at three fifths of the way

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
interface Stamp { box: Container; shades: Sprite[]; faces: Sprite[]; t: number; k: number; from: number }
interface Flyer { head: Sprite; trail: Sprite; x0: number; y0: number; cx: number; cy: number; x1: number; y1: number; t: number }
interface Pop { glow: Sprite; star: Sprite; t: number }
interface Cog { box: Container; wheel: Sprite; shade: Sprite; side: number; small: boolean }

export interface FxHost { sparks: Emitter; coins: Emitter; over: Container; lights: Container; desk: Desk; bulbs: readonly Sprite[] }

export class WindFx {
  private readonly stamps: Stamp[] = [];
  private readonly flyers: Flyer[] = [];
  private readonly pops: Pop[] = [];
  private readonly cogs: Cog[] = [];
  private readonly jewels: { box: Container; on: Sprite; t: number; lit: boolean; k: number }[] = [];
  private readonly crown = new Container({ label: "windCrown" });
  private readonly shards = new Emitter();
  private readonly veil = middle(Texture.WHITE);
  private readonly blows = new Blows();
  private readonly runs: Sprite[];
  private readonly lampX = new Float32Array(2 * W.full);
  private readonly lampY = new Float32Array(2 * W.full);
  /** the plate of the full wind: behind it the rays, over it the key, under it the line about the row */
  readonly peak = new Container({ label: "windPeak" });
  private plate: Plate | null = null;
  private readonly rays = [spr("rl_bw_rays"), spr("rl_bw_rays")] as const;
  private readonly key = spr("rl_wkey", 0, F.peak.keyY, F.peak.keyK);
  private peakT = -1;
  private hold = 0;
  private struckIt = false;
  private stampAt = 0;
  private flyAt = 0;
  private popAt = 0;
  private top = 0;
  private tall = 0;
  private deskY = 0;
  private punch = -1;
  private runT = -1;
  private runK = 0;
  private x = 0;
  private y = 0;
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
    this.runs = F.run.x.map((x) => {
      const r = spr("rl_fm_streak", x);
      r.anchor.x = gearsLook.gear.tail.ax;
      r.rotation = -Math.PI / 2;
      r.visible = false;
      return r;
    });
    this.veil.alpha = 0;
    this.veil.visible = false;
    this.veil.anchor.set(0);
    h.over.addChild(this.veil);
    // two cogs a side that mesh: a big gold one and a small copper one, each with its shadow
    for (let i = 0; i < 4; i++) { // not-look: two sides, two cogs
      const side = i < 2 ? 1 : -1, small = i % 2 === 1, art = small ? "rl_ct_gear1" : "rl_ct_gear0", box = new Container({ label: "windCog" });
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
    const stamps = new Container({ label: "windStamps" }), glows = new Container({ label: "windGlows" });
    for (let i = 0; i < S.n; i++) {
      const box = new Container({ label: "windStamp" }), shades: Sprite[] = [], faces: Sprite[] = [];
      for (const art of gearsLook.gear.art) {
        const shade = spr(art, 0, S.shadowDy, S.shadowK), face = spr(art);
        shade.tint = S.shadow;
        shade.alpha = S.shadowA;
        shades.push(shade);
        faces.push(face);
        box.addChild(shade, face);
      }
      box.visible = false;
      stamps.addChild(box);
      this.stamps.push({ box, shades, faces, t: -1, k: 1, from: 0 });
    }
    for (let i = 0; i < F.fly.n; i++) {
      const trail = spr("rl_fm_streak"), head = spr("rl_vd_burst");
      trail.anchor.x = gearsLook.gear.tail.ax;
      trail.tint = F.fly.tint;
      trail.visible = head.visible = false;
      glows.addChild(trail, head);
      this.flyers.push({ head, trail, x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0, t: -1 });
    }
    for (let i = 0; i < F.pop.n; i++) {
      const glow = spr("rl_glow"), star = spr("rl_vd_burst");
      glow.tint = F.pop.tint;
      glow.visible = star.visible = false;
      glows.addChild(glow, star);
      this.pops.push({ glow, star, t: -1 });
    }
    glows.addChild(...this.runs);
    for (const l of glows.children) l.blendMode = "add";
    // the stamps lie on the reels; all that shines goes with the lamps
    h.over.addChild(stamps, this.shards);
    h.lights.addChild(glows, this.blows);
    this.peak.visible = false;
  }
  /** the plate of the full wind with its word */
  dress(title: Container): void {
    const P = F.peak;
    this.plate = new Plate("peak");
    this.plate.addChild(title);
    for (const r of this.rays) r.tint = P.raysTint;
    this.peak.addChild(...this.rays, this.plate, this.key);
    this.h.lights.addChild(this.plate.lights);
  }
  place(top: number, tall: number): void {
    this.top = top;
    this.tall = tall;
    this.deskY = top + tall - DESK.over;
    this.veil.position.set(0, top);
    this.veil.setSize(STAGE, tall);
    this.peak.position.set(STAGE / 2, top + tall * (0.5 + F.plates.peak.y));
    const bulbs = this.h.bulbs;
    for (let i = 0; i < bulbs.length; i++) {
      const b = bulbs[i], k = i < ARCH ? 1 : DESK.k;
      this.lampX[i] = b.x * k;
      this.lampY[i] = b.y * k + (i < ARCH ? 0 : this.deskY);
    }
    this.x = DESK.gem.x * DESK.k;
    this.y = this.deskY + DESK.gem.y * DESK.k;
  }

  // ---- what happens ----
  /** a finger: at (x, y) of the stage; `calm`: the theatre is wound to the top, only a small mark so the words stay readable */
  tap(x: number, y: number, calm = false, level = 0): void {
    const S = F.stamp, s = this.stamps[this.stampAt++ % S.n], H = F.shard, tier = level >= W.stages[1] ? 2 : level >= W.stages[0] ? 1 : 0, royal = this.stampAt % 2;
    s.t = 0;
    s.k = calm ? S.small : S.k[tier];
    s.from = this.stampAt;
    s.box.position.set(x, y);
    s.box.visible = this.hot = true;
    for (let i = 0; i < 2; i++) s.shades[i].visible = s.faces[i].visible = i === royal;
    this.blows.hit(x, y, calm ? S.flashSmall : S.flash * S.k[tier], calm ? S.flashSmall : S.hoop * S.k[tier]);
    if (!calm) throwLights(this.h.sparks, x, y, S.streaks);
    for (let i = 0, n = calm ? 0 : scaled(H.n); i < n; i++) {
      const a = (i / n) * TURN + Math.random(), v = H.vMin + Math.random() * (H.vMax - H.vMin);
      this.shards.add({
        art: H.arts[i % H.arts.length] as ArtName, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - H.lift, g: H.g, drag: H.drag, vr: H.spin * (Math.random() - 0.5) * 2,
        size: H.sizeMin + Math.random() * (H.sizeMax - H.sizeMin), life: H.lifeMin + Math.random() * (H.lifeMax - H.lifeMin), fade: H.fade,
      });
    }
  }
  /** a tap that counts: the emerald is punched, the cogs are kicked, two stars leave for the lamps `a` and `b` */
  wound(x: number, y: number, a: number, b: number): void {
    this.punch = 0;
    this.kick = F.cogs.kick;
    this.race(0);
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
    f.head.visible = f.trail.visible = this.hot = true;
  }
  private land(x: number, y: number): void {
    const p = this.pops[this.popAt++ % F.pop.n];
    p.t = 0;
    p.glow.position.set(x, y);
    p.star.position.set(x, y);
    p.glow.visible = p.star.visible = true;
  }
  /** light runs up the bars; `k`: 0 a tap, 1 a stage, 2 the full wind */
  private race(k: number): void {
    // a lesser run does not cut a greater one short
    if (this.runT >= 0 && k < this.runK) return;
    this.runT = 0;
    this.runK = k;
    this.hot = true;
  }
  /** the 4th or the 8th tap */
  stage(): void {
    this.race(1);
  }
  /** the 12th: the reels dim while the theatre draws breath */
  breath(): void {
    this.veil.visible = this.hot = true;
    this.drawn = 0;
  }
  /** and strikes; the plate stands for `hold` s */
  strike(hold: number): void {
    const B = F.blast, { x, y } = this, { sparks, coins } = this.h;
    this.drawn = -1;
    this.punch = -1;
    this.peakT = 0;
    this.hold = hold;
    this.struckIt = false;
    this.hot = true;
    this.race(2);
    this.blows.hit(x, y, B.k, B.hoop);
    throwLights(sparks, x, y, B.streaks);
    throwCoins(coins, x, y, B.coins, 1.4, B.spread); // not-look: they fly higher than out of a gear
    throwBits(coins, x, y, B.bits, 1.4, B.spread); // not-look: as above
  }

  // ---- every frame ----
  /** `level`: pairs alight; `on`: the reels turn and the winding is shown; `live`: not yet braking; `full`: wound to the top */
  step(dt: number, level: number, on: boolean, live: boolean, full: boolean): void {
    this.clock += dt;
    const lit = Math.floor(level);
    this.gears(dt, live ? (full ? 4 : lit >= W.stages[1] ? 3 : lit >= W.stages[0] ? 2 : lit > 0 ? 1 : 0) : 0); // not-look: the steps of `rise`
    this.jewelled(dt, on, lit, full);
    if (this.punch >= 0) this.punched(dt);
    if (this.peakT >= 0) this.peaked(dt);
    this.blows.step(dt);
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
    const S = F.stamp;
    let on = false;
    for (let i = 0; i < this.stamps.length; i++) {
      const s = this.stamps[i];
      if (s.t < 0) continue;
      s.t += dt;
      const u = s.t / S.s;
      if (u >= 1) {
        s.t = -1;
        s.box.visible = false;
        continue;
      }
      on = true;
      s.box.scale.set(s.k * (s.t < S.inS ? pop(s.t / S.inS, S.from, S.over) : 1));
      s.box.alpha = clamp((1 - u) / S.out);
      // a tooth further: it jumps past its place and catches
      const turn = s.from + S.bite * outBack(s.t / S.biteS, S.biteOver);
      for (let k = 0; k < 2; k++) s.shades[k].rotation = s.faces[k].rotation = turn;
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
        f.head.visible = f.trail.visible = false;
        this.land(f.x1, f.y1);
        on = true;
        continue;
      }
      on = true;
      const q = u * u * (2 - u), a = (1 - q) * (1 - q), b = 2 * (1 - q) * q, c = q * q; // not-look: a curve that gathers speed
      const x = a * f.x0 + b * f.cx + c * f.x1, y = a * f.y0 + b * f.cy + c * f.y1;
      const vx = 2 * ((1 - q) * (f.cx - f.x0) + q * (f.x1 - f.cx)), vy = 2 * ((1 - q) * (f.cy - f.y0) + q * (f.y1 - f.cy));
      f.head.position.set(x, y);
      f.head.rotation = u * Y.spin;
      f.head.scale.set(Y.k * (1 - u / 3)); // not-look: a third smaller at the lamp
      f.trail.position.set(x, y);
      f.trail.rotation = Math.atan2(vy, vx);
      f.trail.scale.set(Y.trail * Math.min(1, u * 3), Y.wide); // not-look: it grows out of the finger
      f.trail.alpha = Y.a;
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
      // a part of the night stays behind the plate
      this.veil.alpha = Math.max(this.peakT >= 0 ? F.veil.stay : 0, this.veil.alpha - (F.veil.a * dt) / F.veil.outS);
      this.veil.visible = this.veil.alpha > 0;
      on = true;
    }
    return this.raced(dt) || on;
  }
  private raced(dt: number): boolean {
    const R = F.run, runs = this.runs;
    if (this.runT < 0) return false;
    this.runT += dt;
    let on = false;
    for (let i = 0; i < runs.length; i++) {
      // from the middle outwards
      const s = runs[i], u = (this.runT - Math.abs(i - 2) * R.lag) / R.s;
      s.visible = u > 0 && u < 1;
      on ||= u < 1;
      if (!s.visible) continue;
      s.y = this.top + this.tall * (1 - u * u * (2 - u));
      s.scale.set(R.long * R.grow[this.runK] * Math.min(1, u * 3), R.wide * R.grow[this.runK]);
      s.alpha = R.a[this.runK] * Math.min(1, (1 - u) * 3);
    }
    if (!on) this.runT = -1;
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
  /** the plate of the full wind: thrown at the glass, it stands in its rays, the key winds over it, and it goes off with a breath */
  private peaked(dt: number): void {
    const P = F.peak, { peak, plate, h } = this;
    if (!plate) return;
    this.peakT += dt;
    const t = this.peakT - P.at, out = clamp((t - P.fallS - this.hold) / P.outS), lit = clamp((t - P.fallS) / P.raysS);
    peak.visible = t > 0 && out < 1;
    plate.slam(t, P.from, P.fallS, dt);
    peak.alpha = (1 - out) * (1 - out);
    peak.scale.set(lerp(1, P.away, inCubic(out)));
    for (let i = 0; i < 2; i++) {
      this.rays[i].scale.set(P.rays * lit * (i ? 0.8 : 1)); // not-look: the second fan is smaller
      this.rays[i].alpha = P.raysA * lit;
      this.rays[i].rotation += dt * P.raysTurn * (i ? -1 : 1);
    }
    this.key.visible = lit > 0;
    this.key.scale.set(P.keyK * outBack(lit) * Math.cos(t * P.twist), P.keyK * outBack(lit));
    plate.glow(dt, 1 - lit);
    plate.lights.position.set(peak.x, peak.y);
    plate.lights.scale.set(plate.scale.x * peak.scale.x, plate.scale.y * peak.scale.y);
    plate.lights.alpha = peak.alpha * plate.alpha;
    plate.lights.visible = peak.visible;
    if (t >= P.fallS && !this.struckIt) {
      this.struckIt = true;
      this.blows.hit(peak.x, peak.y, P.flash, P.hoop);
      throwLights(h.sparks, peak.x, peak.y, P.streaks);
      throwCoins(h.coins, peak.x, peak.y, P.coins);
    }
    if (out >= 1) this.peakT = -1;
  }
}
