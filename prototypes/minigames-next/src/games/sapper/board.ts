// The field of «Сапёр»: the frame, nine hats, the wand, the nests and the bomb, and what they do together. The scene
// (scenes/sapper.ts) says which hat opens and what is in it; here it is shown. `open` plays one hat from the tap
// to its prize in the nest (show.ts); `finish` the three of a kind; `fresh` sets the field for a new game.
import gsap from "gsap";
import { Container } from "pixi.js";
import { haptic } from "../../core/telegram";
import { confetti, Emitter } from "../../fx/particles";
import { tex } from "../../core/assets";
import type { Prize } from "../../design/catalog";
import { ease } from "../../design/tokens";
import { sapperLook, type FrameLook } from "../../design/parts/sapper";
import { Bomb, type Room } from "./bomb";
import { stars, type Field } from "./field";
import { Hat, Pose } from "./hat";
import { Frame } from "./lamps";
import { Nests } from "./nests";
import { Opened, OVER } from "./opened";
import { Body, glint, move, Part, play } from "./parts";
import { flatOf, warmPlates } from "./prize";
import type { Opening } from "./round";
import { Show } from "./show";
import { Wand } from "./wand";

const L = sapperLook, I = L.idle;

/** What the scene does for the field: its shade over everything (0 … 1); `still`: less motion. */
export interface BoardHost { shown(): number; shade(tl: gsap.core.Timeline, at: number, to: number, time: number): void; still: boolean }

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
  /** the hats and the nests of the three of a kind */
  private won: { hat: Hat; nest: number }[] = [];
  /** what came out of the hats of this game, by its nest */
  private from: Hat[] = [];
  /** the three prizes on their way into one */
  private three: Part[] = [];
  private room: Room;
  private running = new Set<gsap.core.Timeline>();
  /** what a hat waits for (the answer of the server): it trembles */
  private trembling: gsap.core.Tween | null = null;
  private ruby = glint("fx_glint", I.ruby.size);
  private edge = glint("fx_glint", I.edge.size);
  private rest: gsap.core.Tween | null = null;
  private lately: number[] = [];

  constructor(private host: BoardHost, onHat: (h: Hat) => void, look?: FrameLook) {
    this.frame = new Frame(look);
    this.f = { lights: this.lights, mist: this.mist, still: host.still, shown: host.shown, timeline: () => this.timeline() };
    for (let i = 0; i < L.grid.n; i++) {
      const h = new Hat(i, this.f);
      h.on("pointerdown", () => onHat(h));
      this.hats.push(h);
    }
    for (let i = 0; i < L.nests.n; i++) this.spare.push(new Opened());
    this.wand = new Wand(this.f);
    this.nests = new Nests(this.f);
    this.bomb = new Bomb(this.f);
    for (let i = 0; i < 3; i++) {
      const p = new Part(tex("ic_video"), 0, 0, L.prize.size, L.prize.size);
      p.visible = false;
      this.three.push(p);
    }
    this.field.addChild(this.frame, ...this.hats);
    this.top.addChild(this.nests, this.bomb.blast, this.mist, this.bomb.fire, this.wand, this.nests.above, this.showLayer, ...this.three, this.paper, this.lights);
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
  step(dt: number): void {
    this.lights.step(dt);
    this.mist.step(dt);
    this.paper.step(dt);
  }

  // ---- one hat ----
  /** The finger is on the hat: it gives, the wand comes and touches it. Resolves at the touch. */
  async pick(h: Hat): Promise<void> {
    this.calm();
    this.hasty = false;
    h.state = "busy";
    const tl = this.timeline();
    h.press(tl);
    if (!this.f.still) this.wand.touch(tl, 0, h);
    await new Promise<void>((r) => void tl.call(() => {
      haptic("tap");
      r();
    }, [], L.wand.contact));
  }
  /** The answer is on its way: the touched hat trembles. */
  tremble(h: Hat): void {
    if (this.f.still) return;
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
    if (hush && !this.f.still) this.hush(tl, 0, h);
    const land = h.flip(tl, F.after + (hush ? F.hold : 0), this.pose, opened);
    this.jolt(tl, land, h, false);
    tl.call(() => haptic("tap"), [], land);
    // the rest is put together as the hat lands, so the jump starts without a pause
    await new Promise<void>((r) => void tl.call(r, [], land));
    h.state = "open";
    this.from[o.nest] = h;
    const up = (this.air = this.timeline());
    if (this.hasty) up.timeScale(L.show.hurry);
    opened.rise(up, 0, o.prize, this.host.shown(), this.f.still);
    up.call(() => stars(this.f, h.x, h.y + OVER.y / 2, L.rise.sparks.n, "up"), [], L.rise.sparks.at);
    // the flight is put together in a frame of its own, the prize still rising: with the landing it was one long frame
    await new Promise<void>((r) => void up.call(r, [], L.show.make));
    const home = () => opened.take(), from = { x: h.x + OVER.x, y: h.y + OVER.y }, show = this.ready();
    const { leave, land: there } = this.f.still ? show.appear(up, opened.prize, home) : show.fly(up, opened.prize, { from, to: this.nests.spot(o.nest), same: o.same.length }, home);
    this.host.shade(up, L.show.at, L.show.shade, L.show.shadeIn);
    // the third of a kind goes down in the dark: the win begins in it
    if (!o.last) this.host.shade(up, leave, 0, L.show.shadeOut);
    this.nests.land(up, there, o.prize, o.nest);
    if (o.same.length === 2) this.pair(up, there, o.same);
    if (o.last) this.won = o.same.map((nest) => ({ hat: this.from[nest], nest }));
    // the next hat may be picked as soon as the prize leaves the middle; the last one's is waited for
    await new Promise<void>((r) => void up.call(() => {
      if (this.air === up) this.air = null;
      r();
    }, [], o.last ? there : leave));
  }
  /** Two of a kind: the nests call, some hats hop: which one? The room stays lit. */
  private pair(tl: gsap.core.Timeline, at: number, same: readonly number[]): void {
    const P = L.pair;
    this.nests.call(tl, at, same);
    if (this.f.still) return;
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
    const land = h.flip(tl, L.flip.after + (this.f.still ? 0 : L.bomb.wait), this.pose, opened, true);
    this.jolt(tl, land, h, true);
    tl.call(() => {
      h.state = "open";
      haptic("land");
    }, [], land);
    await new Promise<void>((r) => void tl.call(r, [], land));
    const next = this.timeline(), end = this.bomb.blow(next, 0, h, opened, this.room);
    this.nests.smoke(next, end - L.bomb.blast.end + L.bomb.blast.nestAt, nest, { x: h.x, y: h.y + OVER.y / 2 });
    await new Promise<void>((r) => void next.call(r, [], end));
  }
  private near(h: Hat): Hat[] {
    return this.hats.filter((x) => x !== h && x.state === "closed" && Math.abs(x.row - h.row) <= 1 && Math.abs(x.col - h.col) <= 1);
  }
  private jolt(tl: gsap.core.Timeline, at: number, h: Hat, heavy: boolean): void {
    if (this.f.still) return;
    for (const x of this.near(h)) x.nudge(tl, at + L.nudge.lag * (Math.abs(x.row - h.row) + Math.abs(x.col - h.col)), heavy);
  }

  // ---- three of a kind ----
  /** The lamps run, the three hats hop one after another, their nests light up, the prizes fly out of them into one. Resolves when they have met (the win
   *  window opens there). */
  async finish(p: Prize): Promise<{ x: number; y: number }> {
    const Q = L.win, M = Q.meet, tl = this.timeline(), size = L.nests.icon / L.prize.size;
    haptic("win");
    this.host.shade(tl, 0, L.room.shade.win, L.room.shadeIn);
    if (this.f.still) this.room.lamps(tl, 0, 1, L.room.shadeIn);
    else {
      this.frame.wave(tl, 0);
      confetti(this.paper, L.stage.w, L.stage.h / 2, Q.confetti);
    }
    this.won.forEach(({ hat: h, nest }, i) => {
      const at = Q.hats.at + i * Q.hats.step;
      play(tl, h.body, this.f.still ? Q.hats.still : Q.hats.track, at);
      if (!this.f.still) h.flash(tl, at + Q.hats.land);
      const c = this.three[i], t = M.at + i * M.step, s = this.nests.spot(nest);
      this.nests.shine(tl, at + Q.hats.land, nest);
      if (!c) return;
      tl.call(() => {
        c.show(tex(flatOf(p)), L.prize.size);
        c.rest();
        c.stand(s.x, s.y);
        c.k = size;
        c.visible = true;
        this.nests.lend(nest);
      }, [], t);
      move(tl, c, t, M.time, { dx: M.x - s.x }, ease.inOut);
      move(tl, c, t, M.time, { dy: M.y - s.y, k: M.k, deg: (i - 1) * M.deg }, ease.inOut);
    });
    const met = M.at + 2 * M.step + M.time;
    tl.call(() => stars(this.f, M.x, M.y, Q.sparks, "big"), [], met);
    await new Promise<void>((r) => void tl.call(r, [], met));
    return { x: M.x, y: M.y };
  }
  /** the window has taken the prize over */
  taken(): void {
    for (const c of this.three) c.visible = false;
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
    this.wake();
  }
  /** The field arrives with the scene. */
  enter(): void {
    if (!this.f.still) {
      const tl = this.timeline(), E = L.enter;
      this.hats.forEach((h) => {
        h.body.dy = E.drop;
        play(tl, h.body, E.hat, (h.row + h.col / 2) * E.step * 2);
      });
    }
    this.wake();
  }

  // ---- at rest ----
  /** the little life of the closed hats starts (or goes on) */
  private wake(): void {
    this.rest?.kill();
    this.rest = gsap.delayedCall(I.first, () => this.life());
  }
  private calm(): void {
    this.rest?.kill();
    this.rest = null;
  }
  private life(): void {
    const free = this.hats.filter((h) => h.state === "closed" && !this.lately.includes(h.i));
    const h = free[Math.floor(Math.random() * free.length)];
    if (h && this.quiet) {
      this.lately = [...this.lately.slice(1 - I.keep), h.i];
      const dir = Math.random() < 0.5 ? 1 : -1;
      if (Math.random() < 0.5 && !this.f.still) h.flutter(this.timeline(), dir);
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
    if (this.f.still) return;
    [this.edge.dx, this.edge.dy] = pts[0];
    pts.slice(1).forEach(([dx, dy], i) => move(tl, this.edge, E.at + i * E.leg, E.leg, { dx, dy }, ease.wave));
    const end = E.at + (pts.length - 1) * E.leg;
    move(tl, this.edge, E.at, E.in, { alpha: E.alpha }, ease.out);
    move(tl, this.edge, end - E.out, E.out, { alpha: 0 }, ease.in);
    tl.fromTo(this.edge, { deg: 0 }, { deg: 180, duration: end - E.at, ease: ease.linear, immediateRender: false }, E.at);
  }

  dispose(): void {
    this.calm();
    this.trembling?.kill();
    for (const tl of this.running) tl.kill();
    this.running.clear();
    for (const o of this.spare) o.destroy({ children: true, context: true });
    this.bomb.reset();
  }
}
