// The field of «Сапёр»: the frame, nine hats, the wand, the nests and the bomb, and what they do together. The scene
// (scenes/sapper.ts) says which hat opens and what is in it; here it is shown. `open` plays one hat from the tap
// to its prize in the nest (show.ts); `finish` the three of a kind; `fresh` sets the field for a new game.
import gsap from "gsap";
import { Container } from "pixi.js";
import { haptic } from "../../core/telegram";
import { confetti, Emitter } from "../../fx/particles";
import { ease } from "../../design/tokens";
import { sapperLook, type FrameLook } from "../../design/parts/sapper";
import { Bomb, type Room } from "./bomb";
import { stars, type Field } from "./field";
import { Hat, Pose } from "./hat";
import { Frame } from "./lamps";
import type { Life } from "./life";
import { LightsLife } from "./lifeLights";
import { ShuffleLife } from "./lifeShuffle";
import { Nests } from "./nests";
import { Opened, OVER } from "./opened";
import { Body, glint, move, play } from "./parts";
import { warmPlates } from "./prize";
import type { Opening } from "./round";
import { Show } from "./show";
import { Wand } from "./wand";

const L = sapperLook, I = L.idle;

/** What the scene does for the field: its shade over everything (0 … 1). */
export interface BoardHost { shown(): number; shade(tl: gsap.core.Timeline, at: number, to: number, time: number): void }

export class Board {
  /** the frame with the hats, and over the room's shade: the nests, the wand, the lights */
  readonly field = new Body({ label: "field" });
  readonly top = new Container({ label: "fieldTop" });
  readonly hats: Hat[] = [];
  private frame: Frame;
  private lights = new Emitter(true);
  private mist = new Emitter();
  private paper = new Emitter();
  private f: Field;
  private pose = new Pose();
  private spare: Opened[] = [];
  private wand: Wand;
  private nests: Nests;
  private bomb: Bomb;
  /** the prize on its way to the player and to its nest; made ahead (`ready`) */
  private show: Show | null = null;
  private showLayer = new Container({ label: "showLayer" });
  /** a prize stands before the player: a tap made now hurries it; `hasty`: a tap was made since the hat was picked */
  private air: gsap.core.Timeline | null = null;
  private hasty = false;
  /** the hats and the nests of the three of a kind, in the order they stand in the middle */
  private won: { hat: Hat; nest: number }[] = [];
  /** what came out of the hats of this game, by its nest */
  private from: Hat[] = [];
  private room: Room;
  private running = new Set<gsap.core.Timeline>();
  /** what a hat waits for (the answer of the server): it trembles */
  private trembling: gsap.core.Tween | null = null;
  private ruby = glint("fx_glint", I.ruby.size);
  private edge = glint("fx_glint", I.edge.size);
  private rest: gsap.core.Tween | null = null;
  private lately: number[] = [];
  /** the field lives by itself while no hat opens (life.ts); null: only the little life at rest, as before 2026-12-24 */
  private alive: Life | null = null;
  /** the scene lets it live: no window, no lesson over the field; a hat opens now */
  private free = false;
  private opening = false;

  /** `way`: how the field lives (design/parts/sapperLife.ts) */
  constructor(private host: BoardHost, onHat: (h: Hat) => void, look?: FrameLook, way = 0) {
    this.frame = new Frame(look);
    this.f = { lights: this.lights, mist: this.mist, shown: host.shown, timeline: () => this.timeline() };
    for (let i = 0; i < L.grid.n; i++) {
      const h = new Hat(i, this.f);
      h.on("pointerdown", () => onHat(h));
      this.hats.push(h);
    }
    for (let i = 0; i < L.nests.n; i++) this.spare.push(new Opened());
    this.wand = new Wand(this.f);
    this.nests = new Nests(this.f);
    this.bomb = new Bomb(this.f);
    this.field.addChild(this.frame, ...this.hats);
    if (way) {
      this.alive = new (way === 1 ? LightsLife : ShuffleLife)({ hats: this.hats, frame: this.frame, field: this.field, of: this.f });
      this.field.addChildAt(this.alive.back, 1);
      this.field.addChild(this.alive.front);
    }
    this.top.addChild(this.nests, this.bomb.blast, this.mist, this.bomb.fire, this.wand, this.nests.above, this.showLayer, this.paper, this.lights);
    this.top.eventMode = "none";
    this.room = {
      jolt: (tl, at, hat, heavy) => this.jolt(tl, at, hat, heavy), near: (hat) => this.near(hat), body: this.field,
      shade: host.shade, lamps: (tl, at, to, time) => void tl.to(this.frame, { power: to, duration: time, ease: ease.out }, at),
    };
  }

  private timeline(): gsap.core.Timeline {
    const tl = gsap.timeline({ onComplete: () => void this.running.delete(tl) });
    this.running.add(tl);
    return tl;
  }
  /** The lights of the prize's flight are made (a step of the scene's work ahead; at the latest when the first prize comes up). */
  ready(): Show {
    if (!this.show) {
      this.showLayer.addChild((this.show = new Show(this.f)));
      warmPlates(this.host.shown());
    }
    return this.show;
  }
  /** nothing on the field moves */
  get quiet(): boolean {
    return !this.running.size && !this.trembling && !this.lights.count && !this.mist.count && !this.paper.count;
  }
  /** the field moves by itself: the picture may not stand; a hat jumps by itself: the full pace */
  get living(): boolean {
    return !!this.alive?.living;
  }
  get acting(): boolean {
    return !!this.alive?.acting;
  }
  /** Nothing stands over the field (the scene says it every frame): it lives, or goes still. */
  live(free: boolean): void {
    if (free === this.free) return;
    this.free = free;
    if (!free) this.alive?.hush();
    else if (!this.opening) this.alive?.go();
  }
  step(dt: number): void {
    this.alive?.step(dt / 1000);
    this.lights.step(dt);
    this.mist.step(dt);
    this.paper.step(dt);
  }

  // ---- one hat ----
  /** The finger is on the hat: it gives, the wand comes and touches it. Resolves at the touch. */
  async pick(h: Hat): Promise<void> {
    this.calm(h);
    this.hasty = false;
    h.state = "busy";
    const tl = this.timeline();
    h.press(tl);
    this.wand.touch(tl, 0, h);
    await new Promise<void>((r) => void tl.call(() => {
      haptic("tap");
      r();
    }, [], L.wand.contact));
  }
  /** The answer is on its way: the touched hat trembles. */
  tremble(h: Hat): void {
    this.trembling = gsap.fromTo(h.turn, { deg: -L.tremble.deg }, { deg: L.tremble.deg, duration: L.tremble.period, ease: ease.wave, repeat: -1, yoyo: true, delay: L.tremble.rest });
  }
  private settle(h: Hat): void {
    this.trembling?.kill();
    this.trembling = null;
    h.turn.deg = 0;
  }
  /** No answer: the hat waits for a finger again. */
  putBack(h: Hat): void {
    this.settle(h);
    h.state = "closed";
    this.wake();
  }
  /** a hat that cannot open now: the prize on the screen makes haste */
  nudge(h: Hat): void {
    this.hasty = true;
    this.air?.timeScale(L.show.hurry);
    h.nudge(this.timeline(), 0);
  }

  /** The touched hat turns over and shows `o`; `hush`: a pair waits for its third. Resolves when the next hat may be picked. */
  async open(h: Hat, o: Opening, hush: boolean): Promise<void> {
    this.settle(h);
    const tl = this.timeline(), F = L.flip, opened = this.spare.pop()!;
    if (o.bomb) return this.blow(tl, h, opened, o.nest);
    if (hush) this.hush(tl, 0, h);
    const land = h.flip(tl, F.after + (hush ? F.hold : 0), this.pose, opened);
    this.jolt(tl, land, h, false);
    tl.call(() => haptic("tap"), [], land);
    // the rest is put together as the hat lands, so the jump starts without a pause
    await new Promise<void>((r) => void tl.call(r, [], land));
    h.state = "open";
    this.from[o.nest] = h;
    const up = (this.air = this.timeline());
    if (this.hasty) up.timeScale(L.show.hurry);
    opened.rise(up, 0, o.prize, this.host.shown());
    up.call(() => stars(this.f, h.x, h.y + OVER.y / 2, L.rise.sparks.n, "up"), [], L.rise.sparks.at);
    // the flight is put together in a frame of its own, the prize still rising: with the landing it was one long frame
    await new Promise<void>((r) => void up.call(r, [], L.show.make));
    // the ones of its kind come up to it out of their nests
    const mates = o.same.filter((i) => i !== o.nest).map((i) => ({ spot: this.nests.spot(i), leave: () => this.nests.lend(i), home: () => this.nests.back(i) }));
    const { leave, land: there } = this.ready().fly(up, opened.prize, {
      from: { x: h.x + OVER.x, y: h.y + OVER.y }, to: this.nests.spot(o.nest), prize: o.prize, shown: this.host.shown(), mates, last: o.last, home: () => opened.take(),
    });
    this.host.shade(up, L.show.at, L.show.shade, L.show.shadeIn);
    // the last one stays in the middle, in the dark: the win begins there
    if (o.last) this.won = o.same.map((nest) => ({ hat: this.from[nest], nest }));
    else {
      this.host.shade(up, leave, 0, L.show.shadeOut);
      this.nests.land(up, there, o.prize, o.nest);
      if (o.same.length === 2) this.pair(up, there, o.same);
    }
    // the next hat may be picked as soon as the prize leaves the middle
    await new Promise<void>((r) => void up.call(() => {
      if (this.air === up) this.air = null;
      r();
    }, [], leave));
    if (!o.last) this.goOn();
  }
  /** Two of a kind: the nests call, some hats hop: which one? The room stays lit. */
  private pair(tl: gsap.core.Timeline, at: number, same: readonly number[]): void {
    const P = L.pair;
    this.nests.call(tl, at, same);
    const closed = this.hats.filter((h) => h.state === "closed").sort(() => Math.random() - 0.5).slice(0, P.hats);
    // a hat the player has already picked does not hop under his finger
    closed.forEach((h, i) => tl.call(() => h.state === "closed" && play(this.timeline(), h.body, P.hat), [], at + P.hatAt + i * P.hatStep));
  }
  /** The others go dim, the light over the picked one widens, the nests breathe. */
  private hush(tl: gsap.core.Timeline, at: number, h: Hat): void {
    const H = L.hush, others = this.hats.filter((x) => x !== h);
    tl.to(others, { shade: H.others, duration: H.down, ease: ease.out }, at);
    tl.to(others, { shade: 1, duration: H.up, ease: ease.wave }, at + H.until);
    move(tl, h.lamp, at, H.down, H.beam, ease.out);
    move(tl, h.lamp, at + H.until, H.up, { sx: 1, sy: 1 }, ease.wave);
    this.nests.breathe(tl, at);
  }
  private async blow(tl: gsap.core.Timeline, h: Hat, opened: Opened, nest: number): Promise<void> {
    this.bomb.simmer(tl, 0, h);
    const land = h.flip(tl, L.flip.after + L.bomb.wait, this.pose, opened, true);
    this.jolt(tl, land, h, true);
    tl.call(() => {
      h.state = "open";
      haptic("land");
    }, [], land);
    await new Promise<void>((r) => void tl.call(r, [], land));
    const next = this.timeline(), end = this.bomb.blow(next, 0, h, opened, this.room);
    this.nests.smoke(next, end - L.bomb.blast.end + L.bomb.blast.nestAt, nest, { x: h.x, y: h.y + OVER.y / 2 });
    await new Promise<void>((r) => void next.call(r, [], end));
    this.alive?.hush();
  }
  private near(h: Hat): Hat[] {
    return this.hats.filter((x) => x !== h && x.state === "closed" && Math.abs(x.row - h.row) <= 1 && Math.abs(x.col - h.col) <= 1);
  }
  private jolt(tl: gsap.core.Timeline, at: number, h: Hat, heavy: boolean): void {
    for (const x of this.near(h)) x.nudge(tl, at + L.nudge.lag * (Math.abs(x.row - h.row) + Math.abs(x.col - h.col)), heavy);
  }

  // ---- three of a kind ----
  /** The three stand in the middle: they jump one after another, each with its hat and its nest, the lamps run; then they whirl into one.
   *  Resolves when they have met (the win window opens there). */
  async finish(): Promise<{ x: number; y: number }> {
    const Q = L.win, M = Q.meet, tl = this.timeline(), show = this.ready();
    haptic("win");
    this.alive?.hush();
    this.host.shade(tl, 0, L.room.shade.win, L.room.shadeIn);
    this.frame.wave(tl, 0);
    this.won.forEach(({ hat: h, nest }, i) => {
      const at = Q.hats.at + i * Q.hats.step;
      play(tl, h.body, Q.hats.track, at);
      h.flash(tl, at + Q.hats.land);
      this.nests.shine(tl, at + Q.hats.land, nest);
      show.jump(tl, at, i);
    });
    const met = show.gather(tl);
    tl.call(() => {
      stars(this.f, M.x, M.y, Q.sparks, "big");
      confetti(this.paper, L.stage.w, L.stage.h / 2, Q.confetti);
    }, [], met);
    await new Promise<void>((r) => void tl.call(r, [], met));
    return { x: M.x, y: M.y };
  }
  /** the window has taken the prize over */
  taken(): void {
    this.show?.clear();
  }

  /** A new game: the opened hats turn back, the nests empty, the light is as at the start. */
  async fresh(): Promise<void> {
    const tl = this.timeline();
    this.taken();
    this.won = [];
    this.from = [];
    this.host.shade(tl, 0, 0, L.room.shadeIn);
    this.room.lamps(tl, 0, L.frame.lamps.rest, L.room.shadeIn);
    this.nests.empty(tl, 0);
    this.hats.filter((h) => h.opened).forEach((h, i) => h.close(tl, i * L.fresh.step, (o) => {
      o.clear();
      o.removeFromParent();
      this.spare.push(o);
    }));
    this.pose.visible = false;
    await tl;
    this.alive?.reset();
    this.wake();
  }
  /** The field arrives with the scene. */
  enter(): void {
    const tl = this.timeline(), E = L.enter;
    this.hats.forEach((h) => {
      h.body.dy = E.drop;
      play(tl, h.body, E.hat, (h.row + h.col / 2) * E.step * 2);
    });
    this.wake();
  }

  // ---- at rest ----
  /** the little life of the closed hats starts (or goes on) */
  private wake(): void {
    if (this.alive) return this.goOn();
    this.rest?.kill();
    this.rest = gsap.delayedCall(I.first, () => this.life());
  }
  /** the field goes still, the light on the picked hat */
  private calm(h: Hat | null = null): void {
    this.opening = true;
    this.alive?.hush(h);
    this.rest?.kill();
    this.rest = null;
  }
  private goOn(): void {
    this.opening = false;
    if (this.free) this.alive?.go();
  }
  private life(): void {
    const free = this.hats.filter((h) => h.state === "closed" && !this.lately.includes(h.i));
    const h = free[Math.floor(Math.random() * free.length)];
    if (h && this.quiet) {
      this.lately = [...this.lately.slice(1 - I.keep), h.i];
      const dir = Math.random() < 0.5 ? 1 : -1;
      if (Math.random() < 0.5) h.flutter(this.timeline(), dir);
      else this.shine(h, dir);
    }
    this.rest = gsap.delayedCall(I.min + Math.random() * (I.max - I.min), () => this.life());
  }
  /** a light on the ruby, then along the gold edge */
  private shine(h: Hat, dir: 1 | -1): void {
    const tl = this.timeline(), E = I.edge, pts = E.points.map(([x, y]) => [x * dir, y]);
    h.body.addChild(this.ruby.stand(I.ruby.x, I.ruby.y), this.edge.stand(0, 0));
    this.ruby.rest();
    this.ruby.alpha = this.edge.alpha = 0;
    play(tl, this.ruby, I.ruby.track);
    [this.edge.dx, this.edge.dy] = pts[0];
    pts.slice(1).forEach(([dx, dy], i) => move(tl, this.edge, E.at + i * E.leg, E.leg, { dx, dy }, ease.wave));
    const end = E.at + (pts.length - 1) * E.leg;
    move(tl, this.edge, E.at, E.in, { alpha: E.alpha }, ease.out);
    move(tl, this.edge, end - E.out, E.out, { alpha: 0 }, ease.in);
    tl.fromTo(this.edge, { deg: 0 }, { deg: 180, duration: end - E.at, ease: ease.linear, immediateRender: false }, E.at);
  }

  dispose(): void {
    this.calm();
    this.alive?.dispose();
    this.trembling?.kill();
    for (const tl of this.running) tl.kill();
    this.running.clear();
    for (const o of this.spare) o.destroy({ children: true, context: true });
    this.bomb.reset();
  }
}
