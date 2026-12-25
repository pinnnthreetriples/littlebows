// «Лови шестерёнки»: after a spin the glove drops from the arch and snaps its fingers, the velvet runs over the reels; the emerald draws in light and throws it into a dial, eight jewelled gears are thrown out of it, great heavy ones and small quick ones, and
// scatter over the stage for three seconds: they bounce off its four edges, which spark, and off each other (gearRun.ts). A caught
// one flies apart, its light goes into the counter and its stone into the dial (gears/ring.ts). A fuse on the dial and the lamps are the clock, the last second is hotter; then the sum stands in light and goes into the emerald, or great
// words say that they got away. All of it is built ahead (gears/).
import { Container, type FederatedPointerEvent, type Sprite } from "pixi.js";
import { accent } from "./sound";
import { haptic } from "../../core/telegram";
import { reelsLook } from "../../design/parts/reels";
import { gearsLook } from "../../design/parts/reelsGears";
import { bell, clamp01, inCubic, lerp, smooth } from "../../fx/curves";
import { type Emitter, fly } from "../../fx/particles";
import type { Glyph } from "./counter";
import { away, type Field, jolt, leave, meet, press, type Runner, run, runner, setOff, shove, shut, stage, within } from "./gearRun";
import { Blows, drawIn, throwBits, throwLights, throwScrews } from "./gears/blow";
import { Cog } from "./gears/cog";
import { Dents, throwSparks } from "./gears/edge";
import { Hall } from "./gears/hall";
import { Hand } from "./gears/hand";
import { Last } from "./gears/last";
import { Letters } from "./gears/letters";
import { ClockRing } from "./gears/ring";
import { Scores } from "./gears/score";
import { Snap } from "./gears/snap";
import { Vow } from "./gears/vow";
import { spr } from "./parts";

const C = reelsLook.catch, L = gearsLook, G = L.gear, T = L.take, S = L.start, P = L.title, F = L.flight, H = L.hot, E = L.ring.end, R = L.sigh.roll, Q = L.haste, K = L.call, W = reelsLook.stage.w, N = L.ring.whole, Z = N.eight, GEM = reelsLook.console.gem, DK = reelsLook.console.k;
type Phase = "off" | "call" | "start" | "go" | "end";
/** a gear: not out yet, out, caught (its light is on the way to the counter), leaving when the time is over */
type Where = "in" | "out" | "comet" | "leaves" | "gone";
interface Gear { cog: Cog; /** the stone on its way to the dial, its place there (-1: it is there, or not caught) */ stone: Sprite; seat: number; streak: Sprite; head: Sprite; run: Runner; sx: number; sy: number; sk: number; t: number; where: Where; nth: number; owed: number; /** the light its stone draws behind it */ wake: Sprite; /** its light has come to the counter */ told: boolean }

export interface CatchHost {
  sparks: Emitter; coins: Emitter; say: (g: readonly Glyph[]) => void; punch: () => void;
  /** the lamps as a clock; how much they blaze */
  lamps: (pairs: number | null) => void; blaze: (k: number) => void; /** light runs down the garland from the crown and back up again */ laps: () => void;
  shake: (y: number, s: number) => void; /** a blow the whole theatre feels, units */ quake: (a: number) => void; /** the console's light comes back */ wake: () => void; camera: (k: number, x: number, y: number) => void;
  /** the console's gear ring turns by itself; the emerald flashes */
  turn: (by: number) => void; gem: () => void;
}

export class Catch {
  /** the cloth before the reels and the dial, under the arch */
  readonly veil = new Container({ label: "catchVeil" });
  readonly root = new Container({ label: "catch" });
  /** what shines over the gears: for the layer of all the lights */
  readonly over = new Container({ label: "catchOver" });
  /** what is read over all the lights: the scores */
  readonly front = new Container({ label: "catchFront", eventMode: "none" });
  /** the chance waits for the next spin */
  readonly vow = new Vow();
  private readonly glows = new Container({ label: "catchGlows" });
  private readonly field = new Container({ label: "gears" });
  /** the stones that fly to the dial, over the gears */
  private readonly stones = new Container({ label: "catchStones" });
  private readonly gleams = new Container({ label: "catchGleams" });
  private readonly blows = new Blows();
  /** the blow of the title: behind its letters */
  private readonly slams = new Blows(1);
  /** the edges that were struck */
  private readonly dents = new Dents();
  /** how big the gears are on this field */
  private size = 1;
  /** a catch: the other gears all but stand for so long, s */
  private still = 0;
  /** how near the end it is, 0..1 */
  private hot = 0;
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
  private readonly snap = new Snap();
  /** the game is asked for: it begins once the velvet is shut */
  private wanted = false;
  private intro!: Letters;
  private readonly last: Last;
  private readonly gears: Gear[] = [];
  /** where they fly, how this game is dealt */
  private readonly ground: Field = stage();
  private deal = 0;
  private phase: Phase = "off";
  /** a tap has hurried what is only show */
  private hasty = false;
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
  /** all of them are caught: s of the game then, the clock stands; the dial is whole until the last stone has locked */
  private full = -1;
  private said = false;
  private thrown = false;
  /** how near the eye is, the punch of a blow */
  private eye = 0;
  private punch = 0;
  private done: ((n: number) => void) | null = null;
  constructor(private readonly h: CatchHost) {
    this.last = new Last({ sparks: h.sparks, coins: h.coins, blows: this.blows, shake: h.shake, lamps: h.blaze, dark: (on) => h.lamps(on ? 0 : C.clockK), laps: h.laps, gem: () => this.taken(), whole: () => this.whole() });
    this.glows.eventMode = this.over.eventMode = this.last.body.eventMode = "none";
    this.glows.addChild(this.last.rays, this.slams);
    this.stones.eventMode = "none";
    this.root.addChild(this.glows, this.field, this.stones);
    this.over.addChild(this.dents, this.gleams, this.last.shine, ...this.gem, this.blows, this.vow);
    this.gem[0].tint = S.gem.tint;
    for (const s of this.gem) {
      s.blendMode = "add";
      s.visible = false;
    }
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
  /** the velvet is shut: nothing of the reels is seen */
  get covers(): boolean {
    return this.on && this.veil.visible && this.hall.shut;
  }
  /** its pictures and words, made ahead one a step */
  steps(): (() => void)[] {
    return [
      () => {
        this.hall = new Hall(this.h.sparks);
        this.veil.addChild(this.hall.body, this.snap);
      },
      () => {
        this.ring = new ClockRing(this.h.sparks, C.n);
        this.veil.addChildAt(this.ring.body, 1);
        this.glows.addChildAt(this.ring.lights, 0);
        this.glows.addChildAt(this.ring.trails, 0);
      },
      ...Array.from({ length: C.n }, (_, i) => () => this.gear(i)),
      () => {
        this.scores = new Scores(C.n, C.percent);
        this.front.addChild(this.scores);
        this.root.addChild(this.hand, this.last.body);
      },
      () => {
        const c = (this.intro = new Letters(P.intro, (x, y) => this.threw(x, y), () => this.titled()));
        this.root.addChild(c.under, c.body);
        this.over.addChildAt(c.shine, 0);
      },
      ...this.last.steps(),
      () => this.seat(),
    ];
  }
  private gear(i: number): void {
    const cog = new Cog(i), stone = spr("rl_pt_hub"), streak = spr("rl_fm_streak"), wake = spr("rl_fm_streak"), head = spr("rl_vd_burst");
    streak.anchor.x = wake.anchor.x = G.tail.ax;
    wake.tint = T.stone.wake.tint;
    streak.blendMode = wake.blendMode = head.blendMode = "add";
    streak.visible = wake.visible = head.visible = stone.visible = false;
    this.stones.addChild(stone);
    this.gears.push({ cog, stone, seat: -1, streak, head, run: runner(), sx: 0, sy: 0, sk: 1, t: 0, where: "in", nth: 0, owed: 0, wake, told: false });
    this.glows.addChild(cog.under);
    this.field.addChild(cog.box);
    this.glows.addChild(wake);
    this.gleams.addChild(cog.over, streak, head);
  }
  /** `top`: the arch's foot; `desk`: where the console begins; `end`: the stage's end */
  place(top: number, desk: number, end: number): void {
    const up = reelsLook.paper.above;
    this.top = top;
    this.low = desk + C.over;
    this.gemY = desk + GEM.y * DK;
    this.vow.place(desk);
    this.size = lerp(G.short.least, 1, clamp01((this.low - top) / G.short.tall));
    for (const s of this.gem) s.position.set(GEM.x * DK, this.gemY);
    this.foot = end;
    this.roof = top - up;
    this.seat();
  }
  private seat(): void {
    const { top, low } = this, tall = low - top;
    this.eyeY = top + tall * L.ring.y;
    const at = this.ground;
    at.x = W / 2;
    at.y = this.eyeY;
    at.x0 = F.side;
    at.x1 = W - F.side;
    at.y0 = top + F.roof;
    at.y1 = low - C.over + F.floor.top;
    this.sumY = top + tall * L.last.y;
    this.ring?.place(this.eyeY, this.sumY);
    this.hall?.place(this.roof, this.foot, this.eyeY);
    this.last.place(top + tall * L.last.y, top + tall * L.sigh.y, GEM.x * DK, this.gemY, top, low - C.over);
  }

  // ---- the game ----
  /** The glove calls the velvet, `lost`: once the loss has been seen; the game waits for `open`. */
  summon(lost = false): void {
    if (this.phase !== "off") return;
    this.shuffle();
    this.phase = "call";
    this.wanted = false;
    this.caught = this.beats = this.charge = this.punch = this.eye = this.still = 0;
    this.t = lost ? -K.lost : 0;
    this.full = -1;
    this.hot = 0;
    this.said = this.thrown = this.hasty = false;
    this.late = L.hand.late;
    this.lit = C.clockK;
    this.last.hide();
    this.hand.drop();
    this.aim = null;
    this.scores.clear();
    this.blows.clear();
    this.slams.clear();
    this.dents.clear();
    this.ring.hide();
    this.intro.hide();
    if (!lost) this.enter();
  }
  /** the glove comes; the lamps are out: something is about to happen */
  private enter(): void {
    this.root.visible = this.veil.visible = this.over.visible = true;
    this.hall.open();
    this.snap.start(this.top);
    this.h.lamps(0);
  }
  /** Resolves with how many were caught, once all of it has gone. */
  open(): Promise<number> {
    this.summon();
    this.wanted = true;
    return new Promise((done) => (this.done = done));
  }
  /** the glove, the snap, the velvet that runs from it; then the game */
  private call(dt: number): void {
    const { h, snap, t } = this;
    if (t < 0) return;
    if (!this.veil.visible) this.enter();
    if (snap.step(dt)) {
      this.blows.hit(snap.at.x, snap.at.y, K.flash, K.hoop);
      throwLights(h.sparks, snap.at.x, snap.at.y, K.streaks);
      h.quake(K.quake);
      accent("gear");
      haptic("spinStart");
    }
    if (t >= K.snap) this.cloth(dt, 0, 0);
    if (!this.wanted || t < K.s) return;
    this.phase = "start";
    this.t = 0;
    h.lamps(C.clockK);
  }
  /** the velvet and its light; its halves strike each other */
  private cloth(dt: number, rays: number, hot: number): void {
    this.hall.words = this.phase !== "go";
    if (!this.hall.step(dt, rays, hot)) return;
    const { h } = this, J = L.hall.seam;
    this.hall.seam((x, y) => throwBits(h.sparks, x, y, J.n, J.size)); // frame-ok: once, as they meet
    h.quake(K.meet.quake);
    h.blaze(K.meet.lamps);
    accent("paper");
    haptic("land");
  }
  /** the ways out of the dial are dealt out anew */
  private shuffle(): void {
    this.deal = Math.random() * Math.PI * 2;
    this.gears.forEach((o) => {
      o.where = "in";
      o.t = o.owed = 0;
      o.seat = -1;
      o.told = false;
      o.cog.hide();
      o.streak.visible = o.wake.visible = o.head.visible = o.stone.visible = false;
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
    this.h.laps();
    this.hall.beat(1);
    this.h.quake(N.sum);
    this.blows.hit(C.fly.x, C.fly.y, T.land.flash, T.land.flash * 2);
  }
  private touch(e: FederatedPointerEvent): void {
    const p = this.field.toLocal(e.global);
    if (this.phase !== "go") return this.hurry(p.x, p.y);
    let best: Gear | null = null, near = Infinity;
    for (const o of this.gears) {
      if (o.where !== "out" || !within(o.run)) continue;
      const d = Math.hypot(o.run.x - p.x, o.run.y - p.y);
      if (d < near && d < G.touch) [best, near] = [o, d];
    }
    if (best) this.take(best);
    else this.miss(p.x, p.y);
  }
  /** nothing is to be caught: the rest of the show runs quicker */
  private hurry(x: number, y: number): void {
    if (this.phase === "end" && this.t < Q.end) return;
    this.hasty = true;
    this.blows.hit(x, y, T.miss.flash, 0);
    accent("tick");
    haptic("tick");
  }
  private get hurried(): boolean {
    return this.hasty && (this.phase === "end" || (this.phase === "start" && this.t > Q.start));
  }
  /** the finger found nothing: a ring on the cloth, screws off it, the gears round it start */
  private miss(x: number, y: number): void {
    this.blows.hit(x, y, T.miss.flash, T.miss.hoop);
    throwLights(this.h.sparks, x, y, T.miss.streaks);
    throwScrews(this.h.coins, x, y, T.miss.screws, 0.6); // not-look: a weaker blow than a gear's
    for (const o of this.gears) {
      if (o.where !== "out") continue;
      shove(o.run, x, y, T.miss.shove);
      jolt(o.run, T.miss.jolt * clamp01(1 - Math.hypot(o.run.x - x, o.run.y - y) / T.miss.far));
    }
    accent("lock");
    haptic("press");
  }
  /** it bursts under the finger, in the same frame; its light leaves at once and the wheel goes out white in the blow */
  private take(o: Gear): void {
    o.nth = ++this.caught;
    o.sx = o.run.x;
    o.sy = o.run.y;
    o.sk = Math.max(o.run.k, 0.6); // not-look: one that is still in the dial's mouth
    this.still = T.still.s;
    o.t = 0;
    this.hand.hide();
    this.pop(o);
  }
  /** The later a catch, the stronger; in the last second each strikes as hard as the last of all. */
  private pop(o: Gear): void {
    const { sparks } = this.h, u = Math.max((o.nth - 1) / (C.n - 1), this.hot), x = o.sx, y = o.sy;
    o.where = "comet";
    o.seat = o.nth - 1;
    // its pieces fly behind those that are still to be caught
    this.field.addChildAt(o.cog.box, 0);
    this.blows.hit(x, y, lerp(T.flash[0], T.flash[1], u), lerp(T.hoop[0], T.hoop[1], u), T.apart.quick, T.soft);
    throwScrews(this.h.coins, x, y, T.screws);
    throwLights(sparks, x, y, lerp(T.streaks[0], T.streaks[1], u));
    for (const g of this.gears) if (g.where === "out") shove(g.run, x, y, lerp(T.shove[0], T.shove[1], u));
    this.h.blaze(lerp(T.lamps[0], T.lamps[1], u));
    this.scores.leap(o.nth - 1, x, y, u, this.eyeY, this.top, this.low);
    // each catch the dial answers louder
    const M = T.grow;
    this.ring.beat();
    this.hall.won = o.nth / C.n;
    this.hall.beat(u);
    if (o.nth >= M.from) this.blows.hit(W / 2, this.eyeY, 0, M.hoop + M.more * (o.nth - M.from), 2, 0); // not-look: only its hoop
    if (o.nth >= M.quakeFrom || this.hot > 0) this.h.quake(M.quake + M.step * Math.max(0, o.nth - M.quakeFrom, M.late * this.hot));
    this.punch = Math.max(this.punch, 0.4 + u / 2); // not-look: a share of the camera's punch
    accent("catch");
    haptic("big");
    // the last stone flies to its place first
    if (this.caught === C.n) this.full = this.t;
  }
  /** the light has reached the dial: it bursts, the clockwork is out */
  private burst(): void {
    const { sparks, coins } = this.h, x = W / 2, y = this.eyeY;
    this.phase = "go";
    this.hasty = false;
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
    accent("scatter");
    haptic("big");
  }
  /** the time is over, or all of them are caught */
  private stop(): void {
    const n = this.caught;
    this.phase = "end";
    this.t = 0;
    let i = 0;
    for (const o of this.gears) {
      if (o.where === "in") {
        o.where = "gone";
        o.cog.hide();
      }
      if (o.where !== "out") continue;
      o.where = "leaves";
      // nobody caught any: they run off the screen; else they fall apart, out of the sum's way
      leave(o.run, !n, i++ * (n ? F.dropLag : F.fleeLag), this.ground);
    }
    this.hand.hide();
    this.ring.close();
    this.scores.hurry();
    this.h.lamps(n === C.n ? C.clockK : 0);
    this.last.open(n, C.n, C.percent);
    // the stones fly together where it will stand
    if (n) this.ring.aim((this.sumY = this.last.at));
  }
  /** the sum has gone into the emerald: it waits there for the next spin */
  private taken(): void {
    const M = L.last.gem, x = GEM.x * DK;
    this.blows.hit(x, this.gemY, M.flash, M.flash * 2);
    throwLights(this.h.sparks, x, this.gemY, M.streaks);
    this.h.turn(M.turn);
    this.h.gem();
    this.h.blaze(1);
    accent("gleam");
    haptic("win");
  }
  /** the next spin has taken it: the number on the arch is struck as the light of the start comes to it */
  private staked(): void {
    const { h } = this, B = L.vow.blow, { x, y } = C.fly;
    this.blows.hit(x, y, B.flash, B.hoop);
    throwLights(h.sparks, x, y, B.streaks);
    h.punch();
    h.blaze(1);
    accent("seal");
    haptic("land");
  }
  private finish(): void {
    this.phase = "off";
    this.last.hide();
    this.ring.hide();
    this.intro.hide();
    for (const o of this.gears) o.cog.hide();
    this.root.visible = false;
    this.snap.hide();
    this.h.camera(0, 0, 0);
    this.done?.(this.caught);
  }

  // ---- every frame ----
  step(dt: number): void {
    if (this.over.visible) {
      // the last flash outlives the game
      this.blows.step(dt);
      this.dents.step(dt);
      if (this.vow.step(dt)) this.staked();
      if (this.phase === "off" && !this.blows.burning && !this.vow.lives) this.over.visible = false;
    }
    else if (this.vow.kept) this.over.visible = true;
    if (this.phase === "off") {
      // the velvet still swings out over the reels
      if (!this.veil.visible) return;
      this.hall.step(dt, 0, 0);
      this.veil.visible = this.hall.hangs;
      return;
    }
    this.go(dt);
    // the same steps, only more of them: no spring is thrown by a long one
    for (let n = 1; n < Q.times && this.hurried; n++) this.go(dt);
  }
  private go(dt: number): void {
    this.t += dt;
    if (this.phase === "call") return this.call(dt);
    if (this.phase === "start") this.begin(dt);
    else if (this.phase === "go") this.play(dt);
    else this.close(dt);
    if (!this.on) return;
    this.still = Math.max(0, this.still - dt);
    for (let i = 0; i < this.gears.length; i++) this.move(this.gears[i], dt);
    this.clicks();
    this.scores.step(dt);
    this.lens(dt);
  }
  /** a letter of the title has struck */
  private threw(x: number, y: number): void {
    const { h } = this, M = P.letter, at = this.titleY + y;
    this.blows.hit(W / 2 + x, at, M.flash, 0);
    throwLights(h.sparks, W / 2 + x, at, M.streaks);
    h.shake(M.shake, 0.12); // not-look: till the next one
    accent("throw");
    haptic("tick");
  }
  /** all of them are in */
  private titled(): void {
    const { h } = this;
    this.slams.hit(W / 2, this.titleY, P.flash * P.behind, P.hoop);
    throwLights(h.sparks, W / 2, this.titleY, P.streaks);
    throwScrews(h.coins, W / 2, this.titleY, S.screws, 1.3); // not-look: a little stronger than out of a gear
    h.shake(P.shake, 0.4); // not-look: as long as it rings
    h.blaze(1);
    this.punch = 1;
    accent("land");
    haptic("big");
  }
  private get titleY(): number {
    return this.top + (this.low - this.top) * P.y;
  }
  /** the cloth falls, light goes into the emerald, the title is thrown and drawn into the dial, the light flies after it */
  private begin(dt: number): void {
    const { t, h, intro } = this;
    this.snap.step(dt);
    this.slams.step(dt);
    this.cloth(dt, L.hall.rays.a, 0);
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
    intro.pose(W / 2, this.titleY);
    if (t >= P.leaveAt) intro.break();
    intro.step(dt);
    if (t >= P.ringAt && !this.ring.body.visible) this.ring.open();
    const was = this.ring.locked;
    this.ring.step(dt, 0, 1, 0);
    if (!was && this.ring.locked) this.locks();
    this.gather(dt, clamp01(t / (C.ready - P.beam)), inCubic((t - C.ready + P.beam) / P.beam));
    if (t >= P.ringAt && !this.said) {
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
    accent("lock");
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
    accent("boom");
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
    const t = this.full < 0 ? this.t : this.full, left = clamp01(1 - t / C.time), hot = (this.hot = smooth(H.at, C.time, t)), lit = Math.ceil(C.clockK * left);
    if (lit !== this.lit) this.h.lamps((this.lit = lit));
    // the last stone of all is in: the stage burns
    const whole = this.full >= 0 && this.caught === C.n && this.ring.crowned ? 1 : 0;
    this.cloth(dt, L.hall.rays.a + L.hall.rays.hot * Math.max(hot, whole), Math.max(hot, whole));
    this.hall.dust(dt, this.eyeY, hot);
    this.ring.step(dt, Math.ceil(C.time - t), left, hot);
    if (t >= H.beats[this.beats]) {
      this.beats++;
      this.punch = Math.max(this.punch, H.blow.punch);
      this.h.blaze(H.blow.lamps);
      this.ring.beat();
      this.hall.beat();
      accent("gear");
      haptic("press");
    }
    this.h.turn((dt * S.turn * (1 + hot)) / 2);
    for (let i = 0; i < this.gears.length; i++) {
      const o = this.gears[i];
      if (o.where !== "in" || t < L.out[i]) continue;
      o.where = "out";
      setOff(o.run, i, (o.cog.own * this.size * G.d) / 2, this.deal, this.ground);
      this.field.addChildAt(o.cog.box, 0);
      accent("tick");
      haptic("tick");
    }
    this.show(dt);
    if (this.full < 0 ? t >= C.time : this.t >= this.full + N.stay) this.stop();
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
        const o = this.gears[i];
        // the heaviest: it is the slowest
        if (o.where === "out" && o.run.r > best) [this.aim, best] = [o, o.run.r];
      }
      if (!this.aim) return;
      hand.turn(this.aim.run.x > W * H.turn, H.small);
      hand.position.set(this.aim.run.x + Math.sign(hand.scale.x) * this.aim.run.r * H.rim, this.aim.run.y - this.aim.run.r * H.rim);
      hand.show();
    }
    const { aim } = this;
    if (!aim || !hand.visible && !hand.shown) return;
    // its finger lies on the rim on its own side: the gear stays in sight
    const k = 1 - Math.exp(-dt * H.follow), on = aim.where === "out", r = aim.run.r * H.rim;
    const x = on ? lerp(hand.x, aim.run.x + Math.sign(hand.scale.x) * r, k) : hand.x, y = on ? lerp(hand.y, aim.run.y - r, k) : hand.y;
    if (hand.step(dt, x, y)) throwLights(this.h.sparks, x, y, T.miss.streaks);
  }
  private close(dt: number): void {
    const { last, t } = this, out = clamp01((t - last.leave) / (last.whole - last.leave));
    if (this.ring.step(dt, 0, 0, 1)) this.slam();
    if (!this.caught) this.roll(t - R.at, dt);
    this.hand.hide();
    this.hand.step(dt, this.hand.x, this.hand.y);
    last.step(dt);
    if (out >= (this.caught ? L.last.dive.curtain : L.last.dive.none) && !this.hall.parting) {
      this.hall.part();
      this.h.wake();
    }
    this.cloth(dt, this.caught ? L.hall.rays.sum : L.hall.rays.none, last.heat);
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
    o.cog.pose(x, y, R.k * G.k * this.size, 1, R.v, 0, R.spin, t, dt, clamp01(s * 2), false); // not-look: it loosens as it falls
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
    if (o.seat >= 0) this.stone(o, dt);
    if (o.where === "gone") return;
    if (o.where === "comet") this.comet(o, dt);
    else this.loosely(o, dt);
  }
  private loosely(o: Gear, dt: number): void {
    const { cog, run: r } = o, tail = r.leg === "flee" ? F.fleeTail : 1, was = r.open, time = this.still > 0 ? dt * T.still.k : dt;
    if (run(r, time, this.ground, lerp(1, F.rush, this.hot))) this.edge(r);
    // it snaps shut as it leaves the dial
    if (shut(r, was)) throwLights(this.h.sparks, r.x, r.y, F.snap);
    if (away(r)) {
      o.where = "gone";
      return cog.hide();
    }
    // pressed against the edge it leans on it
    const q = press(r), px = q * Math.abs(r.nx), py = q * Math.abs(r.ny);
    cog.pose(r.x - r.nx * r.r * px, r.y - r.ny * r.r * py, r.k * cog.own * this.size, r.near, r.vx * tail, r.vy * tail, r.spin, r.age, time, r.open, !this.caught && this.phase === "go" && r.age > F.out.s, px, py);
    cog.fade(r.alpha);
  }
  /** a gear has met an edge: it gives and sparks, the lamps on the arch and on the console answer */
  private edge(r: Runner): void {
    const D = L.dent;
    this.dents.hit(r.px, r.py, r.nx, r.ny, r.power);
    throwSparks(this.h.sparks, r.px, r.py, r.nx, r.ny, D.spark.n, r.power);
    if (r.ny) this.h.blaze(D.lamps * r.power);
  }
  /** two gears that meet click and spark between them */
  private clicks(): void {
    if (this.phase !== "go") return;
    const { gears } = this;
    for (let i = 0; i < gears.length; i++) {
      const a = gears[i];
      if (a.where !== "out") continue;
      for (let j = i + 1; j < gears.length; j++) {
        const b = gears[j];
        if (b.where !== "out" || !meet(a.run, b.run)) continue;
        const u = a.run.r / (a.run.r + b.run.r);
        throwLights(this.h.sparks, lerp(a.run.x, b.run.x, u), lerp(a.run.y, b.run.y, u), L.dent.click);
      }
    }
  }
  /** its stone flies to its place in the dial and locks there; the last of all eight goes right to where the sum is to stand */
  private stone(o: Gear, dt: number): void {
    const M = T.stone, { stone, seat } = o, x0 = stone.x, y0 = stone.y, u = clamp01((o.t - M.at) / M.s), q = Math.pow(u, M.pow), over = this.phase === "end" && o.t - this.t < L.few, cx = W / 2, cy = this.eyeY, x = over ? cx : this.ring.seatX(seat), y = over ? this.sumY : this.ring.seatY(seat);
    stone.visible = u > 0 && u < 1 && this.ring.body.visible;
    if (over) stone.position.set(lerp(o.sx, x, q), lerp(o.sy, y, q));
    else {
      // round the dial, not over its number
      const a = Math.atan2(o.sy - cy, o.sx - cx), turn = Math.atan2(y - cy, x - cx) - a, near = a + Math.atan2(Math.sin(turn), Math.cos(turn)) * q, reach = this.ring.reach, r = lerp(Math.max(reach, Math.hypot(o.sx - cx, o.sy - cy)), reach, q);
      stone.position.set(cx + Math.cos(near) * r, cy + Math.sin(near) * r);
    }
    stone.rotation = M.spin * q;
    this.wake(o, dt, stone.x - x0, stone.y - y0);
    stone.scale.set(lerp(o.sk * o.cog.own * this.size * G.parts.hub.k, L.ring.seats.k * L.ring.seats.big * this.ring.grown, q) * (1 + M.swell * bell(u)));
    if (u < 1) return;
    o.seat = -1;
    this.ring.fill(seat);
    if (this.phase !== "go") return;
    this.blows.hit(x, y, M.flash, 0);
    throwLights(this.h.sparks, x, y, M.streaks);
    if (seat < C.n - N.last) return haptic("tick");
    // the dial is all but whole: it moves on by a tooth with a blow
    this.ring.advance();
    if (seat === C.n - 1) this.eighth();
    this.h.quake(N.quake);
    this.h.blaze(1);
    accent("land");
    haptic("big");
  }
  /** the light behind a stone on its way, which has gone so far in this frame */
  private wake(o: Gear, dt: number, dx: number, dy: number): void {
    const { wake, stone } = o, K = T.stone.wake, v = dt > 0 ? Math.hypot(dx, dy) / dt : 0;
    wake.visible = stone.visible && o.t > T.stone.at + dt;
    wake.position.copyFrom(stone.position);
    wake.rotation = Math.atan2(dy, dx);
    wake.scale.set(K.k * clamp01(v / K.full), K.wide);
    wake.alpha = K.a;
  }
  /** all eight stones are in: the dial says so */
  private eighth(): void {
    const x = W / 2, y = this.eyeY;
    this.ring.complete();
    this.hall.beat();
    this.blows.hit(x, y, Z.flash, Z.hoop, T.apart.quick);
    throwLights(this.h.sparks, x, y, Z.streaks);
    this.punch = 1;
  }
  /** its light flies to the counter on a bow, faster and faster */
  private comet(o: Gear, dt: number): void {
    const M = T.comet, { streak, head } = o, flown = Math.max(0, o.t - M.wait), long = Math.hypot(o.sx - C.fly.x, o.sy - C.fly.y), u = clamp01(flown / lerp(M.s[0], M.s[1], long / M.far)), q = Math.pow(u, M.pow), a = (1 - q) * (1 - q), b = 2 * (1 - q) * q, c = q * q, off = Math.hypot(o.sx - W / 2, o.sy - this.eyeY) || 1, apart = o.cog.burst(o.sx, o.sy, o.sk * o.cog.own * this.size, o.t, (o.sx - W / 2) / off, (o.sy - this.eyeY) / off);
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
    head.visible = streak.visible = u > 0 && u < 1;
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
    h.blaze(k);
    accent("tick");
    haptic("tick");
  }
}
