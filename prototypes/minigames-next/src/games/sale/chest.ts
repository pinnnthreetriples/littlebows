// A chest of the discount's stage: it breathes, and now and then what is in it knocks on the lid (light leaks out under it), or throws it back: a clapper leaps up, looks about and is shut in again. A tap throws its lid back and the video's blurred pieces leap out in a gold frame and hover over it; it
// stays open. A purchase turns the lock, the video grows, flies up and meets the others (bought.ts). The lid is two pictures of one thing: its front till it
// stands on edge, then its velvet lining. What is in it (its light, its stars, the clapper) lies between the back of the box and its front wall. Its units are the pixels of the drawing (design/parts/reels.ts `sale.chest`).
import { Container, Rectangle, type Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { prizeLook } from "../../design/parts/reelsPrize";
import { ease } from "../../design/tokens";
import { bell, clamp01, lerp, outBack, outCubic } from "../../fx/curves";
import type { Acts } from "../reels/acts";
import { PeekFilm, type Piece } from "../../ui/pixi/peekFilm";
import { spr, stockPiece } from "../reels/parts";

const C = reelsLook.sale, P = C.parts, L = C.look, K = C.take, B = C.bought, G = C.gone;
export interface At { x: number; y: number }
/** where a chest stands, how big it is there */
export interface Place extends At { k: number }

const Q = prizeLook.chest, E = Q.peep, J = prizeLook.joy.clap;
/** what a chest has done in a frame: something in it threw the lid up, the lid flew open, it fell shut */
export const KNOCK = 1, OPENED = 2, SLAM = 3; // not-look: names

export class Chest extends Container {
  /** everything but its shadow and its video: it breathes and hops as one */
  private readonly body = new Container();
  private readonly leak: Sprite;
  private readonly glow: Sprite;
  /** the stars it is full of */
  private readonly heap: Sprite;
  private readonly lid: Sprite;
  private readonly lining: Sprite;
  /** the clapper of what is in it: the one a purchase turns into (bought.ts), small */
  private readonly film = new Container();
  private readonly arm: Sprite;
  private readonly lock: Sprite;
  private readonly card = new Container();
  private readonly peek = new PeekFilm(L.film.size / L.film.px, stockPiece());
  private readonly cast: Sprite | null = null;
  private readonly dark: number = 0;
  private turned = 0;
  /** s since the knocking began */
  private knock = Infinity;
  private raised = false;
  /** s since the clapper in it threw the lid back */
  private peeping = Infinity;
  private pressed = false;
  /** how much higher than its place its video hangs */
  private high = 0;
  /** how much farther out, how much smaller than laid out */
  private out = 0;
  private less = 1;
  /** it goes off the stage */
  private away = false;
  private t = Math.random() * Math.PI * 2;
  open = false;
  looks = false;
  /** its lid has just fallen shut */
  private fell = false;
  /** where it stands on the stage */
  home: Place = { x: 0, y: 0, k: 1 };
  /** `front`: it stands before the others and throws a shadow on them */
  constructor(private readonly acts: Acts, front: boolean) {
    super({ label: "chest" });
    const foot = (s: Sprite, y: number): Sprite => {
      s.anchor.set(0.5, 1);
      s.y = y;
      return s;
    };
    const under = new Container(), shade = spr("rl_shade", 0, C.chest.shade[2]), [fx, fw, fh, fy, fa] = C.chest.foot;
    shade.scale.set(C.chest.shade[0], C.chest.shade[1]);
    under.addChild(shade);
    for (const side of [-1, 1]) {
      const s = spr("rl_shade", side * fx, fy);
      s.scale.set(fw, fh);
      s.alpha = fa;
      under.addChild(s);
    }
    for (const s of under.children) s.tint = C.chest.footTint;
    this.lining = foot(spr("rl_sc_open"), P.lining);
    this.glow = spr("rl_glow", 0, P.glowY, P.glow);
    this.heap = foot(spr("rl_sc_heap"), P.heap);
    const clap = new Container();
    this.arm = spr("rl_sc_varm", J.x, J.y);
    this.arm.anchor.set(J.ax, J.ay);
    clap.addChild(this.arm, spr("rl_sc_vbody", 0, J.body));
    clap.scale.set(E.clap);
    this.film.addChild(clap);
    this.lid = foot(spr("rl_sc_lid", 0, 0, P.lidK), P.lid);
    this.lock = spr("rl_sc_lock", 0, P.lock, P.lockK);
    this.leak = spr("rl_glow", 0, Q.leak.y);
    this.leak.scale.set(Q.leak.kx, Q.leak.ky);
    // laid over, not added: another blend mode over each of the three cost two draw calls a chest
    this.peek.halo.blendMode = "normal";
    this.card.addChild(this.peek);
    this.body.addChild(this.lining, foot(spr("rl_sc_box"), P.box), this.glow, this.heap, this.film, foot(spr("rl_sc_front"), 0), this.leak, this.lid, this.lock);
    if (front) {
      const [w, h, at, a] = C.chest.cast, cast = spr("rl_shade", 0, at);
      cast.scale.set(w, h);
      cast.alpha = this.dark = a;
      this.cast = cast;
      this.addChild(cast);
    }
    this.addChild(under, this.body, this.card);
    const [x, y, w, h] = C.chest.hit;
    this.hitArea = new Rectangle(x, y, w, h);
    this.eventMode = "static";
    this.cursor = "pointer";
    this.shut();
  }
  /** what its video shows: its own moments, or nothing of its own */
  load(piece: Piece | null): void {
    this.peek.piece = piece ?? stockPiece();
    this.peek.start();
  }
  /** how far the lid is turned back: 0 shut, 1 open */
  get lift(): number {
    return this.turned;
  }
  set lift(v: number) {
    this.turned = v;
    const a = v * P.swing, front = Math.cos(a), inside = -front;
    this.heap.visible = v > 0;
    this.lid.visible = front > 0;
    this.lining.visible = !this.lid.visible;
    this.lid.scale.y = P.lidK * Math.max(P.edge, front);
    this.lid.y = lerp(P.lid, P.lining, Math.sin(Math.min(a, Math.PI / 2)));
    this.lining.scale.y = Math.max(P.edge, inside / -Math.cos(P.swing));
  }
  shut(): void {
    for (const p of this.children) p.alpha = p === this.cast ? this.dark : 1;
    this.card.x = this.high = this.out = 0;
    this.less = 1;
    this.body.visible = true;
    this.body.pivot.y = 0;
    this.open = this.looks = this.away = false;
    this.lift = 0;
    this.body.tint = 0xffffff; // not-look: its own colours
    this.hush();
    this.lock.rotation = this.glow.alpha = this.leak.alpha = 0;
    this.still();
    this.lock.scale.set(P.lockK);
    this.film.visible = this.card.visible = false;
  }
  /** the clapper is in the chest again, or its lid is wanted for something else */
  private hush(): void {
    const { film } = this;
    this.peeping = Infinity;
    film.visible = false;
    film.rotation = this.arm.rotation = 0;
    film.y = K.rest;
    film.scale.set(P.filmK);
  }
  /** it has another place on the stage: at once, or it moves there in `s` */
  move(to: Place, s: number): void {
    const { home, acts: A, looks } = this, { x, y, k } = to;
    if (!s) {
      this.home = to;
      this.position.set(x, y);
      this.scale.set(k);
    }
    if (x === home.x && y === home.y && k === home.k) return;
    this.home = to;
    if (!s) return;
    A.to(this, { x, y, duration: s, ease: ease.pop, overwrite: "auto" });
    // it has just given under the tap: it springs up to its new size
    A.to(this.scale, { x: k, y: k, duration: looks ? L.inS : s, ease: looks ? ease.spring : ease.out, overwrite: true });
  }
  /** it gives under the finger */
  press(on: boolean): void {
    if (on === this.pressed || this.destroyed) return;
    this.pressed = on;
    const { k } = this.home, D = L.down;
    this.acts.to(this.scale, { x: k * (on ? D.wide : 1), y: k * (on ? D.flat : 1), duration: on ? D.s : D.upS, ease: on ? ease.out : ease.popStrong, overwrite: true });
  }
  /** `side`: -1 to 1, where the video leans as it leaps out */
  look(on: boolean, side = 0): void {
    if (this.open || on === this.looks) return;
    this.looks = on;
    this.hush();
    const A = this.acts, { k } = this.home;
    if (on) {
      A.fromTo(this.scale, { x: k * L.wideK, y: k * L.flatK }, { x: k, y: k, duration: L.inS, ease: ease.spring, overwrite: true });
      this.leap(side, 0);
    } else {
      A.to(this, { lift: 0, duration: L.shutS, ease: ease.in, overwrite: "auto", onComplete: () => this.shuts() });
      A.to(this.glow, { alpha: 0, duration: L.shutS, overwrite: true });
      this.sink(L.from);
    }
  }
  /** the lid strikes the box: it gives and springs */
  private shuts(): void {
    const { k } = this.home;
    this.fell = true;
    this.acts.fromTo(this.scale, { x: k * L.wideK, y: k * L.flatK }, { x: k, y: k, duration: L.inS, ease: ease.spring, overwrite: true });
  }
  /** its video hangs `units` higher, over what stands beside it, `out` farther aside, so much smaller */
  raise(units: number, out: number, less: number): void {
    this.acts.to(this, { high: units / this.home.k, out: out / this.home.k, less, duration: C.chest.upS, ease: ease.pop, overwrite: "auto" });
  }
  /** the lid flies back, the video leaps out */
  private leap(side: number, wait: number): void {
    const A = this.acts, c = this.card, at = wait + L.lag;
    this.peek.start();
    A.to(this, { lift: 1, duration: L.s, delay: wait, ease: ease.pop, overwrite: "auto" });
    A.to(this.glow, { alpha: L.glow, duration: L.s, delay: wait, overwrite: true });
    c.visible = true;
    c.alpha = 0;
    A.to(c, { alpha: 1, duration: L.outS, delay: at, overwrite: true });
    A.fromTo(c, { y: L.from, rotation: (side || 1) * L.spin }, { y: L.y, rotation: side * L.side, duration: L.inS, delay: at, ease: ease.pop });
    A.fromTo(c.scale, { x: 0, y: 0 }, { x: L.k, y: L.k, duration: L.inS, delay: at, ease: ease.pop, overwrite: true });
  }
  private sink(y: number): void {
    const c = this.card, k = L.k * K.k0;
    this.acts.to(c.scale, { x: k, y: k, duration: K.awayS, ease: ease.in, overwrite: true });
    this.acts.to(c, { y, alpha: 0, rotation: 0, duration: K.awayS, ease: ease.in, overwrite: true, onComplete: () => void (c.visible = false) });
  }
  /** bought, `wait` s from now */
  take(side: number, wait: number): void {
    const A = this.acts, big = L.k * K.grow;
    this.open = true;
    this.hush();
    A.to(this.lock, { rotation: K.turn, duration: K.lockS, delay: wait, ease: ease.pop, overwrite: true });
    A.fromTo(this.lock.scale, { x: P.lockK * K.press, y: P.lockK * K.press }, { x: P.lockK, y: P.lockK, duration: K.lockS, delay: wait, ease: ease.popStrong, overwrite: true });
    if (!this.looks) this.leap(side, wait + K.lockS);
    else A.to(this.card.scale, { x: big, y: big, duration: K.growS, delay: wait + K.lockS, ease: ease.popStrong, overwrite: true });
    this.looks = false;
  }
  /** Its video flies up to its place in the row, then to where they all meet (both in the stage's units); `k`: the stage's size of things; `up`, `merge`: s of both ways. */
  fly(row: At, to: At, k: number, wait: number, up: number, merge: number): void {
    const c = this.card, h = this.home, U = B.up, M = B.merge, lean = Math.sign(row.x - to.x), big = (U.k * k) / h.k, small = big * M.k, at = up + M.at;
    this.acts.line({ delay: wait })
      .to(this, { high: 0, out: 0, less: 1, duration: up, ease: ease.inOut, overwrite: "auto" }, 0)
      .to(c, { x: (row.x - h.x) / h.k, duration: up, ease: ease.inOut }, 0)
      .to(c, { y: (row.y - h.y) / h.k, rotation: lean * U.turn, duration: up, ease: ease.pop, overwrite: "auto" }, 0)
      .to(c.scale, { x: big, y: big, duration: up, ease: ease.out, overwrite: "auto" }, 0)
      .to(c, { x: (to.x - h.x) / h.k, y: (to.y - h.y) / h.k, rotation: lean * M.turn, duration: merge, ease: ease.windup }, at)
      .to(c.scale, { x: small, y: small, duration: merge, ease: ease.in }, at)
      .add(() => {
        c.visible = false;
        c.x = 0;
      });
  }
  /** It has given all it had: its lid slams, it flies into the blow at `to` (the stage's units) and is there after `whole` s; its video is in the air by itself. */
  dive(to: At, wait: number): void {
    const { body, acts: A } = this, h = this.home, at = wait + G.slamS;
    this.leaves(wait);
    A.to(this, { lift: 0, duration: G.slamS, delay: wait, ease: ease.in, overwrite: "auto" });
    A.to(body, { x: (to.x - h.x) / h.k, y: (to.y - h.y) / h.k + G.up, rotation: Math.sign(to.x - h.x) * G.turn, duration: G.s, delay: at, ease: ease.inStrong, overwrite: true });
    A.to(body.scale, { x: G.k, y: G.k, duration: G.s, delay: at, ease: ease.inStrong, overwrite: true });
    A.call(at + G.s, () => void (body.visible = false));
  }
  /** it is not wanted now: it hops off the stage to its side */
  hop(side: number, wait: number): void {
    const { body, acts: A } = this;
    this.leaves(wait);
    A.to(body, { x: (side * G.side) / this.home.k, rotation: side * G.sideTurn, duration: G.sideS, delay: wait, ease: ease.in, overwrite: true });
    A.line({ delay: wait }).to(body.pivot, { y: G.hop, duration: G.sideS / 2, ease: ease.out }).to(body.pivot, { y: 0, duration: G.sideS / 2, ease: ease.in }); // not-look: up and down
    A.call(wait + G.sideS, () => void (body.visible = false));
  }
  /** s from the slam of its lid until it is where it dives */
  static readonly dives = G.slamS + G.s;
  private leaves(wait: number): void {
    this.away = true;
    this.still();
    this.acts.to(this.glow, { alpha: 0, duration: G.slamS, delay: wait, overwrite: true });
    for (const p of this.children) if (p !== this.card && p !== this.body) this.acts.to(p, { alpha: 0, duration: G.slamS, delay: wait, overwrite: "auto" });
  }
  /** it stands open and empty but for the sign of what was bought */
  spent(): void {
    this.shut();
    this.open = true;
    this.lift = 1;
    this.glow.alpha = K.glow;
    this.film.visible = true;
    this.film.scale.set(P.filmK * K.k);
    this.body.tint = Q.spent;
  }
  /** what is in it wants out */
  rattle(): void {
    if (this.idle) this.knock = 0;
  }
  /** the lid flies back, what is in it looks out */
  peep(): void {
    if (this.idle) this.peeping = 0;
  }
  private get idle(): boolean {
    return !this.away && !this.open && !this.looks && !this.turned && this.peeping === Infinity;
  }
  private still(): void {
    this.knock = Infinity;
    this.raised = false;
    this.body.position.set(0);
    this.body.rotation = this.lid.rotation = this.leak.alpha = 0;
    this.body.scale.set(1); // not-look: its own size
  }
  /** How high the lid has been knocked up now. True as a thump throws it up. */
  private thump(dt: number): boolean {
    const { lid, body, lock, leak } = this;
    this.knock += dt;
    let up = 0, side = 1, kick = false;
    for (let i = 0; i < Q.thumps.length; i++) {
      const [at, k] = Q.thumps[i], u = (this.knock - at) / Q.thumpS;
      if (u <= 0) continue;
      if (u < 1) {
        up = k * bell(u);
        side = i % 2 ? -1 : 1;
      }
      if (u * Q.thumpS <= dt) kick = true;
    }
    lid.y = P.lid - Q.lid * up;
    lid.rotation = Q.tilt * up * side;
    body.y = -Q.hop * up;
    lock.rotation = up ? Q.lock * up * Math.sin(this.knock * Q.lockHz) : 0;
    leak.alpha = Math.max(up * Q.leak.a, leak.alpha - dt / Q.leak.out);
    // a light that is out is not drawn
    leak.visible = leak.alpha > 0;
    this.glow.visible = this.glow.alpha > 0;
    const b = 1 + Q.breath * Math.sin(this.t * Q.breathHz);
    body.scale.set((2 - b) * (1 - Q.squash * up), b * (1 + Q.squash * up));
    return kick;
  }
  /** The clapper's leap: up with a swing past its place, a look to both sides, down; the lid goes with it. */
  private leapt(dt: number): number {
    const { film, glow, body } = this, was = this.peeping, t = (this.peeping += dt), down = clamp01((t - E.inS - E.stay) / E.outS), up = outBack(t / E.inS, E.over), k = up * (1 - down * down), inner = up * (1 - clamp01(down * E.dive) ** 2), hit = bell(t / E.inS / 2) * (1 - down); // not-look: it is stretched while it flies up
    this.lift = Math.max(0, k);
    film.visible = true;
    // it is in before the lid
    film.y = lerp(E.from, E.y, inner);
    film.scale.set(E.k * lerp(E.small, 1, inner));
    film.rotation = E.lean * Math.exp(-t * E.damp / 2) * Math.sin(t * E.hz); // not-look: half as quick as it rings
    // its arm goes up on the way and snaps
    this.arm.rotation = E.open * outCubic(t / E.inS) * (1 - clamp01((t - E.snapAt) / J.snapS) ** 2);
    glow.alpha = E.glow * Math.min(1, k);
    glow.visible = true;
    body.scale.set(1 - Q.squash * hit, 1 + Q.squash * hit); // not-look: its own size, stretched
    if (down < 1) return was === 0 ? OPENED : 0;
    this.lift = glow.alpha = 0;
    this.hush();
    this.still();
    return SLAM;
  }
  /** What it has done in this frame: 0, KNOCK, OPENED or SLAM. */
  step(dt: number): number {
    this.t += dt;
    let did = this.fell ? SLAM : 0;
    this.fell = false;
    if (this.peeping < Infinity) did = this.leapt(dt);
    else if (this.idle) {
      this.raised = true;
      if (this.thump(dt) && !did) did = KNOCK;
    } else if (this.raised) this.still();
    this.swing();
    return did;
  }
  private swing(): void {
    if (!this.card.visible) return;
    this.peek.update(this.t);
    // (a pivot moves the other way and grows with the video: from the chest it comes straight to that height)
    this.card.pivot.set(-this.out / L.k, L.bob * Math.sin(this.t * L.bobW) + this.high / L.k);
    this.peek.scale.set(L.film.px * this.less);
  }
}
