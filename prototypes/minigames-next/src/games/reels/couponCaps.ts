// The two capsules of a won coupon (coupon.ts): violet glass in a gold rim, the family of «ТОЛЬКО СЕЙЧАС». The first says what the coupon is for: it slides out from behind it like a
// drawer; the second one, with a stopwatch and «24 ЧАСА», slides out from behind the first and swings on under it. Made ahead, a frame writes places and sizes.
import { Container, NineSliceSprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { couponLook } from "../../design/parts/reelsCoupon";
import { clamp01, inQuad, lerp, outBack, ring } from "../../fx/curves";
import { words } from "../../i18n/reels/ru";
import { Stopwatch } from "../../ui/pixi/stopwatch";
import { Lettering } from "./lettering";
import { part } from "./parts";

const C = couponLook.caps, D = C.watch, HALF = reelsLook.size.rl_sc_cap[1] / 2, SOFT = 1 / 40; // not-look: the longest step of a spring, s
type Look = typeof C.word | typeof C.life;

/** the picture of the capsule as wide as it is asked for: its ends keep their shape */
function glass(L: Look): NineSliceSprite {
  const s = new NineSliceSprite({ texture: part("rl_sc_cap"), leftWidth: C.end, rightWidth: C.end, topHeight: HALF, bottomHeight: HALF, anchor: 0.5 });
  s.width = L.w / L.k;
  s.scale.set(L.k);
  s.y = C.dy * L.k;
  return s;
}
function line(text: string, k: number, room: number): Lettering {
  const l = new Lettering(text.length);
  l.text(text);
  l.scale.set(Math.min(k, room / l.wide));
  return l;
}

export class Caps extends Container {
  private readonly word = new Container({ label: "couponWord" });
  private readonly life = new Container({ label: "couponLife" });
  private watch!: Stopwatch;
  private a = 0;
  private v = 0;
  private t = 0;
  constructor() {
    super({ label: "couponCaps" });
    this.addChild(this.life, this.word);
  }
  /** a small piece a step */
  steps(): (() => void)[] {
    const W = C.word, B = C.life;
    return [
      () => void this.word.addChild(glass(W), line(words.coupon, W.letters, W.room)),
      () => {
        const text = line(words.couponLives, B.letters, B.w), wide = text.wide * text.scale.x, all = D.wide + B.gap + wide;
        this.watch = new Stopwatch(D.look);
        this.watch.scale.set(D.k);
        this.watch.position.set((D.wide - all) / 2, D.dy);
        text.x = (all - wide) / 2;
        this.life.addChild(glass(B), text, this.watch);
      },
    ];
  }
  /** a blow from the coupon, or its own arrival, swings the lower one */
  kick(v: number): void {
    this.v += v;
  }
  still(): void {
    this.a = this.v = this.t = 0;
  }
  /** `t`: s since the seal has struck; `out`: s since they are called back (below 0: they stand) */
  pose(t: number, out: number, dt: number): void {
    const S = C.life.swing, d = Math.min(dt, SOFT), on = t - C.life.at - C.inS;
    this.slide(this.life, C.life, t, out);
    // the first one waits until the second is behind it
    this.slide(this.word, C.word, t, out - C.outS / 2);
    this.t += dt;
    this.v += (-this.a * S[0] - this.v * S[1]) * d;
    this.a += this.v * d;
    this.life.rotation = this.a + C.life.idle * Math.sin(this.t * C.life.hz);
    if (on < 0) return this.watch.tick(0);
    // the hand flies round, then it goes as a clock does; the watch shakes as it comes
    this.watch.tick(on < D.whirl ? (on / D.whirl) % 1 : this.t);
    this.watch.rotation = D.shake * ring(on, D.shakeHz, 1 / D.shakeS) * (1 - clamp01(on / (2 * D.shakeS)));
  }
  private slide(c: Container, L: Look, t: number, out: number): void {
    const u = clamp01((t - L.at) / C.inS), gone = inQuad(out / C.outS), k = outBack(u, C.over) * (1 - gone);
    c.visible = u > 0 && gone < 1;
    if (!c.visible) return;
    c.y = L.y - L.from * (1 - k);
    c.scale.set(lerp(C.thin, 1, Math.min(1, k)), Math.min(1, 0.6 + 0.4 * k)); // not-look: a drawer seen from above
  }
}
