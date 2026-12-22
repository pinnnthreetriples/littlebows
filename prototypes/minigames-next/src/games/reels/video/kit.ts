// What all four shows of a won video share: the dark over the reels, the light behind the thing, a blow (a flash, a flare, two rings, the
// reels jump), gold dust, smoke, the word «ВИДЕО!», the clock's number, the two signs of the choice and the key's way to the counter.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { haptic } from "../../../core/telegram";
import type { ArtName } from "../../../design/art";
import { reelsLook } from "../../../design/parts/reels";
import { videoLook } from "../../../design/parts/reelsVideo";
import { bell, clamp01, lerp, outBack, outCubic, outQuad, TAU } from "../../../fx/curves";
import { type Emitter, scaled } from "../../../fx/particles";
import { rays } from "../../../fx/textures";
import { words } from "../../../i18n/reels/ru";
import { Digits } from "../digits";
import { burst, middle, part, spr, tapRing, whiteLight, word } from "../parts";

const F = reelsLook.film, V = videoLook, W = reelsLook.stage.w, B = F.blow, N = F.colors, K = V.key, S = V.sign, Q = V.title, D = V.dial;
export type Fate = "keep" | "sell" | "gone";
export type Side = -1 | 1;

export interface KitHost { sparks: Emitter; flakes: Emitter; shake: (y: number, s: number) => void; key: () => void; choose: (f: Fate) => void }

export class Kit {
  /** under the show, over it */
  readonly back = new Container({ label: "filmBack" });
  readonly front = new Container({ label: "filmFront" });
  private readonly veil = middle(Texture.WHITE);
  private readonly fan: Sprite;
  private readonly bloom = spr("rl_vs_flare");
  private readonly flash = middle(Texture.WHITE);
  private readonly flare = spr("rl_vs_flare");
  private readonly hoops = [middle(tapRing()), middle(tapRing())];
  readonly key = spr("nt_key");
  /** the clock: a dial with a number */
  readonly dial = new Container({ label: "dial" });
  private readonly digit = new Digits("rl_dl", 1);
  /** what the finger can lead it to: the clapper on the left, the key on the right */
  readonly signs: Record<Side, Container>;
  private readonly halos: Record<Side, Sprite>;
  private title: ReturnType<typeof word> | null = null;
  /** the field's top and foot, its middle, how much everything shrinks on a short phone */
  top = 0;
  floor = 0;
  fit = 1;
  readonly mid = { x: W / 2, y: 0 };
  private clock = 0;
  private blow = -1;
  private power = 1;
  constructor(readonly h: KitHost) {
    this.veil.tint = F.veil.color;
    this.fan = middle(rays("reelsBlue", "cream1", 1));
    this.fan.setSize(F.rays.r * 2);
    this.halos = { [-1]: middle(whiteLight(), 0, 0, S.glow), 1: middle(whiteLight(), 0, 0, S.glow) } as Record<Side, Sprite>;
    this.signs = { [-1]: this.sign(-1), 1: this.sign(1) } as Record<Side, Container>;
    this.dial.addChild(spr("rl_vs_dial"), this.digit);
    for (const s of [this.fan, this.bloom, this.flash, this.flare, ...this.hoops]) s.blendMode = "add";
    this.back.addChild(this.veil, this.fan, this.bloom);
    this.front.addChild(this.signs[-1], this.signs[1], this.dial, this.key, this.flare, ...this.hoops, this.flash);
    this.back.eventMode = "none";
    for (const c of [this.dial, this.key, this.flare, ...this.hoops, this.flash]) c.eventMode = "none";
    this.hide();
  }
  steps(): (() => void)[] {
    return [() => {
      this.title = word(words.video, "win", Q.w / Q.k, Q.k);
      this.title.visible = false;
      this.title.eventMode = "none";
      this.front.addChildAt(this.title, 0);
    }];
  }
  private sign(side: Side): Container {
    const c = new Container({ label: side < 0 ? "keep" : "sell" }), pic = side < 0 ? spr("ic_video", 0, 0, S.icon) : spr("nt_key", 0, 0, S.key);
    if (side > 0) pic.rotation = S.keyTurn;
    this.halos[side].tint = side < 0 ? N.keep : N.sell;
    c.addChild(this.halos[side], pic);
    c.eventMode = "static";
    c.cursor = "pointer";
    c.hitArea = new Rectangle(-S.hit, -S.hit, 2 * S.hit, 2 * S.hit);
    c.on("pointertap", () => this.h.choose(side < 0 ? "keep" : "sell"));
    return c;
  }
  hide(): void {
    this.back.visible = this.front.visible = false;
    for (const c of this.back.children) c.visible = false;
    for (const c of this.front.children) c.visible = false;
  }
  begin(top: number, floor: number): void {
    this.hide();
    this.top = top;
    this.floor = floor;
    this.fit = Math.min(1, (floor - top) / V.tall);
    this.mid.y = (top + floor) / 2;
    this.back.visible = this.front.visible = this.veil.visible = true;
    for (const s of [this.veil, this.flash]) {
      s.position.set(W / 2, this.mid.y);
      s.setSize(W, floor - top + 2 * reelsLook.paper.above);
    }
    this.veil.alpha = 0;
    this.blow = -1;
  }

  // ---- light ----
  dark(k: number): void {
    this.veil.alpha = k;
  }
  /** the light behind a thing, `k` 0..1 */
  light(k: number, color: number, x = this.mid.x, y = this.mid.y): void {
    this.fan.visible = this.bloom.visible = k > 0;
    if (k <= 0) return;
    const pic = part(color === N.gold || color === N.sell ? "rl_vd_burst" : "rl_vs_flare");
    if (this.bloom.texture !== pic) this.bloom.texture = pic;
    this.fan.position.set(x, y);
    this.bloom.position.set(x, y);
    this.fan.tint = color;
    this.fan.alpha = F.rays.a * k;
    this.bloom.alpha = F.back.a * k;
    this.bloom.scale.set(F.back.k * this.fit * k);
  }
  bang(x: number, y: number, power: number, color: number): void {
    this.blow = 0;
    this.power = power;
    this.flare.position.set(x, y);
    this.flash.tint = color;
    this.flare.texture = part(color === N.gold || color === N.sell ? "rl_vd_burst" : "rl_vs_flare");
    for (const s of this.hoops) {
      s.position.set(x, y);
      s.tint = color;
    }
    this.h.shake(B.shake.y * power, B.shake.s);
    haptic("big");
  }
  step(dt: number): void {
    this.clock += dt;
    this.fan.rotation = this.clock * F.rays.turn;
    this.bloom.rotation = this.clock * F.back.turn;
    if (this.blow < 0) return;
    this.blow += dt;
    const u = clamp01(this.blow / B.flash.s), f = clamp01(this.blow / B.flare.s);
    this.flash.alpha = B.flash.a * this.power * (1 - u) * (1 - u);
    this.flare.scale.set(lerp(B.flare.from, B.flare.to * this.power, outCubic(f)) * this.fit);
    this.flare.alpha = (1 - f) * (1 - f);
    this.flare.rotation = f * B.flare.turn;
    for (let i = 0; i < this.hoops.length; i++) {
      const h = this.hoops[i], r = clamp01((this.blow - i * B.hoop.lag) / B.hoop.s);
      h.scale.set(lerp(B.hoop.from, B.hoop.to * this.power, outCubic(r)) * this.fit);
      h.alpha = B.hoop.a * (1 - r);
      h.visible = r > 0 && r < 1;
    }
    this.flash.visible = u < 1;
    this.flare.visible = f < 1;
    if (u >= 1 && f >= 1 && this.blow > B.hoop.s + B.hoop.lag) this.blow = -1;
  }

  // ---- bits ----
  dust(x: number, y: number, n: number): void {
    const M = F.dust, e = this.h.flakes;
    for (let i = 0, all = scaled(n); i < all; i++) {
      const a = Math.random() * TAU, v = M.v * (0.3 + Math.random()), j = i % M.arts.length; // not-look: a share of the look's speed
      e.add({
        art: M.arts[j] as ArtName, tint: M.tints[j], x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - M.up, g: M.g, drag: M.drag, vf: lerp(M.flip, M.flipMax, Math.random()), sway: M.sway * Math.random(),
        size: lerp(M.size, M.sizeMax, Math.random()) * this.fit, life: M.life * (0.5 + Math.random() / 2), fade: M.fade,
      });
    }
  }
  smoke(x: number, y: number, n: number, spread = 1): void {
    const M = F.smoke, e = this.h.flakes;
    for (let i = 0, all = scaled(n); i < all; i++) {
      const a = ((i + Math.random()) / all) * TAU, v = M.v * spread * (0.35 + Math.random()); // not-look: a share of the look's speed
      e.add({
        art: `rl_vd_smoke${i % 4}` as ArtName, x: x + Math.cos(a) * M.r, y: y + Math.sin(a) * M.r, vx: Math.cos(a) * v, vy: Math.sin(a) * v - M.up, g: M.g, drag: M.drag, vr: (Math.random() - 0.5) * M.turn,
        size: lerp(M.size, M.sizeMax, Math.random()) * this.fit, life: M.life * (0.5 + Math.random() / 2), grow: M.grow, alpha: M.alpha, fade: M.fade, tint: M.tints[i % M.tints.length],
      });
    }
  }

  // ---- the word ----
  /** «ВИДЕО!» `s` seconds after it was called, its middle at `y`; it goes when `out` has come to 1 */
  say(s: number, y: number, out: number): void {
    const w = this.title;
    if (!w) return;
    const a = clamp01(s / Q.s);
    w.visible = a > 0 && out < 1;
    if (!w.visible) return;
    w.position.set(this.mid.x, y);
    w.alpha = clamp01(a * 3) * (1 - out);
    w.scale.set(Q.k * this.fit * lerp(Q.from, 1, outBack(a, Q.over)) * (1 + Q.breath * Math.sin(s * Q.hz)));
  }

  hush(): void {
    if (this.title) this.title.visible = false;
  }

  // ---- the clock and the signs ----
  number(n: number): void {
    const k = D.digit, h = reelsLook.digit.h * k;
    this.digit.begin();
    this.digit.put(n, 0, 0, k, k, -h, h);
    this.digit.end();
    this.digit.tint = n <= D.hotAt ? D.hotTint : N.white;
  }
  /** `come`: how far it has come up, 0..1; `beat`: 1, more on every second */
  dialAt(x: number, y: number, k: number, come: number, beat: number): void {
    this.dial.visible = come > 0;
    this.dial.position.set(x, y);
    this.dial.scale.set(k * outBack(come) * beat);
  }
  /** the sign of a side: `near`: how far the finger has led to it, `away`: to the other one */
  signAt(side: Side, x: number, y: number, come: number, near: number, away: number): void {
    const c = this.signs[side];
    c.visible = come > 0;
    c.position.set(x + side * S.sway * Math.max(0, Math.sin(this.clock * S.hz)) * (1 - near), y);
    c.scale.set(this.fit * outBack(come) * (1 + S.near * near));
    c.alpha = 1 - S.away * away;
    this.halos[side].alpha = lerp(S.low, 1, near);
  }
  noSigns(): void {
    this.signs[-1].visible = this.signs[1].visible = false;
  }

  // ---- the key ----
  /** The key `b` seconds after its birth at (x, y): it leaps out, hangs in the light, whirls up to the counter. True when it has gone in. */
  keyFly(b: number, x: number, y: number): boolean {
    const born = clamp01(b / K.bornS), fly = clamp01((b - K.hold) / K.flyS), q = fly * fly * (3 - 2 * fly); // not-look: smoothstep
    this.key.visible = born > 0 && fly < 1;
    if (born <= 0) return false;
    this.key.position.set(lerp(x, K.toX, q), lerp(y, K.toY, q) - K.arc * bell(q));
    this.key.scale.set(K.k * this.fit * outBack(born, K.over) * lerp(1, K.end, q));
    this.key.rotation = K.tilt * (1 - outCubic(born)) + K.sway * Math.sin(b * K.swayHz) * (1 - q) + K.whirl * q;
    this.light(outQuad(born) * (1 - fly), N.gold, x, y);
    if (fly > 0 && fly < 1) burst(this.h.sparks, this.key.x, this.key.y, K.trail);
    return fly >= 1;
  }
  keyIn(): void {
    burst(this.h.sparks, K.toX, K.toY, K.land);
    haptic("win");
    this.h.key();
  }
}
