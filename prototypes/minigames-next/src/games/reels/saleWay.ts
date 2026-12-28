// The way from the reels to the red page of the chests and back, one for a discount and for a won video. What has won leaves its cells and flies up into a row, the theatre's wine
// curtain (saleTabs.ts) closes behind it, and it gives one beat before the shut cloth: the clappers clap, the fans snap open. Behind the cloth the page takes the reels' place. The
// curtain is drawn up and aside, the props (saleProp.ts) fall into the places of the chests, turn edge-on and are the chests; their gold signs fly up and strike the number in.
// While the page's pictures are still on their way the props wait before the shut cloth and give the beat again and again. Back: the curtain closes over the page and opens on the reels.
// Units of the stage, laid over the whole screen; every value is a function of its clock. Look: design/parts/reelsWay.ts.
import { Container, Rectangle } from "pixi.js";
import { accent } from "../../core/sound";
import { haptic } from "../../core/telegram";
import type { Layout } from "../../core/layout";
import { reelsLook } from "../../design/parts/reels";
import { wayLook } from "../../design/parts/reelsWay";
import { winLook } from "../../design/parts/reelsWin";
import { ease } from "../../design/tokens";
import { bell, clamp01, inQuad, lerp, outBack, outCubic, smooth } from "../../fx/curves";
import { Emitter, fly } from "../../fx/particles";
import type { Entrance, Passage } from "../chest/passage";
import { burst } from "./parts";
import { Prop, type Won } from "./saleProp";
import { Tabs } from "./saleTabs";
import type { WinShow } from "./win/show";

const L = wayLook, P = L.prop, B = L.beat, O = L.open, Y = O.fly, HIT = B.hit, STAGE = reelsLook.stage.w, MOST = reelsLook.cols.length, PLACES = O.chests.length;
/** what it does now: nothing; what won flies and waits before the cloth; the cloth goes up; the cloth covers the page; it opens on the reels */
type Phase = "off" | "in" | "up" | "over" | "back";
interface Actor { p: Prop; x: number; y: number; k: number; turn: number; /** where it is now */ nx: number; ny: number; nk: number; place: number; aside: number; /** its place in the row and its size there */ rx: number; ry: number; rk: number; down: boolean; owed: number; came: boolean }

export class Way implements Passage {
  /** over everything of the scene; it takes the taps while it plays */
  readonly body = new Container({ label: "way" });
  private tabs!: Tabs;
  private readonly fx = new Emitter(true);
  private readonly actors: Actor[] = [];
  private readonly area = new Rectangle();
  private phase: Phase = "off";
  private kind: Won = "video";
  private n = 0;
  private t = 0;
  /** the last beat's own clock, s; it has struck */
  private b = -1;
  private struck = false;
  private pace = 1;
  private run = 1;
  private brisk = false;
  private w: number = STAGE;
  private h: number = STAGE;
  /** how far the cloth's rise has come, s: the page's entrance moves it */
  up = 0;
  private entrance: gsap.core.Timeline | null = null;
  private to: Entrance | null = null;
  private waits: { at: () => boolean; done: () => void }[] = [];
  readonly at = { chests: O.chests, sign: O.sign, sum: O.sum };
  constructor() {
    this.body.visible = false;
    this.body.eventMode = "static";
    this.body.hitArea = this.area;
    this.body.interactiveChildren = false;
    this.body.on("pointerdown", () => void (this.pace = Math.max(this.pace, L.hurry.k)));
  }
  /** once the pictures of the later sheets are here */
  make(): void {
    this.tabs = new Tabs();
    for (let i = 0; i < MOST; i++) this.actors.push({ p: new Prop(), x: 0, y: 0, k: 1, turn: 0, nx: 0, ny: 0, nk: 1, place: 0, aside: 0, rx: 0, ry: 0, rk: 1, down: false, owed: 0, came: false });
    this.body.addChild(this.tabs);
    // what is added to the picture lies together, then all the rest: four draw calls
    this.body.addChild(...this.actors.map((a) => a.p.light), ...this.actors.map((a) => a.p.shade), ...this.actors.map((a) => a.p.body), ...this.actors.map((a) => a.p.sign), this.fx);
    this.tabs.fit(this.w, this.h);
  }
  /** the stage's corner and scale on the screen */
  place(l: Layout, x: number, y: number, s: number): void {
    this.body.position.set(0, 0);
    this.body.scale.set(s);
    this.w = l.width / s;
    this.h = l.height / s;
    this.left = x / s;
    this.top = y / s;
    this.area.width = this.w;
    this.area.height = this.h;
    this.tabs?.fit(this.w, this.h);
    if (this.n) this.row();
    this.moved = true;
  }
  /** the row before the cloth: the middle one is the biggest and hangs the highest, as its chest will */
  private row(): void {
    const { n, w, h, actors } = this, R = P.row, mid = (n - 1) / 2, big = (i: number): number => 1 + R.mid * (1 - Math.abs(i - mid) / mid);
    let all = 0;
    for (let i = 0; i < n; i++) all += big(i);
    const one = Math.min(R.wide, (w - 2 * R.side) / (all * R.near));
    let x = w / 2 - (all * one * R.near) / 2;
    for (let i = 0; i < n; i++) {
      const a = actors[i], k = big(i), wide = k * one * R.near;
      a.rx = x + wide / 2;
      a.ry = h * R.y - R.up * (k - 1) / R.mid;
      a.rk = (k * one) / P.of[this.kind];
      x += wide;
    }
  }
  private left = 0;
  private top = 0;
  get on(): boolean {
    return this.phase !== "off";
  }

  /** What has won sets off, the curtain closes. `win`: what stands on the reels; null: the clappers fly from the ball, or from above on a return. */
  begin(kind: Won, win: WinShow | null, brisk: boolean, born?: { x: number; y: number }): void {
    const { actors } = this;
    this.kind = kind;
    this.n = win ? win.prizes((i, x, y, k, turn) => this.set(i, x + this.left, y + this.top, k, turn)) : PLACES;
    if (!win) for (let i = 0; i < PLACES; i++) this.set(i, born ? born.x + this.left : this.w / 2, born ? born.y + this.top : P.above, 1, 0); // not-look: the middle of the screen, its own size
    for (let i = 0; i < MOST; i++) {
      const { p } = actors[i];
      p.become(kind);
      p.show(i < this.n);
    }
    // four go to three places: two of them to the middle
    for (let i = 0; i < this.n; i++) {
      const a = actors[i];
      a.place = this.n > PLACES ? (i > 1 ? i - 1 : i) : i;
      a.aside = this.n > PLACES && a.place === 1 ? i * 2 - 3 : 0; // not-look: one to the left, one to the right
      a.down = a.came = false;
    }
    this.row();
    // the biggest lies over the others
    for (const a of actors.slice(0, this.n).sort((p, q) => p.rk - q.rk)) this.body.addChildAt(a.p.body, this.body.getChildIndex(actors[0].p.sign) - 1); // not-look: right under the signs
    this.brisk = brisk;
    this.pace = this.run = brisk ? L.quick : 1;
    this.t = this.up = 0;
    this.b = -1;
    this.struck = false;
    this.to = this.entrance = null;
    this.phase = "in";
    this.body.visible = true;
    this.body.eventMode = "static";
    this.tabs.gone();
    this.tabs.send("close");
    accent("curtain");
    haptic("press");
    this.step(0);
  }
  private set(i: number, x: number, y: number, k: number, turn: number): void {
    Object.assign(this.actors[i], { x, y, k, turn, nx: x, ny: y, nk: k });
  }
  /** resolves when `at` holds; never, if it was stopped before */
  private when(at: () => boolean): Promise<void> {
    return new Promise((done) => void this.waits.push({ at, done }));
  }
  /** the cloth hides all that is behind it */
  shut(): Promise<void> {
    return this.when(() => this.tabs.shut > SHUT);
  }
  /** and the beat has been seen: the page may come (`Passage`) */
  ready(): Promise<void> {
    return this.when(() => this.brisk ? this.t >= P.s + P.lag * this.n : this.struck && this.b >= B.s * HIT + B.hold && this.b < B.again - B.s);
  }
  /** The curtain goes up on the page, on its own entrance's clock (`Passage`). */
  enter(tl: gsap.core.Timeline, to: Entrance): void {
    this.phase = "up";
    this.to = to;
    this.entrance = tl;
    this.tabs.send("rise");
    accent("curtain", RISE);
    this.aim(to);
    tl.fromTo(this, { up: 0 }, { up: O.s, duration: O.s, ease: ease.linear }, 0);
  }
  /** the screen has changed: the page is laid out anew by the next frame */
  private moved = false;
  /** the page's places in its own units */
  private readonly aims = Array.from({ length: PLACES + 1 }, () => ({ x: 0, y: 0, w: 0 }));
  private aim(to: Entrance): void {
    const { body } = this, { x, y } = body.toLocal(ZERO, to.root), k = body.toLocal(ONE, to.root).x - x;
    to.places.forEach((p, i) => {
      const a = this.aims[i];
      a.x = x + p.x * k;
      a.y = y + p.y * k;
      a.w = p.w * k;
    });
  }
  /** The curtain closes over the page (`Passage`): resolves when nothing of it is seen. */
  leave(): Promise<void> {
    this.phase = "over";
    this.entrance = this.to = null;
    this.pace = this.run = 1; // not-look: its own
    this.body.visible = true;
    this.body.eventMode = "static";
    this.clear();
    this.tabs.send("cover");
    accent("curtain");
    return this.shut();
  }
  /** and opens on the reels */
  part(): void {
    if (this.phase !== "over" && this.phase !== "in") return;
    this.phase = "back";
    this.body.eventMode = "none";
    this.clear();
    this.tabs.send("part");
    haptic("tick");
  }
  private clear(): void {
    for (const { p } of this.actors) p.show(false);
  }
  stop(): void {
    this.phase = "off";
    this.body.visible = false;
    this.entrance = this.to = null;
    this.waits.length = 0;
    this.tabs?.gone();
    this.clear();
    this.fx.clear();
  }

  // ---- every frame ----
  step(real: number): void {
    if (this.phase === "off") return;
    this.run += (this.pace - this.run) * Math.min(1, real * L.hurry.ease);
    const dt = real * this.run;
    this.t += dt;
    this.tabs.step(dt);
    this.fx.step(dt * 1000);
    if (this.tabs.met) {
      this.tabs.met = false;
      if (this.phase === "in" || this.phase === "over") {
        accent("knock");
        haptic("land");
      }
    }
    if (this.phase === "in") this.gather(dt);
    else if (this.phase === "up") this.rise();
    if (this.phase === "back" && !this.tabs.visible) this.stop();
    for (let i = this.waits.length - 1; i >= 0; i--) {
      const w = this.waits[i];
      if (!w.at()) continue;
      this.waits.splice(i, 1);
      w.done();
    }
  }
  /** out of the cells into the row before the cloth, and the beat */
  private gather(dt: number): void {
    const { n, t } = this, from = P.s + P.lag * (n - 1);
    if (this.b >= 0) this.b += dt;
    else if (t >= Math.max(B.at, from)) this.b = this.brisk ? B.s : 0;
    if (this.b > B.again) this.b = 0;
    const u = this.b < 0 ? 0 : clamp01(this.b / B.s);
    if (u < HIT) this.beaten = false;
    else if (!this.beaten) {
      this.beaten = true;
      if (!this.struck && !this.brisk) {
        accent("blade");
        haptic("press");
      }
      this.struck = true;
      if (!this.brisk) this.tabs.blow = 1;
      if (!this.brisk) for (let i = 0; i < n; i++) fly(this.fx, winLook.streak, this.actors[i].nx, this.actors[i].ny, B.sparks);
    }
    for (let i = 0; i < n; i++) {
      const a = this.actors[i], q = clamp01((t - i * P.lag) / P.s), e = q * q * (3 - 2 * q), rest = smooth(0.7, 1, q), wave = t * P.hz + i; // not-look: it begins to hang softly
      a.nx = lerp(a.x, a.rx, e);
      a.ny = lerp(a.y, a.ry + P.bob * Math.sin(wave) * rest, e) - P.arc * bell(q) * (1 - e);
      a.nk = lerp(a.k, a.rk, outBack(q)) * (1 + P.swell * bell(Math.min(1, q * 1.6))); // not-look: it swells as it sets off
      a.p.beat(u);
      this.put(a, a.nk, a.nk, a.turn * (1 - e) + (i - (n - 1) / 2) * P.turn * bell(q) + P.sway * Math.sin(wave) * rest, q);
    }
  }
  private beaten = false;
  private put(a: Actor, kx: number, ky: number, turn: number, on: number): void {
    const { p, nx, ny } = a, S = P.shade;
    p.body.position.set(nx, ny);
    p.body.scale.set(kx, ky);
    p.body.rotation = turn;
    p.shade.position.set(nx + S.x, ny + S.y);
    p.shade.scale.set(S.k * kx, S.k * ky);
    p.shade.alpha = S.a * on;
    p.light.position.set(nx, ny);
    p.light.scale.set(P.light.k * kx, P.light.k * ky);
    p.light.alpha = P.light.a * on;
  }
  /** the cloth goes up, what was won falls into its place, its sign flies to the number */
  private rise(): void {
    const { up, n, entrance } = this;
    if (this.moved && this.to) this.aim(this.to);
    this.moved = false;
    if (this.run !== 1) entrance?.timeScale(this.run);
    const sum = this.aims[PLACES];
    for (let i = 0; i < n; i++) {
      const a = this.actors[i], { p } = a, C = this.aims[a.place], there = O.chests[a.place], v = (up - there + O.fall) / O.fall, u = clamp01(v);
      if (!a.down) {
        const q = u * u * ((O.back + 1) * u - O.back), side = u * u * (3 - 2 * u), k = lerp(a.nk, (C.w * O.wide) / P.of[this.kind], side), thin = Math.cos(inQuad(clamp01((u - O.edge) / (1 - O.edge))) * (Math.PI / 2)); // not-look: a curve that draws back first
        const x = a.nx, y = a.ny;
        a.nx = lerp(x, C.x + a.aside * C.w * 0.2, side); // not-look: two of them side by side in one place
        a.ny = lerp(y, C.y, q);
        this.put(a, k * Math.max(thin, EDGE), k, 0, 1 - u);
        a.nx = x;
        a.ny = y;
        if (v >= 1) this.land(a, C);
      }
      if (a.down && !a.came) this.soar(a, clamp01((up - there) / Y.s), C, sum);
      else if (!a.down) p.sign.visible = false;
    }
    if (up < O.s) return;
    this.phase = "off";
    this.entrance = null;
    if (this.tabs.visible) this.tabs.gone();
    this.body.visible = false;
    this.fx.clear();
    this.clear();
  }
  private land(a: Actor, C: { x: number; y: number; w: number }): void {
    a.down = true;
    a.p.show(false);
    a.p.sign.visible = true;
    a.owed = 0;
    burst(this.fx, C.x, C.y + C.w / 2, O.land, C.w); // not-look: its foot
    accent("wood", 1 + a.place * 0.06); // not-look: each a little higher
    haptic("tick");
    // from now on the page has the taps
    if (this.actors.every((q, i) => i >= this.n || q.down)) this.body.eventMode = "none";
  }
  /** the gold sign on its way up to the number */
  private soar(a: Actor, u: number, C: { x: number; y: number }, to: { x: number; y: number }): void {
    const { sign } = a.p, q = u * u * (3 - 2 * u), side = a.place - 1 || a.aside * 0.5, x = lerp(C.x, to.x, q) + side * Y.arc * bell(q), y = lerp(C.y, to.y, q), k = a.p.signK * (1 + Y.swell * bell(u)) * lerp(1, Y.k, u); // not-look: the middle's two part by half as much
    sign.position.set(x, y);
    sign.scale.set(k * Math.cos(u * Y.spin), k);
    if (u - a.owed > Y.tail.every / Y.s) {
      a.owed = u;
      this.fx.add({ art: "rl_glow", x, y, vx: 0, vy: 0, g: 0, size: Y.tail.size * (1 - 0.5 * outCubic(u)), life: Y.tail.life, fade: Y.tail.fade, tint: P.light.tint, vr: 0 }); // not-look: thinner and thinner
    }
    if (u < 1) return;
    a.came = true;
    sign.visible = false;
    fly(this.fx, winLook.streak, to.x, to.y, Math.round(O.strike / this.n));
    if (this.actors.some((c, i) => i < this.n && !c.came)) return;
    accent("price");
    haptic("land");
  }
}
/** the cloth is shut when so much of the way of its last link is behind it */
const SHUT = 0.985; // not-look: no slit is seen
/** two points of the page, one px apart */
const ZERO = { x: 0, y: 0 }, ONE = { x: 1, y: 0 }; // not-look: a measure
const RISE = 1.12; // not-look: the same cloth, a little higher
const EDGE = 0.04; // not-look: never quite nothing
