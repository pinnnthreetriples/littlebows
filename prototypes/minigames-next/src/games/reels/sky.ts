// The theatre over the arch: dark lambrequins and balconies from the screen's top down to where the arch hides them, whatever Telegram leaves
// there. One half of a painting and its mirror, over it the same cloth lit, as much as the arch's lamps shine. Placed once a layout.
// On a wide screen the same painting hangs lower and larger round the whole theatre (`wings`, under everything), and the piece of it that lies
// over the reels is cut out of it, so that the two are one picture.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { topLook as T, topSize } from "../../design/parts/reelsTop";
import { bell, clamp01, lerp, mixTint, TAU } from "../../fx/curves";
import { scaled } from "../../fx/particles";
import { bake, down, middle, part, spr } from "./parts";

const W = reelsLook.stage.w, HALF = topSize.rl_sky[0], TALL = topSize.rl_sky[1];
interface Speck { s: Sprite; x: number; at: number; rise: number; phase: number }
/** a half of the painting: how it is turned, on which side it is, how many lie between it and the middle */
interface Half { dark: Sprite; lit: Sprite; way: number; side: number; n: number }

export class Sky {
  readonly body = new Container({ label: "sky" });
  /** with the other lights */
  readonly dust = new Container({ label: "skyDust" });
  /** beside the reels of a wide screen: it lies under everything (stage.ts) */
  readonly wings = new Container({ label: "skyWings" });
  private readonly sides: { s: Sprite; side: number; n: number }[] = [];
  private readonly hem = this.fade();
  /** what of the painting lies over the reels then */
  private cut: Texture | null = null;
  private readonly halves: Half[] = [];
  /** beside the arch of a wide screen it sinks into the page's colour */
  private readonly edge = this.fade();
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
    // each is the mirror of the one before it
    const half = (side: number, n: number): Half => {
      const dark = spr("rl_sky"), lit = spr("rl_sky_lit"), odd = n % 2; // not-look: every other one
      dark.anchor.set(1 - odd, 0);
      lit.anchor.copyFrom(dark.anchor);
      return { dark, lit, way: odd ? side : -side, side, n };
    };
    for (let n = T.pairs - 1; n >= 0; n--) this.halves.push(half(-1, n), half(1, n));
    for (let n = T.beside.pairs - 1; n >= 0; n--) for (const side of [-1, 1]) {
      const s = spr("rl_sky");
      s.anchor.set(1 - (n % 2), 0); // not-look: every other one
      this.sides.push({ s, side, n });
    }
    this.wings.addChild(...this.sides.map((w) => w.s), this.hem);
    this.wings.visible = false;
    this.body.addChild(...this.halves.map((h) => h.dark), ...this.halves.map((h) => h.lit), this.edge);
    const D = T.dust;
    this.specks = Array.from({ length: scaled(D.n) }, () => {
      const s = spr("rl_glow", 0, 0, lerp(D.sizeMin, D.sizeMax, Math.random()));
      s.tint = D.tint;
      s.blendMode = "add";
      return { s, x: Math.random() - 0.5, at: Math.random(), rise: 1 / lerp(D.sMin, D.sMax, Math.random()), phase: Math.random() * TAU };
    });
    this.dust.addChild(...this.specks.map((m) => m.s));
    this.body.eventMode = this.dust.eventMode = this.wings.eventMode = "none";
  }
  private fade(): Sprite {
    const s = middle(bake("rl:skyEdge", 4, T.edge, (c) => {
      c.fillStyle = down(c, 0, T.edge, T.edgeStops);
      c.fillRect(0, 0, 4, T.edge); // not-look: a strip to be stretched
    }, 1), W / 2, T.foot); // not-look: units left off the picture's clear edge
    s.anchor.set(0.5, 1);
    s.tint = reelsLook.stage.back;
    return s;
  }
  /** `over`: how much of the screen lies over the arch's crest; `wide`: its width; units */
  place(over: number, wide: number): void {
    if ((this.wings.visible = wide > W * T.most)) return this.round(over, wide);
    const k = Math.min(Math.max((wide + T.spare) / W, 1 + T.spare / W), T.most), up = Math.max(k * lerp(T.low.tall, 1, clamp01(over / T.low.room)), (over + T.foot) / TALL);
    const top = T.foot - TALL * up;
    this.over = over;
    this.wide = wide;
    this.edge.visible = wide > W + T.spare;
    this.edge.width = wide + T.spare;
    for (const h of this.halves) {
      const x = W / 2 + h.side * (h.n * HALF * k - T.seam);
      h.dark.visible = h.lit.visible = wide > W * k * h.n;
      h.dark.texture = part("rl_sky");
      h.dark.position.set(x, top);
      h.lit.position.set(x, top + T.lit * up);
      h.dark.scale.set(h.way * k, up);
      h.lit.scale.copyFrom(h.dark.scale);
    }
  }
  /** the painting round the whole theatre; the lit cloth stays dark: nothing beside the reels moves */
  private round(over: number, wide: number): void {
    const B = T.beside, top = -over, [w, h] = [(W / 2 + B.lap) / (HALF * B.k), (T.foot - top) / (TALL * B.up)];
    this.over = over;
    this.wide = wide;
    this.edge.visible = false;
    for (const { s, side, n } of this.sides) {
      s.position.set(W / 2 + side * (n * (HALF * B.k - B.lap) - T.seam), top);
      s.scale.set((n % 2 ? side : -side) * B.k, B.up); // not-look: every other one is a mirror
    }
    this.hem.y = top + TALL * B.up;
    this.hem.setSize(wide + T.spare, B.hem);
    this.cut?.destroy();
    const t = part("rl_sky"), f = t.frame;
    this.cut = new Texture({ source: t.source, frame: new Rectangle(f.x + f.width * (1 - w), f.y, f.width * w, f.height * h), orig: new Rectangle(0, 0, HALF * w, TALL * h) });
    for (const i of this.halves) {
      i.lit.visible = false;
      i.dark.visible = !i.n;
      if (i.n) continue;
      i.dark.texture = this.cut;
      i.dark.position.set(W / 2 - i.side * T.seam, top);
      i.dark.scale.set(i.way * B.k, B.up);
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
      this.wings.tint = this.body.tint = mixTint(0xffffff, T.honey.tint, this.honey); // not-look: no tint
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
