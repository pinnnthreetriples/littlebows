// «Лови шестерёнки»: after a spin the emerald draws in light and throws it into a dial, eight jewelled gears fly out of its depth at the player's face and
// go round it for three seconds, nearer and nearer, past the glass and out of the depth again (gearRun.ts). They come in pieces that close on the way; a caught
// one flies apart, its light goes into the counter and its stone into the dial (gears/ring.ts). A fuse on the dial and the lamps are the clock, the last second is hotter; then the sum stands in light and goes into the emerald, or great
// words say that they got away. All of it is built ahead (gears/).
import { Container, type FederatedPointerEvent, type Sprite } from "pixi.js";
import { haptic } from "../../core/telegram";
import { reelsLook } from "../../design/parts/reels";
import { bigLook } from "../../design/parts/reelsBig";
import { gearsLook } from "../../design/parts/reelsGears";
import { bell, clamp01, inCubic, lerp, outBack, smooth } from "../../fx/curves";
import { type Emitter, fly } from "../../fx/particles";
import { words } from "../../i18n/reels/ru";
import type { Glyph } from "./counter";
import { away, jolt, leave, type Oval, oval, type Runner, run, runner, setOff, shove, shut, within } from "./gearRun";
import { Blows, drawIn, throwCoins, throwLights, throwScrews } from "./gears/blow";
import { Cog } from "./gears/cog";
import { Hall } from "./gears/hall";
import { Hand } from "./gears/hand";
import { Last } from "./gears/last";
import { ClockRing } from "./gears/ring";
import { Scores } from "./gears/score";
import { Title } from "./gears/title";
import { Lettering } from "./lettering";
import { spr } from "./parts";

const C = reelsLook.catch, L = gearsLook, G = L.gear, T = L.take, S = L.start, P = L.title, F = L.flight, H = L.hot, E = L.ring.end, R = L.sigh.roll, W = reelsLook.stage.w, GEM = reelsLook.console.gem, DK = reelsLook.console.k;
type Phase = "off" | "start" | "go" | "end";
/** a gear: not out yet, out, caught (its light is on the way to the counter), leaving when the time is over */
type Where = "in" | "out" | "comet" | "leaves" | "gone";
interface Gear { cog: Cog; /** the stone on its way to the dial, its place there (-1: it is there, or not caught) */ stone: Sprite; seat: number; streak: Sprite; head: Sprite; run: Runner; sx: number; sy: number; sk: number; t: number; where: Where; nth: number; owed: number; /** its light has come to the counter */ told: boolean }

export interface CatchHost {
  sparks: Emitter; coins: Emitter; say: (g: readonly Glyph[]) => void; punch: () => void;
  /** the lamps as a clock; how much they blaze */
  lamps: (pairs: number | null) => void; blaze: (k: number) => void;
  shake: (y: number, s: number) => void; camera: (k: number, x: number, y: number) => void;
  /** the console's gear ring turns by itself; the emerald flashes */
  turn: (by: number) => void; gem: () => void;
}

export class Catch {
  /** the cloth before the reels and the dial, under the arch */
  readonly veil = new Container({ label: "catchVeil" });
  readonly root = new Container({ label: "catch" });
  /** what shines over the gears: for the layer of all the lights */
  readonly over = new Container({ label: "catchOver" });
  private readonly glows = new Container({ label: "catchGlows" });
  private readonly field = new Container({ label: "gears" });
  /** the stones that fly to the dial, over the gears */
  private readonly stones = new Container({ label: "catchStones" });
  private readonly gleams = new Container({ label: "catchGleams" });
  private readonly blows = new Blows();
  /** how big the gears are on this field */
  private size = 1;
  /** the light the emerald draws in before it bursts */
  private readonly gem = [spr("rl_glow"), spr("rl_vd_burst")] as const;
  private ring!: ClockRing;
  private scores!: Scores;
  /** the glove shows how, if nobody has caught any for a while; the gear it follows */
  private readonly hand = new Hand();
  private aim: Gear | null = null;
  /** when the glove may come again */
  private late = 0;
  private hall!: Hall;
  private intro!: Title;
  /** the two lines of the rule under it */
  private readonly rule = new Container({ label: "rule" });
  private readonly last: Last;
  private readonly gears: Gear[] = [];
  /** the way round the dial */
  private readonly way: Oval = { x: W / 2, y: 0, rx: 0, ry: 0 };
  private phase: Phase = "off";
  private t = 0;
  private lit = 0;
  caught = 0;
  private top = 0;
  private low = 0;
  private gemY = 0;
  /** the cloth hangs from here to there */
  private roof = 0;
  private foot = 0;
  /** the dial's middle */
  private eyeY = 0;
  /** where the sum is to stand */
  private sumY = 0;
  private charge = 0;
  /** the heartbeats of the last second that have been */
  private beats = 0;
  private said = false;
  private thrown = false;
  /** how near the eye is, the punch of a blow */
  private eye = 0;
  private punch = 0;
  private done: ((n: number) => void) | null = null;
  constructor(private readonly h: CatchHost) {
    this.last = new Last({ sparks: h.sparks, coins: h.coins, blows: this.blows, shake: h.shake, lamps: h.blaze, gem: () => this.taken(), whole: () => this.whole() });
    this.glows.eventMode = this.over.eventMode = this.last.body.eventMode = "none";
    this.glows.addChild(this.last.rays);
    this.stones.eventMode = "none";
    this.root.addChild(this.glows, this.field, this.stones);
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
        this.hall = new Hall(this.h.sparks);
        this.veil.addChild(this.hall.body);
      },
      () => {
        this.ring = new ClockRing(this.h.sparks, C.n);
        this.veil.addChild(this.ring.body);
        this.glows.addChildAt(this.ring.lights, 0);
        this.glows.addChildAt(this.ring.trails, 0);
      },
      ...Array.from({ length: C.n }, (_, i) => () => this.gear(i)),
      () => {
        this.scores = new Scores(C.n, C.percent);
        this.scores.eventMode = "none";
        this.root.addChild(this.scores, this.hand, this.last.body);
      },
      () => {
        const c = (this.intro = new Title(P.intro, (i, y) => this.threw(i, y)));
        this.root.addChild(c.under, c.body);
        this.over.addChildAt(c.shine, 0);
      },
      () => {
        const [first, second] = words.catchRule, R = P.rule, a = new Lettering(first[0].length), plus = spr("rl_ct_plus", 0, 0, R.plus), b = new Lettering(first[1].length), low = new Lettering(second.length);
        a.text(first[0]);
        b.text(first[1]);
        low.text(second);
        // a word, the painted plus, the share: one line, its middle at 0
        const all = a.wide + plus.width + b.wide + R.gap[0] + R.gap[1];
        a.x = (a.wide - all) / 2;
        plus.x = a.wide + R.gap[0] + plus.width / 2 - all / 2;
        b.x = (all - b.wide) / 2;
        low.y = (R.y[1] - R.y[0]) / R.k;
        this.rule.addChild(a, plus, b, low);
        this.rule.eventMode = "none";
        this.rule.visible = false;
        this.root.addChild(this.rule);
      },
      ...this.last.steps(),
      () => this.seat(),
    ];
  }
  private gear(i: number): void {
    const cog = new Cog(i, C.n), stone = spr("rl_pt_hub"), streak = spr("rl_fm_streak"), head = spr("rl_vd_burst");
    streak.anchor.x = G.tail.ax;
    streak.blendMode = head.blendMode = "add";
    streak.visible = head.visible = stone.visible = false;
    this.stones.addChild(stone);
    this.gears.push({ cog, stone, seat: -1, streak, head, run: runner(), sx: 0, sy: 0, sk: 1, t: 0, where: "in", nth: 0, owed: 0, told: false });
    this.glows.addChild(cog.under);
    this.field.addChild(cog.box);
    this.gleams.addChild(cog.over, streak, head);
  }
  /** `top`: the arch's foot; `desk`: where the console begins; `end`: the stage's end */
  place(top: number, desk: number, end: number): void {
    const up = reelsLook.paper.above;
    this.top = top;
    this.low = desk + C.over;
    this.gemY = desk + GEM.y * DK;
    this.size = lerp(G.short.least, 1, clamp01((this.low - top) / G.short.tall));
    for (const s of this.gem) s.position.set(GEM.x * DK, this.gemY);
    this.foot = end;
    this.roof = top - up;
    this.seat();
  }
  private seat(): void {
    const { top, low } = this, tall = low - top;
    this.eyeY = top + tall * L.ring.y;
    oval(this.way, W / 2, this.eyeY, top, low);
    this.sumY = top + tall * L.last.y;
    this.ring?.place(this.eyeY, this.sumY);
    this.hall?.place(this.roof, this.foot, this.eyeY);
    this.last.place(top + tall * L.last.y, top + tall * L.sigh.y, GEM.x * DK, this.gemY);
  }

  // ---- the game ----
  /** Resolves with how many were caught, once all of it has gone. */
  open(): Promise<number> {
    this.shuffle();
    this.phase = "start";
    this.t = this.caught = this.beats = this.charge = this.punch = this.eye = 0;
    this.said = this.thrown = false;
    this.late = L.hand.late;
    this.lit = C.clockK;
    this.last.hide();
    this.hand.drop();
    this.aim = null;
    this.scores.clear();
    this.blows.clear();
    this.ring.hide();
    this.root.visible = this.veil.visible = this.over.visible = true;
    this.hall.open();
    this.intro.hide();
    this.rule.visible = false;
    this.h.lamps(C.clockK);
    this.h.shake(S.shiver, L.hall.inS);
    haptic("spinStart");
    this.step(0);
    return new Promise((done) => (this.done = done));
  }
  /** the places round the dial are dealt out anew */
  private shuffle(): void {
    const turn = Math.random() * Math.PI * 2;
    this.gears.forEach((o, i) => {
      setOff(o.run, i, C.n, turn, this.way);
      o.where = "in";
      o.t = o.owed = 0;
      o.seat = -1;
      o.told = false;
      o.cog.hide();
      o.streak.visible = o.head.visible = o.stone.visible = false;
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
    let best: Gear | null = null, near = Infinity;
    for (const o of this.gears) {
      if (o.where !== "out" || !within(o.run)) continue;
      // one at the glass is as wide as it is seen
      const d = Math.hypot(o.run.x - p.x, o.run.y - p.y);
      if (d < near && d < Math.max(G.touch, (o.run.k * o.cog.own * G.d) / 2)) [best, near] = [o, d];
    }
    if (best) this.take(best);
    else this.miss(p.x, p.y);
  }
  /** the finger found nothing: a small ring, the gears round it whirl */
  private miss(x: number, y: number): void {
    this.blows.hit(x, y, T.miss.flash, T.miss.hoop);
    throwLights(this.h.sparks, x, y, T.miss.streaks);
    throwScrews(this.h.coins, x, y, T.miss.screws, 0.6); // not-look: a weaker blow than a gear's
    for (const o of this.gears) {
      if (o.where !== "out") continue;
      shove(o.run, x, y, T.miss.shove);
      jolt(o.run, T.miss.jolt * clamp01(1 - Math.hypot(o.run.x - x, o.run.y - y) / F.spring.far));
      o.run.whirl = Math.max(o.run.whirl, F.spring.whirl * T.miss.whirl);
    }
    haptic("tick");
  }
  /** it bursts under the finger, in the same frame; its light leaves at once and the wheel goes out white in the blow */
  private take(o: Gear): void {
    o.nth = ++this.caught;
    o.sx = o.run.x;
    o.sy = o.run.y;
    o.sk = Math.max(o.run.k, F.from);
    o.t = 0;
    this.hand.hide();
    this.pop(o);
  }
  /** the later a catch, the stronger */
  private pop(o: Gear): void {
    const { sparks } = this.h, u = (o.nth - 1) / (C.n - 1), x = o.sx, y = o.sy;
    o.where = "comet";
    o.seat = o.nth - 1;
    // its pieces fly behind those that are still to be caught
    this.field.addChildAt(o.cog.box, 0);
    this.blows.hit(x, y, lerp(T.flash[0], T.flash[1], u), lerp(T.hoop[0], T.hoop[1], u), T.apart.quick);
    throwLights(sparks, x, y, lerp(T.streaks[0], T.streaks[1], u));
    for (const g of this.gears) if (g.where === "out") shove(g.run, x, y, lerp(T.shove[0], T.shove[1], u));
    this.h.blaze(lerp(T.lamps[0], T.lamps[1], u));
    this.scores.leap(o.nth - 1, x, y, u, this.top);
    this.punch = Math.max(this.punch, 0.4 + u / 2); // not-look: a share of the camera's punch
    haptic(u > 0.5 ? "big" : "win");
    if (this.caught === C.n) this.stop();
  }
  /** the light has reached the dial: it bursts, the clockwork is out */
  private burst(): void {
    const { sparks, coins } = this.h, x = W / 2, y = this.eyeY;
    this.phase = "go";
    this.t = 0;
    this.punch = 1;
    this.gem[0].visible = this.gem[1].visible = false;
    this.blows.hit(x, y, S.flash, S.flash * 2);
    throwLights(sparks, x, y, S.streaks);
    throwScrews(coins, x, y, S.screws, 1.3); // not-look: a little stronger than out of a gear
    this.ring.release();
    this.ring.beat();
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
    let i = 0;
    for (const o of this.gears) {
      if (o.where === "in" || (o.where === "out" && o.run.leg === "gap")) {
        o.where = "gone";
        o.cog.hide();
      }
      if (o.where !== "out") continue;
      o.where = "leaves";
      // nobody caught any: they fly past the player; else they fall apart, out of the sum's way
      leave(o.run, !n, i++ * (n ? F.dropLag : F.fleeLag));
    }
    this.hand.hide();
    this.ring.close();
    this.scores.hurry();
    this.h.lamps(n === C.n ? C.clockK : 0);
    this.last.open(n, C.n, C.percent);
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
    this.intro.hide();
    for (const o of this.gears) o.cog.hide();
    this.root.visible = this.veil.visible = false;
    this.h.camera(0, 0, 0);
    this.done?.(this.caught);
  }

  // ---- every frame ----
  step(dt: number): void {
    if (this.over.visible) {
      // the last flash outlives the game
      this.blows.step(dt);
      if (this.phase === "off" && !this.blows.burning) this.over.visible = false;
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
  /** a word of the title has struck */
  private threw(i: number, y: number): void {
    const { h } = this, at = this.titleY + y;
    this.blows.hit(W / 2, at, P.flash, P.flash * (i + 2)); // not-look: the second hoop runs farther
    throwLights(h.sparks, W / 2, at, P.streaks);
    h.shake(P.shake, 0.35); // not-look: as long as it rings
    h.blaze(1);
    haptic("big");
  }
  private get titleY(): number {
    return this.top + (this.low - this.top) * P.y;
  }
  /** the cloth falls, light goes into the emerald, the title is thrown and drawn into the dial, the light flies after it */
  private begin(dt: number): void {
    const { t, h, intro, rule } = this, y = this.titleY, out = clamp01((t - P.leaveAt) / P.leaveS), u = inCubic(out), R = P.rule;
    this.hall.step(dt, t, 0, L.hall.rays.a);
    h.turn(-dt * S.turn * clamp01(t / C.ready));
    this.charge += dt;
    if (this.charge > S.charge.life / 4 && t < C.ready - P.beam - S.charge.life / 2) {
      this.charge = 0;
      drawIn(h.sparks, GEM.x * DK, this.gemY);
    }
    if (t >= P.at && !this.thrown) {
      this.thrown = true;
      intro.say();
    }
    intro.pose(W / 2, y, 1, 1);
    intro.step(dt, 0, 0);
    if (out > 0) intro.break();
    const v = (t - R.at) / R.s;
    rule.visible = v > 0 && out < 1;
    rule.position.set(W / 2, lerp(y + R.y[0], this.eyeY, u));
    rule.scale.set(R.k * lerp(R.from, 1, outBack(v, R.over)) * (1 - u));
    if (t >= P.ringAt && !this.ring.body.visible) this.ring.open();
    const was = this.ring.locked;
    this.ring.step(dt, 0, 1, 0);
    if (!was && this.ring.locked) this.locks();
    this.gather(dt, clamp01(t / (C.ready - P.beam)), inCubic((t - C.ready + P.beam) / P.beam));
    if (out >= 1 && !this.said) {
      this.said = true;
      // nothing is caught yet: no number, or it would be read as a lost win
      h.say([]);
    }
    if (t >= C.ready) this.burst();
  }
  /** the dial's four quarters have closed */
  private locks(): void {
    const { sparks, coins } = this.h;
    this.ring.beat();
    this.blows.hit(W / 2, this.eyeY, E.flash / 2, E.hoop);
    for (let q = 0; q < 4; q++) throwLights(sparks, W / 2 + L.ring.seats.r * (q % 2 ? 1 : -1), this.eyeY + L.ring.seats.r * (q > 1 ? 1 : -1), E.streaks / 4); // not-look: at the four joints
    throwScrews(coins, W / 2, this.eyeY, T.miss.screws);
    this.h.shake(E.shake, 0.3); // not-look: as long as it rings
    haptic("land");
  }
  /** the shutter has slammed: the time is over */
  private slam(): void {
    this.blows.hit(W / 2, this.eyeY, E.flash, E.hoop);
    throwLights(this.h.sparks, W / 2, this.eyeY, E.streaks);
    throwScrews(this.h.coins, W / 2, this.eyeY, E.streaks / 2);
    this.h.shake(E.shake, 0.35); // not-look: as long as it rings
    this.h.blaze(1);
    this.punch = 1;
    haptic("big");
  }
  /** the emerald grows bright, `u` 0 to 1; its light flies up to the dial, `up` 0 to 1 */
  private gather(dt: number, u: number, up: number): void {
    const [glow, star] = this.gem, k = u * u, shiver = 1 + 0.1 * Math.sin(this.t * S.shiverHz) * u; // not-look: a tenth of its size
    glow.visible = star.visible = true;
    glow.position.set(lerp(GEM.x * DK, W / 2, up), lerp(this.gemY, this.eyeY, up));
    star.position.copyFrom(glow.position);
    glow.alpha = star.alpha = k;
    glow.scale.set(S.gem.glow * k * shiver * (1 - up / 2)); // not-look: the light that flies is half as wide
    star.scale.set(S.gem.star * k * shiver);
    star.rotation += dt * S.gem.turn * u;
  }
  private play(dt: number): void {
    const { t } = this, left = clamp01(1 - t / C.time), hot = smooth(H.at, C.time, t), lit = Math.ceil(C.clockK * left);
    if (lit !== this.lit) this.h.lamps((this.lit = lit));
    this.hall.step(dt, L.hall.inS, 0, L.hall.rays.a + L.hall.rays.hot * hot);
    this.hall.dust(dt, this.eyeY, hot);
    // its last pieces fall
    if (t < L.few + bigLook.title.shards.s) this.intro.step(dt, 0, 0);
    else if (this.intro.on) this.intro.hide();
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
      if (o.where !== "in" || t < L.out[i]) continue;
      o.where = "out";
      this.field.addChildAt(o.cog.box, 0);
      haptic("tick");
    }
    this.show(dt);
    if (t >= C.time) this.stop();
  }
  /** nobody has caught any yet: the glove comes over the nearest gear, goes with it and pokes at it once; after a while at another */
  private show(dt: number): void {
    const { hand } = this, H = L.hand;
    if (hand.poked && hand.shown) {
      hand.hide();
      this.late = this.t + H.again;
    }
    if (!this.caught && this.t > this.late && this.t < H.until && !hand.shown && !hand.visible) {
      let best = 0;
      this.aim = null;
      for (let i = 0; i < this.gears.length; i++) {
        const o = this.gears[i], left = o.run.leg === "glide" ? o.run.s - o.run.t : 0;
        // the one that will hang there longest
        if (o.where === "out" && left > best && Math.abs(o.run.y - this.eyeY) > H.clear) [this.aim, best] = [o, left];
      }
      if (!this.aim) return;
      hand.position.set(this.aim.run.x, this.aim.run.y);
      hand.turn(this.aim.run.x > W * H.turn, H.small);
      hand.show();
    }
    const { aim } = this;
    if (!aim || !hand.visible && !hand.shown) return;
    const k = 1 - Math.exp(-dt * H.follow), on = aim.where === "out" && aim.run.leg === "glide", x = on ? lerp(hand.x, aim.run.x, k) : hand.x, y = on ? lerp(hand.y, aim.run.y, k) : hand.y;
    if (hand.step(dt, x, y)) throwLights(this.h.sparks, x, y, T.miss.streaks);
  }
  private close(dt: number): void {
    const { last, t } = this, out = clamp01((t - last.leave) / (last.whole - last.leave));
    if (this.ring.step(dt, 0, 0, 1)) this.slam();
    if (!this.caught) this.roll(t - R.at, dt);
    this.hand.hide();
    this.hand.step(dt, this.hand.x, this.hand.y);
    last.step(dt);
    this.hall.step(dt, L.hall.inS, smooth(0, 1, out), this.caught ? L.hall.rays.sum : L.hall.rays.none);
    if (out < 1) return;
    this.h.lamps(null);
    this.finish();
  }
  /** nobody caught any: the last gear rolls along the words, tips off their end and falls */
  private roll(t: number, dt: number): void {
    const o = this.gears[0], late = t - R.s;
    if (t < 0 || o.where !== "gone") return;
    const s = Math.max(0, late), u = Math.min(1, t / R.s), x = lerp(R.from, R.to, u) + R.v * s, side = (x - W / 2) / (W / 2), y = this.top + (this.low - this.top) * L.sigh.y + R.y + R.arch * side * side - R.hop * Math.abs(Math.sin(u * Math.PI * R.hops)) + s * ((s * R.g) / 2 - R.up);
    if (y > this.low + W / 4) return o.cog.hide(); // not-look: well under the edge
    o.cog.pose(x, y, R.k * o.cog.own * this.size, 1, R.v, 0, F.spring.whirl / 4, t, dt, clamp01(s * 2), false); // not-look: it loosens as it falls
    o.cog.fade(1);
  }
  private lens(dt: number): void {
    const M = L.camera, go = this.phase === "go", to = go ? M.run + M.hot * smooth(H.at, C.time, this.t) : 0;
    this.eye = lerp(this.eye, to, 1 - Math.exp(-dt * M.ease));
    this.punch *= Math.exp(-dt * M.damp);
    this.h.camera(this.eye + M.punch * this.punch, W / 2, (this.top + this.low) / 2);
  }
  private move(o: Gear, dt: number): void {
    if (o.where === "in") return;
    o.t += dt;
    if (o.seat >= 0) this.stone(o);
    if (o.where === "gone") return;
    if (o.where === "comet") this.comet(o, dt);
    else this.loosely(o, dt);
  }
  private loosely(o: Gear, dt: number): void {
    const { cog, run: r } = o, lap = r.lap, quick = r.leg === "glide" ? 0 : G.rush, was = r.open;
    run(r, dt, this.way);
    // it snaps shut at the glass
    if (!r.lap && shut(r, was)) throwLights(this.h.sparks, r.x, r.y, F.snap);
    if (away(r)) {
      o.where = "gone";
      return cog.hide();
    }
    // out of the depth again: behind all the others
    if (r.lap !== lap) this.field.addChildAt(cog.box, 0);
    cog.pose(r.x, r.y, r.k * cog.own * this.size, r.near, r.vx, r.vy, r.whirl + quick, r.age, dt, r.open, r.leg === "glide" && !this.caught && this.phase === "go");
    cog.fade(r.alpha);
  }
  /** its stone flies to its place in the dial and locks there; the last of all eight goes right to where the sum is to stand */
  private stone(o: Gear): void {
    const M = T.stone, { stone, seat } = o, u = clamp01((o.t - M.at) / M.s), q = Math.pow(u, M.pow), over = this.phase === "end" && o.t - this.t < L.few, cx = W / 2, cy = this.eyeY, x = over ? cx : this.ring.seatX(seat), y = over ? this.sumY : this.ring.seatY(seat);
    stone.visible = u > 0 && u < 1 && this.ring.body.visible;
    if (over) stone.position.set(lerp(o.sx, x, q), lerp(o.sy, y, q));
    else {
      // round the dial, not over its number
      const a = Math.atan2(o.sy - cy, o.sx - cx), turn = Math.atan2(y - cy, x - cx) - a, near = a + Math.atan2(Math.sin(turn), Math.cos(turn)) * q, r = lerp(Math.max(L.ring.seats.r, Math.hypot(o.sx - cx, o.sy - cy)), L.ring.seats.r, q);
      stone.position.set(cx + Math.cos(near) * r, cy + Math.sin(near) * r);
    }
    stone.rotation = M.spin * q;
    stone.scale.set(lerp(o.sk * o.cog.own * this.size * G.parts.hub.k, L.ring.seats.k * L.ring.seats.big, q) * (1 + M.swell * bell(u)));
    if (u < 1) return;
    o.seat = -1;
    this.ring.fill(seat);
    if (this.phase !== "go") return;
    this.blows.hit(x, y, M.flash, 0);
    throwLights(this.h.sparks, x, y, M.streaks);
    haptic("tick");
  }
  /** its light flies to the counter on a bow, faster and faster */
  private comet(o: Gear, dt: number): void {
    const M = T.comet, { streak, head } = o, long = Math.hypot(o.sx - C.fly.x, o.sy - C.fly.y), u = clamp01(o.t / lerp(M.s[0], M.s[1], long / M.far)), q = Math.pow(u, M.pow), a = (1 - q) * (1 - q), b = 2 * (1 - q) * q, c = q * q, off = Math.hypot(o.sx - W / 2, o.sy - this.eyeY) || 1, apart = o.cog.burst(o.sx, o.sy, o.sk * o.cog.own * this.size, o.t, (o.sx - W / 2) / off, (o.sy - this.eyeY) / off);
    const cx = o.sx < W / 2 ? M.edge : W - M.edge, cy = lerp(o.sy, C.fly.y, M.bow), x = a * o.sx + b * cx + c * C.fly.x, y = a * o.sy + b * cy + c * C.fly.y;
    const vx = 2 * ((1 - q) * (cx - o.sx) + q * (C.fly.x - cx)), vy = 2 * ((1 - q) * (cy - o.sy) + q * (C.fly.y - cy));
    head.position.set(x, y);
    head.scale.set(lerp(M.head, M.headEnd, q));
    head.rotation += dt * 4;
    streak.position.set(x, y);
    streak.rotation = Math.atan2(vy, vx);
    streak.scale.set(M.long * clamp01(u * 3) * lerp(1, 0.6, q), M.wide * lerp(1, 0.6, q)); // not-look: a little less at its end
    o.owed += dt;
    if (o.owed > M.spark && u < 1) {
      o.owed = 0;
      fly(this.h.sparks, L.comet, x, y, 1);
    }
    head.visible = streak.visible = u < 1;
    if (u >= 1 && !o.told) {
      o.told = true;
      this.arrive(o.nth);
    }
    if (u >= 1 && !apart) o.where = "gone";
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
}
