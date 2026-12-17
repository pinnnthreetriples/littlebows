// One cell of the field: a podium under its own light and the hat «Шатёр» on it. It answers the finger, crouches, jumps, turns
// over in the air through the drawn views and lands on its crown; the numbers of every motion are in design/parts/sapper.ts.
import { Color, Container, Rectangle } from "pixi.js";
import { tex } from "../../core/assets";
import { glow, ring, sheen } from "../../fx/textures";
import { clamp01, lerp } from "../../fx/curves";
import { ease, palette } from "../../design/tokens";
import { sapperLook } from "../../design/parts/sapper";
import { sapperArt, type View } from "../../design/parts/sapperArt";
import { dust, stars, type Field } from "./field";
import { Body, light, move, Part, play, Rig } from "./parts";
import type { Opened } from "./opened";

const L = sapperLook, G = L.grid, F = L.flip, A = sapperArt;
type Weight = (typeof F)["light"] | (typeof F)["heavy"];

/** where the hat's middle is from its foot, and how big it is drawn: standing and overturned */
const middle = (d: { size: readonly number[]; mid: readonly number[] }) => ({ x: (d.mid[0] - 0.5) * d.size[0] * A.k, y: (d.mid[1] - 1) * d.size[1] * A.k });
const UP = middle(A.up), DOWN = middle(A.down);
/** the way of the hat's middle through the somersault (0: standing, 1: over) and the scale that keeps a view at one size */
const pathX = (p: number): number => lerp(UP.x, DOWN.x, p), pathY = (p: number): number => lerp(UP.y, DOWN.y, p);
const sizeAt = (p: number, span: number): number => lerp(A.up.span, A.down.span, p) / span;

/** The drawn views of a hat in the air: one set for the field, it goes to the hat that jumps. */
export class Views extends Container {
  readonly parts = (A.flip.views as readonly View[]).map((v) => {
    const p = new Part(tex(v.art), 0, 0, v.size[0] * A.k, v.size[1] * A.k, v.mid[0], v.mid[1]);
    p.visible = false;
    return p;
  });
  constructor() {
    super({ label: "views" });
    this.addChild(...this.parts);
  }
  hide(): void {
    for (const p of this.parts) p.visible = false;
  }
}

export class Hat extends Container {
  /** closed: waits for a finger; busy: it is opening; open: overturned */
  state: "closed" | "busy" | "open" = "closed";
  /** squash and jumps, from the hat's foot; inside it the turn round the hat's middle */
  readonly body = new Body();
  readonly turn = new Body();
  private up = new Rig(A.up.layers, A.k, A.up.mid[0] * A.up.size[0], A.up.mid[1] * A.up.size[1]);
  private podium: Part;
  private ringS = light(ring(), G.ring.w, G.ring.h);
  private shadow = new Part(glow(), 0, 0, G.shadow.w, G.shadow.h);
  private beam = new Part(sheen(), 0, G.beam.y - G.stand, G.beam.w, G.beam.h);
  private smear = light(sheen(), F.smear.w, F.smear.h, palette[F.smear.color]);
  /** in front of the hat (the bomb) */
  readonly front = new Container();
  opened: Opened | null = null;
  readonly row: number;
  readonly col: number;

  constructor(readonly i: number, private field: Field) {
    super({ label: `hat${i}` });
    this.row = Math.floor(i / G.cols);
    this.col = i % G.cols;
    this.position.set(G.x + (this.col + 0.5) * G.w, G.y + this.row * G.h + G.stand);
    const [pw, ph] = A.podium.size, w = G.podium.w, h = (w * ph) / pw;
    this.podium = new Part(tex(A.podium.art), 0, G.h - G.podium.lift - G.stand, w, h, 0.5, 1);
    this.shadow.tint = palette[G.shadow.color];
    this.shadow.alpha = G.shadow.alpha;
    this.beam.tint = palette[G.beam.color];
    this.beam.alpha = G.beam.alpha;
    this.smear.stand(0, F.smear.y);
    this.turn.pivot.set(0, G.turnY);
    this.turn.stand(0, G.turnY);
    this.up.stand(UP.x, UP.y);
    this.turn.addChild(this.smear, this.up);
    this.body.addChild(this.turn);
    this.addChild(this.beam, this.podium, this.ringS, this.shadow, this.body, this.front);
    this.hitArea = new Rectangle(-G.w / 2, -G.stand, G.w, G.h);
    this.eventMode = "static";
    this.cursor = "pointer";
  }
  /** how lit the cell is: 1 as drawn, less: darker (a tint, so the layers of the hat do not show through each other) */
  private lit = 1;
  get shade(): number {
    return this.lit;
  }
  set shade(v: number) {
    this.lit = v;
    this.tint = Color.shared.setValue([v, v, v]).toNumber();
  }

  /** The finger is down: the hat gives under it. */
  press(tl: gsap.core.Timeline, at = 0): void {
    play(tl, this.body, L.press.hat, at);
    play(tl, this.up.one("top"), L.press.top, at);
    play(tl, this.up.one("ruby"), L.press.ruby, at);
  }
  nudge(tl: gsap.core.Timeline, at: number, heavy = false): void {
    play(tl, this.body, heavy ? L.nudge.heavy : L.nudge.light, at);
  }
  /** The ring of light of the podium and its own spring. */
  flash(tl: gsap.core.Timeline, at: number): void {
    const P = F.podium;
    play(tl, this.ringS, F.ring, at);
    move(tl, this.podium, at, P.landTime, P.land, ease.out);
    move(tl, this.podium, at + P.landTime, P.back, { sx: 1, sy: 1 }, ease.popStrong);
  }

  /** The somersault from `at` on: the hat crouches, jumps and comes down overturned. Returns when it lands. */
  flip(tl: gsap.core.Timeline, at: number, views: Views, opened: Opened, heavy = false): number {
    const W: Weight = heavy ? F.heavy : F.light, body = this.body;
    this.opened = opened;
    opened.clear();
    this.turn.addChild(views, opened);
    if (this.field.still) return this.swap(tl, at + F.still.at, opened);
    const launch = at + W.crouch, top = launch + W.up, land = top + W.down, flight = land - launch;
    this.crouch(tl, at, W);
    this.pushOff(tl, launch, W);
    // up and down
    move(tl, body, launch, W.up, { dy: -W.high }, ease.out);
    move(tl, body, top, W.down, { dy: 0 }, ease.in);
    move(tl, body, land - F.fall.time, F.fall.time, { sx: F.fall.sx, sy: F.fall.sy }, ease.in);
    const S = F.shadow;
    move(tl, this.shadow, launch, W.up, S.high, ease.out);
    move(tl, this.shadow, top, W.down, S.down, ease.in);
    move(tl, this.shadow, land, F.podium.back, { sx: 1, alpha: G.shadow.alpha }, ease.out);
    move(tl, this.smear, launch, W.up / 2, { alpha: F.smear.alpha, sy: 1 }, ease.out);
    move(tl, this.smear, land - F.fall.time, F.fall.time, { alpha: 0 }, ease.in);
    const turned = this.views(tl, launch, flight, views, opened);
    this.sway(tl, launch, flight, W);
    opened.fall(tl, turned, land);
    this.touchDown(tl, land, W);
    tl.call(() => this.stars(launch, top, land, W), [], launch);
    return land;
  }
  /** without motion: one hat fades, the other is there */
  private swap(tl: gsap.core.Timeline, at: number, opened: Opened): number {
    tl.call(() => {
      this.up.visible = false;
      opened.visible = true;
      opened.alpha = 0;
    }, [], at);
    tl.to(opened, { alpha: 1, duration: F.still.time }, at);
    return at + F.still.time;
  }
  private crouch(tl: gsap.core.Timeline, at: number, W: Weight): void {
    const T = W.crouch, P = F.podium;
    move(tl, this.body, at, T, W.squat, ease.out);
    move(tl, this.podium, at, T, { sy: P.squat }, ease.out);
    move(tl, this.shadow, at, T, { sx: F.shadow.squat }, ease.out);
    for (const n of ["top", "band", "ruby", "trim"] as const) move(tl, this.up.one(n), at + F.sink[n].lag, T - F.sink[n].lag, { dy: F.sink[n].dy }, ease.out);
    const S = F.flagSink;
    this.up.all("flag").forEach((f, i) => move(tl, f, at + S.lag + i * S.step, T - S.lag, { deg: (i % 2 ? -1 : 1) * S.deg, dy: S.dy }, ease.out));
  }
  private pushOff(tl: gsap.core.Timeline, at: number, W: Weight): void {
    const S = F.stretch, P = F.podium;
    move(tl, this.body, at, S.time, { sx: S.sx, sy: S.sy }, ease.outStrong);
    move(tl, this.body, at + S.time, W.up - S.time, F.glide, ease.wave);
    move(tl, this.podium, at, S.time, { sy: P.push }, ease.out);
    move(tl, this.podium, at + S.time, P.back, { sy: 1 }, ease.out);
    for (const n of ["top", "band", "ruby", "trim"] as const) move(tl, this.up.one(n), at, F.push[n].time, { dy: F.push[n].dy }, ease.out);
    const Q = F.flagPush;
    this.up.all("flag").forEach((f, i) => move(tl, f, at + i * Q.step, Q.time, { deg: (i % 2 ? 1 : -1) * (Q.deg + (i % 3) * Q.more), dy: Q.dy }, ease.out));
  }
  /** The views change at once, never through each other: they share one way and one size, so the eye sees one hat turn. Returns
   *  when the overturned one is there. */
  private views(tl: gsap.core.Timeline, launch: number, flight: number, views: Views, opened: Opened): number {
    const list = A.flip.views as readonly View[], end = A.flip.downFrom, when = (u: number) => launch + flight * u;
    const go = (el: Part | Rig, o: { x: number; y: number }, span: number, u0: number, u1: number) => {
      const p0 = clamp01(u0 / end), p1 = clamp01(u1 / end);
      tl.fromTo(el, { dx: pathX(p0) - o.x, dy: pathY(p0) - o.y, k: sizeAt(p0, span) }, { dx: pathX(p1) - o.x, dy: pathY(p1) - o.y, k: sizeAt(p1, span), duration: flight * (u1 - u0), ease: ease.linear, immediateRender: false }, when(u0));
    };
    const first = list[0]?.from ?? end;
    go(this.up, UP, A.up.span, 0, first);
    tl.set(this.up, { visible: false }, when(first));
    list.forEach((v, i) => {
      const next = list[i + 1]?.from ?? end, p = views.parts[i];
      tl.set(p, { visible: true }, when(v.from));
      go(p, { x: 0, y: 0 }, v.span, v.from, next);
      tl.set(p, { visible: false }, when(next));
    });
    tl.set(opened, { visible: true, alpha: 1 }, when(end));
    return when(end);
  }
  private sway(tl: gsap.core.Timeline, launch: number, flight: number, W: Weight): void {
    const S = F.swayAt, first = W.up * S.first;
    move(tl, this.turn, launch, first, { deg: W.sway[0] }, ease.out);
    move(tl, this.turn, launch + first, flight * S.second, { deg: W.sway[1] }, ease.wave);
    move(tl, this.turn, launch + flight * A.flip.downFrom, flight * S.third, { deg: W.sway[2] }, ease.wave);
    move(tl, this.turn, launch + flight - S.still, S.still, { deg: 0 }, ease.out);
  }
  private touchDown(tl: gsap.core.Timeline, land: number, W: Weight): void {
    move(tl, this.body, land, F.landTime, W.land, ease.outStrong);
    play(tl, this.body, F.settle, land);
    if (W.hop) {
      move(tl, this.body, land + F.hop.at, F.hop.up, { dy: -W.hop }, ease.out);
      move(tl, this.body, land + F.hop.at + F.hop.up, F.hop.down, { dy: 0 }, ease.bounce);
    }
    this.flash(tl, land);
    tl.call(() => dust(this.field, this.x, this.y, W.dust, W.dustK), [], land);
  }
  /** stars thrown off along the way (their places are worked out when they fly) */
  private stars(launch: number, top: number, land: number, W: Weight): void {
    const at = (t: number) => (t < top ? -W.high * (1 - ((top - t) / (top - launch)) ** 2) : -W.high * (1 - ((t - top) / (land - top)) ** 2));
    const tl = this.field.timeline();
    for (const u of F.stars.at) {
      const t = (land - launch) * u;
      tl.call(() => stars(this.field, this.x, this.y + DOWN.y + at(launch + t), F.stars.n), [], t);
    }
  }

  /** Back to a standing hat for a new game. */
  close(tl: gsap.core.Timeline, at: number, done: (o: Opened) => void): void {
    const o = this.opened;
    this.state = "closed";
    this.opened = null;
    play(tl, this.body, L.fresh.hat, at);
    tl.call(() => {
      if (o) done(o);
      this.stand();
    }, [], at + L.fresh.swapAt);
  }
  private stand(): void {
    this.up.rest();
    this.up.visible = true;
    this.turn.rest();
    this.smear.alpha = 0;
  }
  /** One flag after another flutters (a closed hat at rest); `dir`: from which side. */
  flutter(tl: gsap.core.Timeline, dir: 1 | -1): void {
    const I = L.idle.flags, flags = [...this.up.all("flag")];
    if (dir < 0) flags.reverse();
    flags.forEach((f, i) => {
      move(tl, f, i * I.step, I.out, { deg: (i % 2 ? 1 : -1) * (I.deg + Math.random() * I.more) }, ease.out);
      move(tl, f, i * I.step + I.out, I.back, { deg: 0 }, I.ease);
    });
  }
  /** its light from above: wider while the pair waits for its third */
  get lamp(): Part {
    return this.beam;
  }
}
