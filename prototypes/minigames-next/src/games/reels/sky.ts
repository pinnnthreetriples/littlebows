// The theatre over the arch: dark lambrequins and balconies from the screen's top down to where the arch hides them, whatever Telegram leaves
// there. One half of a painting and its mirror, over it the same cloth lit, as much as the arch's lamps shine. Placed once a layout.
import { Container, type Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { topLook as T, topSize } from "../../design/parts/reelsTop";
import { bell, clamp01, lerp, mixTint, TAU } from "../../fx/curves";
import { scaled } from "../../fx/particles";
import { spr } from "./parts";

const W = reelsLook.stage.w, HALF = topSize.rl_sky[0], TALL = topSize.rl_sky[1];
interface Speck { s: Sprite; x: number; at: number; rise: number; phase: number }
/** a half of the painting: how it is turned, on which side it is, whether it goes on past the first two */
interface Half { dark: Sprite; lit: Sprite; way: number; side: number; far: boolean }

export class Sky {
  readonly body = new Container({ label: "sky" });
  /** with the other lights */
  readonly dust = new Container({ label: "skyDust" });
  private readonly halves: Half[];
  private readonly specks: Speck[];
  private readonly glow = new Float32Array(2);
  private over = 0;
  private wide: number = W;
  private clock = 0;
  /** the discount's honey light on it: 0..1 now, and where it goes */
  private honey = 0;
  warm = 0;
  /** `lamps`: the arch's, from its left end to its right one */
  constructor(private readonly lamps: readonly Sprite[]) {
    const half = (side: number, far: boolean): Half => {
      const dark = spr("rl_sky"), lit = spr("rl_sky_lit");
      dark.anchor.set(far ? 0 : 1, 0);
      lit.anchor.copyFrom(dark.anchor);
      return { dark, lit, way: far ? side : -side, side, far };
    };
    this.halves = [half(-1, true), half(1, true), half(-1, false), half(1, false)]; // not-look: left and right
    this.body.addChild(...this.halves.map((h) => h.dark), ...this.halves.map((h) => h.lit));
    const D = T.dust;
    this.specks = Array.from({ length: scaled(D.n) }, () => {
      const s = spr("rl_glow", 0, 0, lerp(D.sizeMin, D.sizeMax, Math.random()));
      s.tint = D.tint;
      s.blendMode = "add";
      return { s, x: Math.random() - 0.5, at: Math.random(), rise: 1 / lerp(D.sMin, D.sMax, Math.random()), phase: Math.random() * TAU };
    });
    this.dust.addChild(...this.specks.map((m) => m.s));
    this.body.eventMode = this.dust.eventMode = "none";
  }
  /** `over`: how much of the screen lies over the arch's crest; `wide`: its width; units */
  place(over: number, wide: number): void {
    const k = Math.min(Math.max((wide + T.spare) / W, 1 + T.spare / W), T.most), up = Math.max(k * lerp(T.low.tall, 1, clamp01(over / T.low.room)), (over + T.foot) / TALL);
    const top = T.foot - TALL * up, past = wide > W * k;
    this.over = over;
    this.wide = wide;
    for (const h of this.halves) {
      const x = W / 2 + h.side * (h.far ? HALF * k - T.seam : -T.seam);
      h.dark.visible = h.lit.visible = past || !h.far;
      h.dark.position.set(x, top);
      h.lit.position.set(x, top + T.lit * up);
      h.dark.scale.set(h.way * k, up);
      h.lit.scale.copyFrom(h.dark.scale);
    }
  }
  /** every frame, after the lamps */
  step(dt: number): void {
    const L = T.light, n = this.lamps.length / 2;
    this.clock += dt;
    for (let side = 0; side < 2; side++) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += this.lamps[side * n + i].alpha;
      const to = L.rest + L.lamps * (sum / n) ** L.power, at = this.glow[side];
      this.glow[side] = at + (to - at) * (1 - Math.exp(-dt * (to > at ? L.up : L.down)));
    }
    for (let i = 0; i < this.halves.length; i++) {
      const h = this.halves[i];
      h.lit.alpha = clamp01(this.glow[h.side > 0 ? 1 : 0] + L.breath * Math.sin(this.clock * L.breathHz * TAU * 0.5 + h.side * L.apart)); // not-look: half a turn
    }
    if (this.honey !== this.warm) {
      const d = dt / T.honey.s;
      this.honey += Math.max(-d, Math.min(d, this.warm - this.honey));
      this.body.tint = mixTint(0xffffff, T.honey.tint, this.honey); // not-look: no tint
    }
    this.float(dt);
  }
  private float(dt: number): void {
    const D = T.dust;
    for (let i = 0; i < this.specks.length; i++) {
      const m = this.specks[i];
      m.at = (m.at + dt * m.rise) % 1;
      m.s.position.set(W / 2 + m.x * this.wide + D.drift * Math.sin(this.clock * D.driftHz + m.phase), lerp(D.under, -this.over, m.at));
      m.s.alpha = D.a * bell(m.at) * (0.5 + 0.5 * Math.sin(this.clock * D.blink + m.phase));
    }
  }
}
