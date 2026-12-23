// «Лови шестерёнки»: after a spin the emerald draws in light and bursts, eight jewelled gears are thrown out of it and fly about for three
// seconds (gearRun.ts); a caught one bursts and its light flies into the counter. A fuse on a great ring and the lamps are the clock, the last
// second is quicker and hotter; then the sum stands in light and goes into the emerald. All of it is built ahead (gears/).
import { Container, type FederatedPointerEvent, type Sprite, Texture } from "pixi.js";
import { haptic } from "../../core/telegram";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { gearsLook } from "../../design/parts/reelsGears";
import { bell, clamp01, inCubic, lerp, outBack, outQuad, smooth } from "../../fx/curves";
import { type Emitter, fly } from "../../fx/particles";
import { words } from "../../i18n/reels/ru";
import type { Glyph } from "./counter";
import { GAITS, keepApart, type Runner, run, runner, setOff } from "./gearRun";
import { Blows, drawIn, throwBits, throwCoins, throwLights } from "./gears/blow";
import { Cog } from "./gears/cog";
import { Hand } from "./gears/hand";
import { Last } from "./gears/last";
import { Plate, Wave, type Waved } from "./gears/plate";
import { ClockRing } from "./gears/ring";
import { Scores } from "./gears/score";
import { middle, spr, word } from "./parts";

const C = reelsLook.catch, L = gearsLook, G = L.gear, T = L.take, S = L.start, P = L.plate, H = L.hot, W = reelsLook.stage.w, GEM = reelsLook.console.gem, DK = reelsLook.console.k;
type Phase = "off" | "start" | "go" | "end";
/** a gear: in the machine, out, caught (its light is on the way to the counter), fallen; the last one falls on the console and rolls away */
type Where = "in" | "out" | "comet" | "fallen" | "last" | "rolls" | "gone";
interface Gear { cog: Cog; streak: Sprite; head: Sprite; run: Runner; sx: number; sy: number; at: number; t: number; where: Where; way: number; nth: number; owed: number }

export interface CatchHost {
  sparks: Emitter; coins: Emitter; say: (g: readonly Glyph[]) => void; punch: () => void;
  /** the lamps as a clock; how much they blaze */
  lamps: (pairs: number | null) => void; blaze: (k: number) => void;
  shake: (y: number, s: number) => void; camera: (k: number, x: number, y: number) => void;
  /** the console's gear ring turns by itself; the emerald flashes */
  turn: (by: number) => void; gem: () => void;
  cells: () => readonly Waved[];
}

export class Catch {
  /** the dark over the reels and the ring, under the arch */
  readonly veil = new Container({ label: "catchVeil" });
  readonly root = new Container({ label: "catch" });
  /** what shines over the gears: for the layer of all the lights */
  readonly over = new Container({ label: "catchOver" });
  private readonly night = middle(Texture.WHITE);
  private readonly glows = new Container({ label: "catchGlows" });
  private readonly field = new Container({ label: "gears" });
  private readonly gleams = new Container({ label: "catchGleams" });
  private readonly blows = new Blows();
  private readonly wave = new Wave();
  /** how big the gears are on this field */
  private size = 1;
  /** the light the emerald draws in before it bursts */
  private readonly gem = [spr("rl_glow"), spr("rl_vd_burst")] as const;
  private ring!: ClockRing;
  private scores!: Scores;
  /** the glove shows how, if nobody has caught any for a while; the gear it follows */
  private readonly hand = new Hand();
  private aim: Gear | null = null;
  private intro!: Plate;
  /** the ribbon with the rule under it */
  private readonly rule = new Container({ label: "rule" });
  private readonly last: Last;
  private readonly gears: Gear[] = [];
  private readonly runs: Runner[] = [];
  private readonly loose: boolean[] = [];
  private phase: Phase = "off";
  private t = 0;
  private lit = 0;
  caught = 0;
  private top = 0;
  private low = 0;
  private bottom = 0;
  private gemY = 0;
  private charge = 0;
  /** the heartbeats of the last second that have been */
  private beats = 0;
  private said = false;
  private slammed = false;
  /** how near the eye is, the punch of a blow */
  private eye = 0;
  private punch = 0;
  private done: ((n: number) => void) | null = null;
  constructor(private readonly h: CatchHost) {
    this.night.anchor.set(0);
    this.night.tint = L.colors.night;
    this.night.eventMode = "static";
    this.last = new Last({ sparks: h.sparks, coins: h.coins, blows: this.blows, shake: h.shake, lamps: h.blaze, wave: (x, y, k) => this.wave.hit(h.cells(), x, y, k), gem: () => this.taken(), whole: () => this.whole() });
    this.veil.addChild(this.night);
    this.glows.eventMode = this.over.eventMode = this.last.body.eventMode = "none";
    this.glows.addChild(this.last.rays);
    this.root.addChild(this.glows, this.field);
    this.over.addChild(this.gleams, this.last.shine, ...this.gem, this.blows);
    this.gem[0].tint = S.gem.tint;
    for (const s of this.gem) s.blendMode = "add";
    // the finger takes the nearest gear, wherever in the field it falls
    this.field.eventMode = "static";
    this.field.interactiveChildren = false;
    this.field.hitArea = { contains: (x, y) => x >= 0 && x <= W && y >= this.top && y <= this.low };
    this.field.on("pointerdown", (e) => this.touch(e));
    this.root.visible = this.veil.visible = this.over.visible = false;
  }
  get on(): boolean {
    return this.phase !== "off";
  }
  /** its pictures and words, made ahead one a step */
  steps(): (() => void)[] {
    return [
      () => {
        this.ring = new ClockRing(this.h.sparks);
        this.veil.addChild(this.ring.body);
        this.glows.addChildAt(this.ring.lights, 0);
      },
      ...Array.from({ length: C.n }, (_, i) => () => this.gear(i)),
      () => {
        this.scores = new Scores(C.n, C.percent);
        this.scores.eventMode = "none";
        this.root.addChild(this.scores, this.hand, this.last.body);
      },
      () => {
        const c = (this.intro = new Plate("intro")), R = this.rule, b = word(words.catchRule, "head", P.rule.w);
        b.y = P.rule.wordY;
        R.addChild(spr(L.last.ribbon.art as ArtName, 0, 0, P.rule.face), b);
        // the rule drops out from behind the plate
        c.addChildAt(R, 0);
        c.title(words.catchTitle);
        c.eventMode = "none";
        this.root.addChild(c);
        this.over.addChildAt(c.lights, 0);
      },
      ...this.last.steps(),
      () => this.seat(),
    ];
  }
  private gear(i: number): void {
    const cog = new Cog(i, C.n), streak = spr("rl_fm_streak"), head = spr("rl_vd_burst"), r = runner();
    streak.anchor.x = G.tail.ax;
    streak.blendMode = head.blendMode = "add";
    streak.visible = head.visible = false;
    this.gears.push({ cog, streak, head, run: r, sx: 0, sy: 0, at: L.out[i], t: 0, where: "in", way: i % 2 ? 1 : -1, nth: 0, owed: 0 });
    this.runs.push(r);
    this.loose.push(false);
    this.glows.addChild(cog.under);
    this.field.addChild(cog.box);
    this.gleams.addChild(cog.over, streak, head);
  }
  /** `top`: the arch's foot; `desk`: where the console begins; `end`: the stage's end */
  place(top: number, desk: number, end: number): void {
    const up = reelsLook.paper.above;
    this.top = top;
    this.low = desk + C.over;
    this.bottom = end;
    this.gemY = desk + GEM.y * DK;
    this.size = lerp(G.short.least, 1, clamp01((this.low - top) / G.short.tall));
    for (const s of this.gem) s.position.set(GEM.x * DK, this.gemY);
    this.night.position.set(0, top - up);
    this.night.setSize(W, end - top + up);
    this.seat();
  }
  private seat(): void {
    const { top, low } = this, tall = low - top;
    this.ring?.place(top + tall * L.ring.y);
    this.last.place(top + tall * L.last.y, GEM.x * DK, this.gemY);
  }

  // ---- the game ----
  /** Resolves with how many were caught, once all of it has gone. */
  open(): Promise<number> {
    this.shuffle();
    this.phase = "start";
    this.t = this.caught = this.beats = this.charge = this.punch = this.eye = 0;
    this.said = this.slammed = false;
    this.lit = C.clockK;
    this.last.hide();
    this.hand.drop();
    this.aim = null;
    this.scores.clear();
    this.blows.clear();
    this.ring.hide();
    this.root.visible = this.veil.visible = this.over.visible = true;
    this.night.alpha = 0;
    this.h.lamps(C.clockK);
    this.h.shake(S.shiver, L.night.inS);
    haptic("spinStart");
    this.step(0);
    return new Promise((done) => (this.done = done));
  }
  /** the places are dealt out anew: mirrored or not, the volleys mixed within themselves */
  private shuffle(): void {
    const flip = Math.random() < 0.5 ? -1 : 1, ground = this.low - L.run.wall, roof = this.top + L.run.wall;
    this.gears.forEach((o, i) => {
      const [x, high, gait] = L.lanes[i];
      setOff(o.run, GAITS[gait], x * flip, lerp(ground, roof, high), this.top, this.low);
      o.where = "in";
      o.t = o.owed = 0;
      o.cog.hide();
      o.cog.fade(1);
      o.streak.visible = o.head.visible = false;
      this.loose[i] = false;
    });
  }
  /** the promise in the counter */
  private tell(n: number): void {
    this.h.say(["+", ...String(n * C.percent), "%"]);
  }
  /** all eight: the plate and the counter leap to the whole together */
  private whole(): void {
    this.h.say(["1", "0", "0", "%"]);
    this.h.punch();
    this.blows.hit(C.fly.x, C.fly.y, T.land.flash, T.land.flash * 2);
  }
  private touch(e: FederatedPointerEvent): void {
    if (this.phase !== "go") return;
    const p = this.field.toLocal(e.global);
    let best: Gear | null = null, near: number = G.touch;
    for (const o of this.gears) {
      if (o.where !== "out") continue;
      const d = Math.hypot(o.run.x - p.x, o.run.y - p.y);
      if (d < near) [best, near] = [o, d];
    }
    if (best) this.take(best);
    else this.spark(p.x, p.y);
  }
  private spark(x: number, y: number): void {
    this.blows.hit(x, y, T.miss.flash, 0);
    throwLights(this.h.sparks, x, y, T.miss.streaks);
  }
  /** it bursts under the finger, in the same frame; its light leaves at once and the wheel goes out white in the blow */
  private take(o: Gear): void {
    o.nth = ++this.caught;
    o.sx = o.run.x;
    o.sy = o.run.y;
    o.t = 0;
    this.loose[this.gears.indexOf(o)] = false;
    this.hand.hide();
    this.pop(o);
  }
  /** the later a catch, the stronger */
  private pop(o: Gear): void {
    const { sparks, coins } = this.h, u = (o.nth - 1) / (C.n - 1), x = o.sx, y = o.sy;
    o.where = "comet";
    this.blows.hit(x, y, lerp(T.flash[0], T.flash[1], u), lerp(T.hoop[0], T.hoop[1], u));
    throwLights(sparks, x, y, lerp(T.streaks[0], T.streaks[1], u));
    throwCoins(coins, x, y, lerp(T.coins[0], T.coins[1], u));
    throwBits(coins, x, y, lerp(T.small[0], T.small[1], u));
    this.wave.hit(this.h.cells(), x, y, lerp(T.wave[0], T.wave[1], u));
    this.h.blaze(lerp(T.lamps[0], T.lamps[1], u));
    this.scores.leap(o.nth - 1, x, y, u, this.top);
    this.punch = Math.max(this.punch, 0.4 + u / 2); // not-look: a share of the camera's punch
    haptic(u > 0.5 ? "big" : "win");
    if (this.caught === C.n) this.stop();
  }
  /** the emerald bursts, the clockwork is out */
  private burst(): void {
    const { sparks, coins } = this.h, x = GEM.x * DK, y = this.gemY;
    this.phase = "go";
    this.t = 0;
    this.punch = 1;
    this.gem[0].visible = this.gem[1].visible = false;
    this.blows.hit(x, y, S.flash, S.flash * 2);
    throwLights(sparks, x, y, S.streaks);
    throwCoins(coins, x, y, S.coins, 1.3, S.spread); // not-look: a little stronger than out of a gear
    throwBits(coins, x, y, S.small, 1.3, S.spread); // not-look: as above
    this.wave.hit(this.h.cells(), x, y, 1);
    this.h.shake(S.shake, 0.45); // not-look: as long as its hoop
    this.h.blaze(1);
    this.h.gem();
    haptic("big");
  }
  /** the time is over, or all of them are caught */
  private stop(): void {
    const n = this.caught;
    this.phase = "end";
    this.t = 0;
    this.gears.forEach((o, i) => {
      this.loose[i] = false;
      if (o.where === "in") o.where = "gone";
      if (o.where !== "out") return;
      o.where = "fallen";
      o.t = 0;
      o.sx = o.run.x;
      o.sy = o.run.y;
    });
    if (!n) this.lastOne().where = "last";
    this.ring.close();
    this.scores.hurry();
    this.h.lamps(n === C.n ? C.clockK : 0);
    if (n) this.h.blaze(1);
    else haptic("error");
    this.last.open(n, C.n, C.percent);
  }
  /** the highest of them comes down after all the others (not a crowned one: it does not roll) */
  private lastOne(): Gear {
    let last = this.gears[0];
    for (const o of this.gears) if (!o.cog.royal && o.run.y < last.run.y) last = o;
    return last;
  }
  /** the sum has gone into the emerald: it waits there for the next spin */
  private taken(): void {
    const M = L.last.gem, x = GEM.x * DK;
    this.blows.hit(x, this.gemY, M.flash, M.flash * 2);
    throwLights(this.h.sparks, x, this.gemY, M.streaks);
    this.h.turn(M.turn);
    this.h.gem();
    this.h.blaze(1);
    haptic("win");
  }
  private finish(): void {
    this.phase = "off";
    this.last.hide();
    this.ring.hide();
    for (const o of this.gears) o.cog.hide();
    this.root.visible = this.veil.visible = false;
    this.h.camera(0, 0, 0);
    this.done?.(this.caught);
  }

  // ---- every frame ----
  step(dt: number): void {
    if (this.over.visible) {
      // the last flash and the wave outlive the game
      this.blows.step(dt);
      this.wave.step(dt);
      if (this.phase === "off" && !this.blows.burning && !this.wave.on) this.over.visible = false;
    }
    if (this.phase === "off") return;
    this.t += dt;
    if (this.phase === "start") this.begin(dt);
    else if (this.phase === "go") this.play(dt);
    else this.close(dt);
    if (!this.on) return;
    for (let i = 0; i < this.gears.length; i++) this.move(this.gears[i], dt);
    this.scores.step(dt);
    this.lens(dt);
  }
  /** the night falls, light goes into the emerald, the plate slams and flies to the arch */
  private begin(dt: number): void {
    const { t, h } = this, y = this.top + (this.low - this.top) * P.y, from = P.hitAt - P.fallS, out = clamp01((t - P.leaveAt) / (P.backS + P.flyS)), F = T.land;
    this.night.alpha = L.night.a * smooth(0, L.night.inS, t);
    h.turn(-dt * S.turn * clamp01(t / C.ready));
    this.charge += dt;
    if (this.charge > S.charge.life / 4 && t < C.ready - S.charge.life / 2) {
      this.charge = 0;
      drawIn(h.sparks, GEM.x * DK, this.gemY);
    }
    if (t > from) this.intro.slam(t - from, P.from, P.fallS, dt);
    this.intro.position.set(W / 2, y);
    this.rule.y = P.rule.y * outBack((t - P.hitAt - P.rule.at) / P.rule.s, P.rule.over);
    if (t >= P.hitAt && !this.slammed) {
      this.slammed = true;
      this.blows.hit(W / 2, y, P.flash, P.flash * 3);
      throwLights(h.sparks, W / 2, y, P.streaks);
      this.wave.hit(h.cells(), W / 2, y, 0.8); // not-look: less than the emerald's
      h.shake(S.shake, 0.4); // not-look: as long as it rings
      h.blaze(1);
      haptic("big");
    }
    if (out > 0) {
      const u = inCubic((out * (P.backS + P.flyS) - P.backS) / P.flyS), k = lerp(1 + P.back * bell((out * (P.backS + P.flyS)) / (2 * P.backS)), P.end, u);
      this.intro.position.set(lerp(W / 2, C.fly.x, u), lerp(y, C.fly.y, u));
      this.intro.scale.set(k);
      this.intro.rotation = P.spin * u;
      this.intro.visible = out < 1;
      if (!this.ring.body.visible) this.ring.open();
    }
    this.intro.glow(dt, 1 - clamp01((t - P.hitAt) * 2));
    this.ring.step(dt, 0, 1, 0);
    this.gather(dt, clamp01(t / C.ready));
    if (out >= 1 && !this.said) {
      this.said = true;
      // nothing is caught yet: a plain nought, not a promise of nothing
      h.say(["0"]);
      h.punch();
      this.blows.hit(C.fly.x, C.fly.y, F.flash, 0);
      throwLights(h.sparks, C.fly.x, C.fly.y, F.streaks);
    }
    if (t >= C.ready) this.burst();
  }
  /** the emerald grows bright, `u` 0 to 1 */
  private gather(dt: number, u: number): void {
    const [glow, star] = this.gem, k = u * u, shiver = 1 + 0.1 * Math.sin(this.t * S.shiverHz) * u; // not-look: a tenth of its size
    glow.visible = star.visible = true;
    glow.alpha = star.alpha = k;
    glow.scale.set(S.gem.glow * k * shiver);
    star.scale.set(S.gem.star * k * shiver);
    star.rotation += dt * S.gem.turn * u;
  }
  private play(dt: number): void {
    const { t } = this, left = clamp01(1 - t / C.time), hot = smooth(H.at, C.time, t), lit = Math.ceil(C.clockK * left);
    if (lit !== this.lit) this.h.lamps((this.lit = lit));
    this.ring.shaded = this.scores.read;
    this.ring.step(dt, Math.ceil(C.time - t), left, hot);
    if (t >= H.beats[this.beats]) {
      this.beats++;
      this.punch = Math.max(this.punch, H.blow.punch);
      this.h.blaze(H.blow.lamps);
      this.ring.beat();
      haptic("press");
    }
    this.h.turn((dt * S.turn * (1 + hot)) / 2);
    for (let i = 0; i < this.gears.length; i++) {
      const o = this.gears[i];
      if (o.where !== "in" || t < o.at) continue;
      o.where = "out";
      o.t = 0;
      this.loose[i] = true;
      this.blows.hit(o.run.x, o.run.y, G.born.flash, G.born.flash);
      throwLights(this.h.sparks, o.run.x, o.run.y, G.born.streaks);
      haptic("tick");
    }
    keepApart(this.runs, this.loose, dt);
    this.show(dt);
    if (t >= C.time) this.stop();
  }
  /** nobody has caught any yet: the glove comes over the nearest gear, goes with it and pokes at it */
  private show(dt: number): void {
    const { hand } = this, H = L.hand;
    // a poke at one gear, the next at another
    if (hand.poked) hand.hide();
    if (!this.caught && this.t > H.late && !hand.shown && !hand.visible) {
      let best = Infinity;
      this.aim = null;
      for (let i = 0; i < this.gears.length; i++) {
        const o = this.gears[i], d = Math.hypot(o.run.x - W * H.home[0], o.run.y - lerp(this.top, this.low, H.home[1]));
        if (o.where === "out" && d < best) [this.aim, best] = [o, d];
      }
      if (!this.aim) return;
      hand.position.set(this.aim.run.x, this.aim.run.y);
      hand.turn(this.aim.run.x > W * H.turn);
      hand.show();
    }
    const { aim } = this;
    if (!aim || !hand.visible && !hand.shown) return;
    const k = 1 - Math.exp(-dt * H.follow), x = aim.where === "out" ? lerp(hand.x, aim.run.x, k) : hand.x, y = aim.where === "out" ? lerp(hand.y, aim.run.y, k) : hand.y;
    if (hand.step(dt, x, y) && this.t > 0) this.spark(x, y);
  }
  private close(dt: number): void {
    const { last, t } = this, out = clamp01((t - last.leave) / (last.whole - last.leave));
    this.ring.step(dt, 0, 0, 1);
    this.hand.hide();
    this.hand.step(dt, this.hand.x, this.hand.y);
    last.step(dt);
    this.night.alpha = L.night.a * (1 - smooth(0, 1, out));
    if (out < 1) return;
    this.h.lamps(null);
    this.finish();
  }
  private lens(dt: number): void {
    const M = L.camera, go = this.phase === "go", to = go ? M.run + M.hot * smooth(H.at, C.time, this.t) : 0;
    this.eye = lerp(this.eye, to, 1 - Math.exp(-dt * M.ease));
    this.punch *= Math.exp(-dt * M.damp);
    this.h.camera(this.eye + M.punch * this.punch, W / 2, (this.top + this.low) / 2);
  }
  private move(o: Gear, dt: number): void {
    if (o.where === "in" || o.where === "gone") return;
    o.t += dt;
    if (o.where === "out") this.loosely(o, dt);
    else if (o.where === "comet") this.comet(o, dt);
    else if (o.where === "rolls") this.roll(o, dt);
    else this.fall(o, dt);
  }
  private loosely(o: Gear, dt: number): void {
    const { cog, run: r } = o, hot = this.phase === "go" ? smooth(H.at, C.time, this.t) : 0, pace = lerp(1, H.pace, hot);
    run(r, dt * pace, this.top, this.low);
    if (r.sprang) {
      throwLights(this.h.sparks, r.x, r.y + L.run.wall / 2, G.bounce.streaks);
      haptic("tick");
    }
    cog.pose(r.x, r.y, cog.near * this.size * lerp(G.grow.from, 1, outBack(o.t / G.grow.s, G.grow.over)), r.vx, r.vy, o.t, dt * pace, 0, true);
  }
  /** its light flies to the counter on a bow, faster and faster */
  private comet(o: Gear, dt: number): void {
    const M = T.comet, { streak, head } = o, long = Math.hypot(o.sx - C.fly.x, o.sy - C.fly.y), u = clamp01(o.t / lerp(M.s[0], M.s[1], long / M.far)), q = Math.pow(u, M.pow), a = (1 - q) * (1 - q), b = 2 * (1 - q) * q, c = q * q, fresh = clamp01(o.t / T.swellS);
    if (fresh < 1) {
      o.cog.pose(o.sx, o.sy, o.cog.near * this.size * lerp(1, T.swell, fresh), 0, 0, o.run.age, dt, 1, false);
      o.cog.fade(1 - fresh * fresh);
    } else o.cog.hide();
    const cx = o.sx < W / 2 ? M.edge : W - M.edge, cy = lerp(o.sy, C.fly.y, M.bow), x = a * o.sx + b * cx + c * C.fly.x, y = a * o.sy + b * cy + c * C.fly.y;
    const vx = 2 * ((1 - q) * (cx - o.sx) + q * (C.fly.x - cx)), vy = 2 * ((1 - q) * (cy - o.sy) + q * (C.fly.y - cy));
    head.visible = streak.visible = true;
    head.position.set(x, y);
    head.scale.set(lerp(M.head, M.headEnd, q));
    head.rotation += dt * 4;
    streak.position.set(x, y);
    streak.rotation = Math.atan2(vy, vx);
    streak.scale.set(M.long * clamp01(u * 3) * lerp(1, 0.6, q), M.wide * lerp(1, 0.6, q)); // not-look: a little less at its end
    o.owed += dt;
    if (o.owed > M.spark) {
      o.owed = 0;
      fly(this.h.sparks, L.comet, x, y, 1);
    }
    if (u < 1) return;
    o.where = "gone";
    head.visible = streak.visible = false;
    this.arrive(o.nth);
  }
  private arrive(nth: number): void {
    const F = T.land, k = lerp(F.k, 1, nth / C.n), { h } = this;
    this.tell(nth);
    h.punch();
    this.blows.hit(C.fly.x, C.fly.y, F.flash * k, F.flash * k * 2);
    throwLights(h.sparks, C.fly.x, C.fly.y, F.streaks * k);
    throwCoins(h.coins, C.fly.x, C.fly.y, F.coins, F.k);
    h.blaze(k);
    haptic("tick");
  }
  /** the console's rim under the last gear: a bow */
  private rim(x: number): number {
    const F = L.sigh.roll, off = (x - W / 2) / (W / 2);
    return this.low + F.y + F.bow * off * off;
  }
  /** nobody caught any: the last one has struck the console, it springs off and rolls away to the farther side */
  private roll(o: Gear, dt: number): void {
    const F = L.sigh.roll, end = o.way < 0 ? -L.run.wall : W + L.run.wall, long = Math.abs(end - o.sx), s = (F.s * long) / W, u = clamp01(o.t / s), x = lerp(o.sx, end, u * (F.slow + (1 - F.slow) * u)), v = (long * (F.slow + 2 * (1 - F.slow) * u)) / s;
    o.cog.calm = Math.min(1, o.cog.calm + dt / F.calmS);
    o.cog.roll((o.way * v * dt) / F.r);
    o.cog.pose(x, this.rim(x) - F.hop * Math.abs(Math.sin(u * Math.PI * F.hops)) * (1 - F.damp * u), o.cog.near * this.size * F.k, 0, 0, o.run.age + o.t, dt, 0, false);
    if (u < 1) return;
    o.where = "gone";
    o.cog.hide();
  }
  private fall(o: Gear, dt: number): void {
    const F = L.fall, R = L.sigh.roll, last = o.where === "last", up = clamp01(o.t / F.hopS), down = Math.max(0, o.t - F.hopS), y = o.sy - F.hop * outQuad(up) + (F.g * down * down) / 2, x = o.sx + o.way * F.vx * o.t;
    o.cog.pose(x, y, o.cog.near * this.size * (last ? lerp(1, R.k, smooth(0, R.smallS, o.t)) : 1), 0, F.g * down, o.run.age + o.t, dt, 0, false);
    o.cog.fade(clamp01((this.bottom - y) / F.fadeY));
    // its gleam lies with the lights: over the plate it falls behind
    o.cog.over.visible = false;
    if (last && y >= this.rim(x)) return this.strike(o, x);
    if (y < this.bottom) return;
    o.where = "gone";
    o.cog.hide();
  }
  /** the last gear strikes the console's rim */
  private strike(o: Gear, x: number): void {
    const F = L.sigh.roll, y = this.rim(x) + F.r;
    o.where = "rolls";
    o.run.age += o.t;
    o.t = 0;
    o.sx = x;
    o.way = x < W / 2 ? 1 : -1;
    this.blows.hit(x, y, F.flash, 0);
    throwLights(this.h.sparks, x, y, F.streaks);
    haptic("land");
  }
}
