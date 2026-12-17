// The bomb: the hat shakes and smokes, throws the bomb out, its fuse burns down, a moment of silence — and a cartoon blast in
// layers, after which the hat stands sooty and sneezes. One for the field.
import { Container } from "pixi.js";
import { tex } from "../../core/assets";
import { settings } from "../../core/quality";
import { haptic } from "../../core/telegram";
import { glow, ring } from "../../fx/textures";
import { ease, palette } from "../../design/tokens";
import { sapperLook } from "../../design/parts/sapper";
import { sapperArt } from "../../design/parts/sapperArt";
import { paper, puff, stars, type Field } from "./field";
import type { Hat } from "./hat";
import { MOUTH, type Opened } from "./opened";
import { Body, light, move, Part, play, Rig } from "./parts";

const L = sapperLook, B = L.bomb, X = B.blast, A = sapperArt.bomb, K = A.w / A.size[0];
/** a point of the drawing from its middle */
const at0 = (p: readonly number[]) => ({ x: (p[0] - A.size[0] / 2) * K, y: (p[1] - A.size[1] / 2) * K });
const PATH = A.path.map(at0), TIP = PATH[PATH.length - 1];
/** the fuse at `u`: 0 its tip, 1 its root */
function fuseAt(u: number): { x: number; y: number } {
  const f = (1 - u) * (PATH.length - 1), i = Math.min(PATH.length - 2, Math.floor(f)), k = f - i, a = PATH[i], b = PATH[i + 1];
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

export interface Room {
  /** the neighbours of the hat jolt */
  jolt(tl: gsap.core.Timeline, at: number, hat: Hat, heavy: boolean): void;
  /** the room's shade and lamps (0 … 1) */
  shade(tl: gsap.core.Timeline, at: number, to: number, time: number): void;
  lamps(tl: gsap.core.Timeline, at: number, to: number, time: number): void;
  /** the field with everything on it, to shake */
  body: Body;
  /** the blast itself: the scene says what it was */
  boom(): void;
  /** the closed hats next to this one */
  near(hat: Hat): Hat[];
}

export class Bomb {
  /** the bomb itself (the hat throws it out) */
  private body = new Body({ label: "bomb" });
  private rig = new Rig(A.layers, K, A.size[0] / 2, A.size[1] / 2);
  private flame = new Part(tex(A.flame.art), TIP.x, TIP.y, A.flame.w, (A.flame.w * tex(A.flame.art).height) / tex(A.flame.art).width, 0.5, 1);
  private links = A.links.map((n) => this.rig.parts.find((p) => p.label === n)!);
  private heat = light(glow(), B.heat.w, B.heat.h, palette[B.heat.color]);
  /** the blast, over the whole field */
  readonly blast = new Container({ label: "blast" });
  private fire = X.layers.map((l) => {
    const t = tex(l.art), p = new Part(t, 0, 0, l.w, (l.w * t.height) / t.width);
    p.visible = false;
    return p;
  });
  private rings = X.rings.map((r) => light(ring(), r.size, r.size));
  private flash = light(glow(), X.flash.size, X.flash.size);
  private warm: Part[] = [];

  constructor(private field: Field) {
    this.rig.addChild(this.flame);
    this.body.addChild(this.rig);
    for (let i = 0; i < L.grid.n - 1; i++) this.warm.push(light(glow(), X.warm.size, X.warm.size, palette[X.warm.color]));
    this.blast.addChild(...this.warm, ...this.fire, ...this.rings, this.flash);
    this.reset();
  }
  reset(): void {
    this.body.removeFromParent();
    this.heat.removeFromParent();
    this.heat.alpha = 0;
    this.rig.rest();
    this.flame.rest();
    this.flame.alpha = 0;
    for (const f of this.fire) f.visible = false;
  }

  /** Before the somersault: the hat shakes harder and harder, smoke and heat come from under it. */
  simmer(tl: gsap.core.Timeline, at: number, hat: Hat): void {
    const S = B.shake, M = B.smoke;
    hat.addChildAt(this.heat, hat.getChildIndex(hat.body));
    move(tl, this.heat, at, B.heat.in, { alpha: B.heat.alpha }, ease.out);
    if (this.field.still) return;
    for (let i = 0; i < S.n; i++) move(tl, hat.turn, at + S.at + i * S.step, S.step, { deg: (i % 2 ? 1 : -1) * (S.deg + i * S.more), dx: (i % 2 ? 1 : -1) * S.dx }, ease.wave);
    move(tl, hat.turn, at + S.at + S.n * S.step, S.step, { deg: 0, dx: 0 }, ease.out);
    for (let i = 0; i < M.n; i++) tl.call(() => puff(this.field, hat.x + (i % 2 ? 1 : -1) * (M.x + Math.random() * M.jitter), hat.y + M.y, { i }), [], at + M.at + i * M.step);
  }

  /** From the landing on: the bomb comes out, burns and blows up. Returns when the game's window may come. */
  blow(tl: gsap.core.Timeline, land: number, hat: Hat, opened: Opened, room: Room): number {
    const O = B.out, t = land + O.at, still = this.field.still;
    move(tl, this.heat, land, B.heat.out, { alpha: 0 }, ease.in);
    this.body.stand(0, O.rest);
    opened.inside.addChild(this.body);
    this.body.alpha = 0;
    this.body.dx = MOUTH.x;
    this.body.dy = MOUTH.y + L.prize.below - O.rest;
    this.body.k = O.from;
    tl.set(this.body, { alpha: 1 }, t);
    move(tl, this.body, t, O.up, { dy: MOUTH.y - O.over - O.rest, k: 1 }, ease.out);
    tl.call(() => void hat.front.addChild(this.body), [], t + O.front);
    move(tl, this.body, t + O.up, O.fall, { dy: 0, dx: 0 }, ease.in);
    play(tl, this.body, O.bounces, t);
    if (!still) tl.to(this.rig, { deg: 360, duration: O.turn, ease: ease.outStrong }, t);
    tl.set(this.rig, { deg: 0 }, t + O.turn);
    play(tl, this.rig, O.squash, t);
    const boom = this.burn(tl, t + B.fuse.at, room);
    this.explode(tl, boom, hat, opened, room);
    return boom + (still ? X.stillEnd : X.end);
  }

  /** The fuse burns down; then it is quiet. Returns the moment of the blast. */
  private burn(tl: gsap.core.Timeline, at: number, room: Room): number {
    const F = B.fuse, still = this.field.still, time = still ? F.still : F.time, end = at + time, each = time / this.links.length;
    tl.set(this.flame, { alpha: 1 }, at);
    const run = { u: 0 };
    tl.to(run, {
      u: 1, duration: time, ease: ease.linear,
      onUpdate: () => {
        const p = fuseAt(run.u);
        this.flame.stand(p.x, p.y);
      },
    }, at);
    this.links.forEach((l, i) => move(tl, l, at + each * (i + 1 - F.linkOut), each * F.linkOut, { alpha: 0 }, ease.in));
    if (!still) {
      for (let i = 0, n = Math.floor((time + B.hush.time) / F.flicker); i < n; i++) move(tl, this.flame, at + i * F.flicker, F.flicker, { sy: i % 2 ? F.low : F.tall, sx: i % 2 ? F.tall : F.low }, ease.wave);
      for (let i = 0; i < F.sparks; i++) tl.call(() => {
        const p = this.blast.toLocal(this.flame.getGlobalPosition());
        stars(this.field, p.x, p.y, F.sparksEach, "up");
      }, [], at + (time * i) / F.sparks);
      for (let i = 0; i * F.beat < time; i++) {
        tl.call(() => haptic("tick"), [], at + i * F.beat);
        move(tl, this.body, at + F.beat * i + O_LAND, F.beat / 3, { k: 1 + F.beatK * (i + 1) }, ease.wave);
        move(tl, this.body, at + F.beat * i + O_LAND + F.beat / 3, F.beat / 2, { k: 1 }, ease.wave);
      }
    }
    // the moment of silence: the light goes low, the bomb swells
    room.shade(tl, end, L.room.shade.hush, B.hush.time / 2);
    room.lamps(tl, end, B.hush.lamps, B.hush.time / 2);
    move(tl, this.rig, end, B.hush.time, { k: B.hush.swell }, ease.wave);
    return end + B.hush.time;
  }

  private explode(tl: gsap.core.Timeline, at: number, hat: Hat, opened: Opened, room: Room): void {
    const x = hat.x, y = hat.y + B.out.rest + X.dy, still = this.field.still;
    tl.call(() => {
      this.reset();
      haptic("big");
      room.boom();
    }, [], at);
    opened.burn(tl, at);
    room.shade(tl, at + X.lightBack, 0, L.room.shadeOut);
    room.lamps(tl, at + X.lightBack, L.frame.lamps.rest, L.room.shadeOut);
    const cloud = (n: number) => X.cloud.slice(0, n).forEach(([size, rise, drift, life, delay, grow], i) => puff(this.field, x, y, { size, rise, drift, life, delay, grow: grow - 1, i }));
    if (still) {
      tl.call(() => cloud(2), [], at);
      return;
    }
    X.layers.forEach((l, i) => {
      // the weak phones do without the rays behind the fire
      if (!i && settings().rays <= 0.5) return;
      const p = this.fire[i];
      tl.call(() => {
        p.rest();
        p.stand(x, y);
        p.k = X.from;
        p.visible = true;
      }, [], at);
      move(tl, p, at, l.grow, { k: l.k, deg: l.deg }, ease.outStrong);
      move(tl, p, at + l.goAt, l.go, { alpha: 0 }, ease.in);
      tl.set(p, { visible: false }, at + l.goAt + l.go);
    });
    this.rings.forEach((r, i) => {
      const R = X.rings[i];
      tl.call(() => {
        r.stand(x, y);
        r.k = X.from;
        r.alpha = 1;
      }, [], at + R.at);
      move(tl, r, at + R.at, R.time, { k: R.k, alpha: 0 }, ease.out);
    });
    tl.call(() => void this.flash.stand(x, y), [], at);
    tl.set(this.flash, { alpha: X.flash.alpha }, at);
    move(tl, this.flash, at, X.flash.time, { alpha: 0 }, ease.in);
    X.shake.at.forEach(([dx, dy], i) => move(tl, room.body, at + i * X.shake.step, X.shake.step, { dx, dy }, ease.wave));
    room.near(hat).forEach((h, i) => {
      const w = this.warm[i];
      tl.call(() => void w.stand(h.x, h.y + L.grid.turnY), [], at);
      tl.set(w, { alpha: X.warm.alpha }, at);
      move(tl, w, at, X.warm.time, { alpha: 0 }, ease.out);
    });
    tl.call(() => {
      stars(this.field, x, y, X.sparks, "big");
      paper(this.field, x, y);
      cloud(X.cloud.length);
    }, [], at);
    play(tl, hat.turn, X.jolt, at);
    play(tl, hat.body, X.jump, at);
    room.jolt(tl, at, hat, true);
    const s = at + X.sneezeAt;
    play(tl, hat.body, X.sneeze, s);
    tl.call(() => puff(this.field, x + MOUTH.x, hat.y + MOUTH.y, { i: 1 }), [], s + X.sneezePuff);
  }
}
/** the bomb's heartbeats start once it has landed and bounced */
const O_LAND = B.out.up + B.out.fall;
