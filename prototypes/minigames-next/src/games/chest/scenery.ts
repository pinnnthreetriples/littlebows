// The deck's carnival stage (owner's approved mock-up, 2026-12-14): a warm light, two swaying spotlight beams, the
// curtains, the arch with its crown and chasing bulbs, the spotlights, the plaque with the counter «1 / 5» on two chains,
// and the podium under the card with its own bulbs and light. `back` goes behind the cards, `floor` right under them.
// Time based: update(t) each frame (the bulbs' chase, the beams' sway, the podium's light), no tweens of its own.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { ease, palette } from "../../design/tokens";
import { deckLook } from "../../design/parts/deck";
import { D2R, TAU } from "../../fx/curves";
import { glow, stageBeam, fadeFoot } from "../../fx/textures";
import { tex } from "../../core/assets";
import { Frame } from "../../ui/pixi/frames";
import { pic } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";

const S = deckLook.stage, B = S.bulbs, U = deckLook.motion.unit;

interface Bulb { on: Sprite; phase: number }

export class Scenery {
  readonly back = new Container({ label: "stageBack" });
  readonly floor = new Container({ label: "stageFloor" });
  private count: Sticker;
  readonly plaque = new Container({ label: "plaque" });
  private beams: Sprite[] = [];
  private podGlow: Sprite;
  private bulbs: { list: Bulb[]; period: number }[] = [];
  private curtains: Container[] = [];
  private arch = new Container({ label: "arch" });

  /** cx: the middle of the screen; foc: the card's centre; s: the card zone's scale; low: the plaque ends above this
   *  (on a low screen its chains are drawn up under the arch) */
  constructor(cx: number, foc: { x: number; y: number }, s: number, low = Infinity) {
    const lit = new Container(), bulbOff = new Container(), bulbOn = new Container();
    // the warm light behind the card
    const g = new Sprite(glow());
    g.anchor.set(0.5);
    g.blendMode = "add";
    g.tint = palette[S.glow.tint];
    g.width = S.glow.w;
    g.height = S.glow.h;
    g.alpha = S.glow.alpha;
    g.position.set(foc.x, foc.y + S.glow.dy * s);
    // the spots and their beams (the beam starts at the lens)
    const spots: Sprite[] = [];
    for (const side of [-1, 1]) {
      const sp = pic("sc_spot", S.spot.w, 0, 0);
      sp.scale.x *= -side;
      sp.position.set(cx + (side < 0 ? S.spot.x : -S.spot.x), S.spot.y);
      spots.push(sp);
      const bm = new Sprite(stageBeam());
      bm.anchor.set(0.5, 0);
      bm.blendMode = "add";
      bm.width = S.beam.w;
      bm.height = S.beam.h;
      bm.alpha = S.beam.alpha;
      bm.position.set(cx + side * (-S.spot.x - S.spot.w * S.spot.lens.x), S.spot.y + sp.height * S.spot.lens.y);
      this.beams.push(bm);
      lit.addChild(bm);
    }
    // the curtains
    for (const side of [-1, 1]) {
      // its foot goes into the dark instead of ending on a straight line
      const c = new Container({ label: "curtain" });
      const cloth = pic("sc_curtain", S.curtain.w, 0, 0);
      cloth.scale.x *= -side;
      const foot = new Sprite(fadeFoot());
      foot.anchor.set(0.5, 0);
      foot.width = S.curtain.w * 2;
      foot.height = cloth.height;
      cloth.mask = foot;
      c.addChild(cloth, foot);
      c.position.set(cx + (side < 0 ? S.curtain.x : -S.curtain.x), S.curtain.y);
      this.curtains.push(c);
    }
    // the arch: two mirrored halves meeting in the middle, the crown over the seam, bulbs in its sockets
    const halfH = (S.arch.w * tex("sc_arch").height) / tex("sc_arch").width;
    const archBulbs: Bulb[] = [];
    for (const side of [-1, 1]) {
      const a = pic("sc_arch", S.arch.w, 1, 0);
      a.scale.x *= -side;
      a.position.set(cx, S.arch.y);
      this.arch.addChild(a);
      for (const [x, y, sz] of S.sockets.arch) {
        const px = cx + side * (1 - x) * S.arch.w;
        archBulbs.push(this.bulb(bulbOff, bulbOn, px, S.arch.y + y * halfH, sz * S.arch.w, px));
      }
    }
    const crown = pic("sc_crown", S.crown.w, 0.5, 0);
    crown.position.set(cx, S.crown.y);
    this.arch.addChild(crown);
    // the plaque on its chains
    for (const side of [-1, 1]) {
      const ch = pic("sc_chain", S.chain.w, 0.5, 0);
      ch.position.set(cx + side * S.chain.dx, S.chain.y);
      this.plaque.addChild(ch);
    }
    const P = S.plaque, pl = new Frame("bt_pill", P.w, P.h, P.h / 2);
    pl.position.set(cx - P.w / 2, P.y);
    this.count = new Sticker({ text: " ", style: "gold", tone: { size: P.text, sw: P.sw, depth: P.depth }, fit: P.fit, letters: false });
    this.count.position.set(cx, P.y + P.h / 2);
    this.plaque.addChild(pl, this.count);
    this.plaque.pivot.set(cx, P.y + P.h / 2);
    this.plaque.position.set(cx, Math.min(P.y, low - P.h) + P.h / 2);
    this.back.addChild(g, lit, ...this.curtains, this.arch, ...spots, this.plaque, bulbOff, bulbOn);
    // the podium, its light and bulbs
    const pod = pic("sc_podium", S.podium.w * s);
    pod.position.set(foc.x, foc.y + S.podium.dy * s);
    this.podGlow = new Sprite(glow());
    this.podGlow.anchor.set(0.5);
    this.podGlow.blendMode = "add";
    this.podGlow.tint = palette.gold3;
    this.podGlow.width = S.podGlow.w * s;
    this.podGlow.height = S.podGlow.h * s;
    this.podGlow.position.set(foc.x, foc.y + S.podGlow.dy * s);
    const podOff = new Container(), podOn = new Container(), podBulbs: Bulb[] = [];
    const pw = pod.width, ph = pod.height, x0 = pod.x - pw / 2, y0 = pod.y - ph / 2;
    for (const [x, y, sz] of S.sockets.podium) podBulbs.push(this.bulb(podOff, podOn, x0 + x * pw, y0 + y * ph, sz * pw, x0 + x * pw));
    this.floor.addChild(this.podGlow, pod, podOff, podOn);
    this.bulbs.push({ list: archBulbs, period: B.arch.period }, { list: podBulbs, period: B.podium.period });
    // the chase runs from the left: each bulb's turn by its place
    const order = (l: Bulb[], step: number, period: number) => [...l].sort((a, b) => a.phase - b.phase).forEach((b, i) => (b.phase = (i * step) % period));
    order(archBulbs, B.arch.step, B.arch.period);
    order(podBulbs, B.podium.step, B.podium.period);
    this.back.alpha = this.floor.alpha = 0;
  }

  /** a bulb at (x, y), socket size d; `key` orders the chase */
  private bulb(off: Container, on: Container, x: number, y: number, d: number, key: number): Bulb {
    const size = Math.max(B.min, d * B.k);
    const o = pic("bt_off", size);
    o.position.set(x, y);
    off.addChild(o);
    const l = pic("bt_on", size * B.onK);
    l.blendMode = "add";
    l.position.set(x, y);
    on.addChild(l);
    return { on: l, phase: key };
  }

  /** the counter on the plaque; `bump`: it swings in */
  setCount(text: string, bump = false): void {
    if (this.count.text === text) return;
    this.count.text = text;
    if (bump) gsap.fromTo(this.plaque.scale, { x: S.plaque.bump, y: S.plaque.bump }, { ...U, duration: deckLook.motion.advance.duration, ease: ease.spring });
  }

  /** the stage comes in: everything fades in, the curtains slide in, the arch drops */
  show(t: number): void {
    gsap.to([this.back, this.floor], { alpha: 1, duration: t, ease: ease.out });
    this.curtains.forEach((c, i) => gsap.from(c, { x: c.x + (i ? S.show.curtainDx : -S.show.curtainDx), duration: t * 2, ease: ease.out }));
    gsap.from(this.arch, { y: -S.show.archDy, duration: t * 2, ease: ease.out });
    gsap.from(this.plaque, { y: this.plaque.y - S.show.archDy, duration: t * 2, ease: ease.pop });
  }

  update(t: number): void {
    const W = S.beam;
    this.beams.forEach((b, i) => {
      const side = i ? 1 : -1, per = i ? W.periodR : W.periodL;
      b.rotation = side * (W.rot + W.sway * Math.sin((t / per) * TAU * 0.5)) * D2R;
    });
    const P = S.podGlow;
    this.podGlow.alpha = P.alpha * (P.low + (1 - P.low) * (0.5 + 0.5 * Math.cos((t / P.period) * TAU * 0.5)));
    for (const g of this.bulbs) {
      for (const b of g.list) {
        const u = (((t - b.phase) % g.period) + g.period) % g.period;
        b.on.alpha = u < B.flare ? B.idle + (1 - B.idle) * Math.sin((Math.PI * u) / B.flare) : B.idle;
      }
    }
  }
}
