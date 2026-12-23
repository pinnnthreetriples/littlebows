// The turbo button (owner 2026-12-17: rich and alive). Its own gold frame whose left end is a round reactor with the
// lightning bolt; every part is a layer that moves by itself: 22 bulbs (lights run round them, and they fill up with the
// charge), ten rubies round the reactor, the ruby star, the bolt rocking in its disc with arcs snapping off it, the
// glitter charge in the long glass with its bright front, sparkles and arcs, a band of light over the glass, the glow
// under it all. It breathes at rest, squashes and bounces on every tap, swells on the last tap before the turbo, and
// bursts when the charge is full (`explode`).
import gsap from "gsap";
import { Container, Graphics, Sprite, Texture, type TextureSource } from "pixi.js";
import { tex } from "../../core/assets";
import { palette } from "../../design/tokens";
import { turboLook } from "../../design/parts/turbo";
import { uiLook } from "../../design/parts/ui";
import { smooth } from "../../ui/pixi/smooth";
import { Sticker, type StickerOpts } from "../../ui/pixi/sticker";
import { repaint } from "../../fx/repaint";
import { glow as glowTex } from "../../fx/textures";
import { settings } from "../../core/quality";
import type { ArtName } from "../../design/art";

const B = turboLook.button, NB = turboLook.night.button;
/** colour a → b by u (0..1), channel by channel */
const mix = (a: number, b: number, u: number): number => {
  let out = 0;
  for (const sh of [16, 16 / 2, 0]) out |= Math.round(((a >> sh) & 255) * (1 - u) + ((b >> sh) & 255) * u) << sh;
  return out;
};
const rnd = (r: readonly [number, number]): number => r[0] + Math.random() * (r[1] - r[0]);
const MIN = uiLook.lampButton.minAlpha;

/** the button's frame, drawn once at its size with its soft shadow */
export const turboFrame = (w: number): Texture => smooth(B.frame, w, (w * B.ratio.h) / B.ratio.w, { end: 0, shadow: B.shadow });

/** what the button shows: the charge (0..1) and its stage */
export interface TurboShow { energy: number; stage: number }

/** a light that is added over the picture: the part's own bright picture and its halo */
interface Light { s: Sprite; halo: Sprite }
/** an electric arc: hidden for `wait` s, then shown for `life` s */
interface Arc { s: Sprite; wait: number; life: number }

export class TurboButton extends Container {
  readonly w: number;
  readonly h: number;
  /** the inner part the taps squash (the glow under it stays) */
  private body = new Container({ label: "turboBody" });
  private glowS = new Sprite(glowTex());
  private frame: Sprite;
  private glass: Sprite;
  private fill: Sprite;
  private fillTex: Texture;
  private fillW: number;
  private front: Sprite;
  private back = new Sprite(glowTex());
  private flash: Sprite;
  private sheen = new Sprite(glowTex());
  private core = new Container({ label: "turboCore" });
  private disc: Sprite;
  private bolt: Sprite;
  private boltGlow = new Sprite(glowTex());
  private coreArcs: Arc[] = [];
  private chargeArcs: Arc[] = [];
  private bulbs: Light[] = [];
  private rubies: Light[] = [];
  private gem: Sprite;
  private glint: Sprite;
  private sparkles: { s: Sprite; x: number; y: number; vx: number; vy: number; ph: number }[] = [];
  /** tweened: squash (sx, sy, y), the bolt's pulse, the glass flash, the lamps' flash, the glow boost, the shown charge,
   *  how dark the empty glass is */
  readonly k = { sx: 1, sy: 1, y: 0, bolt: 1, flash: 0, lamps: 0, boost: 0, shown: 0, gs: 1, front: 0, dark: 0 };
  private dim = false;
  private well: { x: number; y: number; w: number; h: number };
  private frontH = 0;
  /** a tap has come in this spin: the empty glass is dark */
  private charging = false;
  /** the button has burst (`explode`): it is gone, with its word, till the next spin's `reset` */
  private gone = false;
  private words = new Map<string, Sticker>();
  private shownWord: Sticker;
  private wordOpts: Omit<StickerOpts, "text">;

  /** `night`: the secret room's button, sapphire glass and a turquoise charge (turboLook.night.button) */
  constructor(text: string, w: number, private night = false) {
    super({ label: "turboButton" });
    this.w = w;
    const h = (this.h = (w * B.ratio.h) / B.ratio.w);
    const art = (name: ArtName): Texture => (night ? repaint(name) : tex(name));
    const sprite = (t: Texture, x: number, y: number, sw: number, add = false): Sprite => {
      const s = new Sprite(t);
      s.anchor.set(0.5);
      s.position.set(w * x, h * y);
      s.scale.set((w * sw) / t.width);
      if (add) s.blendMode = "add";
      return s;
    };
    // the glow under the whole button
    this.glowS.anchor.set(0.5);
    this.glowS.blendMode = "add";
    this.glowS.width = w * B.glow.w;
    this.glowS.height = h * B.glow.h;
    // the long glass
    const P = B.pane;
    const pane = (t: Texture): Sprite => {
      const s = new Sprite(t);
      s.position.set(w * P.x, h * P.y);
      s.setSize(w * P.w, h * P.h);
      return s;
    };
    const glassT = night ? repaint(B.glass, turboLook.night.pane) : tex(B.glass);
    this.glass = pane(glassT);
    this.flash = pane(glassT);
    this.flash.blendMode = "add";
    this.flash.alpha = 0;
    // what is inside it, cut to its shape
    const W = (this.well = { x: w * B.well.x, y: h * B.well.y, w: w * B.well.w, h: h * B.well.h });
    const inside = new Container({ label: "turboInside" });
    const cut = new Graphics().roundRect(W.x, W.y, W.w, W.h, W.h / 2).fill({ color: palette.white });
    inside.mask = cut;
    // the charge: its own texture of the picture whose frame is cut to the energy each frame (never squeezed)
    const base = night ? repaint(B.fill.art, turboLook.night.glitter) : tex(B.fill.art);
    this.fillTex = new Texture({ source: base.source, frame: base.frame.clone(), dynamic: true });
    this.fillW = base.frame.width;
    this.fill = new Sprite(this.fillTex);
    this.fill.tint = palette[night ? NB.fill : B.fill.color];
    this.fill.position.set(W.x, W.y);
    this.fill.scale.set(W.w / base.frame.width, W.h / base.frame.height);
    const midY = W.y + W.h / 2;
    this.front = new Sprite(tex(B.fill.frontArt));
    this.front.anchor.set(0.5);
    this.front.tint = palette[night ? NB.front : "white"];
    this.front.width = w * B.fill.frontW;
    this.front.height = this.frontH = W.h * B.fill.frontH;
    this.front.y = midY;
    const arc = (i: number, host: Container): Arc => {
      const s = new Sprite(tex(B.arcs.art[i % B.arcs.art.length]));
      s.blendMode = "add";
      s.tint = palette[night ? NB.arc : B.arcs.tint];
      s.visible = false;
      host.addChild(s);
      return { s, wait: Math.random(), life: 0 };
    };
    inside.addChild(this.fill);
    for (let i = 0; i < B.arcs.charge.n; i++) {
      const a = arc(i, inside);
      a.s.anchor.set(0, 0.5);
      a.s.y = midY;
      this.chargeArcs.push(a);
    }
    // sparkles in the charge
    for (let i = 0; i < B.sparkles.max; i++) {
      const s = new Sprite(tex("fx_glint"));
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.visible = false;
      inside.addChild(s);
      this.sparkles.push({ s, x: Math.random(), y: Math.random(), vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5), ph: Math.random() * Math.PI * 2 });
    }
    const SH = B.sheen;
    this.sheen.anchor.set(0.5);
    this.sheen.blendMode = "add";
    this.sheen.setSize(w * SH.w, W.h * SH.h);
    this.sheen.rotation = SH.tilt;
    this.sheen.y = midY;
    const WB = B.word.back;
    this.back.anchor.set(0.5);
    this.back.tint = palette[night ? WB.night : WB.color];
    this.back.setSize(W.w * WB.w, W.h * WB.h);
    this.back.position.set(w * B.word.x, h * B.word.y);
    inside.addChild(this.back, this.front, this.sheen);
    // the reactor under the frame's ring: the disc, the arcs, the bolt
    const C = B.core, size = w * C.size;
    this.disc = new Sprite(art(C.art));
    this.disc.anchor.set(0.5);
    this.disc.setSize(size);
    this.boltGlow.anchor.set(0.5);
    this.boltGlow.blendMode = "add";
    this.boltGlow.tint = palette[night ? NB.arc : B.fill.tint];
    this.boltGlow.setSize(size * C.glowK);
    this.core.addChild(this.disc, this.boltGlow);
    for (let i = 0; i < B.arcs.core.n; i++) {
      const a = arc(i + 1, this.core);
      a.s.anchor.set(0, 0.5);
      a.s.setSize(size * B.arcs.core.len, size * B.arcs.core.h);
      this.coreArcs.push(a);
    }
    this.bolt = new Sprite(tex(C.bolt));
    this.bolt.anchor.set(0.5);
    this.core.addChild(this.bolt);
    this.core.position.set(w * C.x, h * C.y);
    this.frame = new Sprite(turboFrame(w));
    this.frame.anchor.set(0.5);
    // its lights
    const lights = new Container({ label: "turboLights" });
    const light = (o: { art: ArtName; size: number; halo: number }, at: readonly [number, number], color: number, add: boolean): Light => {
      const s = sprite(art(o.art), at[0], at[1], o.size, add);
      const halo = sprite(glowTex(), at[0], at[1], o.halo, true);
      halo.tint = color;
      return { s, halo };
    };
    const BU = B.bulbs, RU = B.rubies, G = B.gem;
    this.bulbs = BU.at.map((p) => light({ ...BU, art: BU.art }, p, palette[BU.haloTint], false));
    this.rubies = RU.at.map((p) => light(RU, p, palette[night ? NB.ruby : RU.tint], true));
    this.gem = sprite(art(G.art), G.x, G.y, G.size, true);
    this.glint = sprite(tex("fx_glint"), G.x, G.y, G.glint.size, true);
    this.glint.tint = palette[G.glint.tint];
    // at night the frame's own rubies are covered by sapphires; the lights are added over them
    if (night) lights.addChild(...RU.at.map((p) => sprite(art(RU.art), p[0], p[1], RU.size)), sprite(art(G.art), G.x, G.y, G.size));
    lights.addChild(...this.bulbs.map((l) => l.s), ...this.rubies.map((l) => l.s), this.gem, ...this.bulbs.map((l) => l.halo), ...this.rubies.map((l) => l.halo), this.glint);
    // the word
    this.wordOpts = { role: night ? NB.role : "big", fit: w * B.word.fit, letters: true, hot: true, own: true } as const;
    this.shownWord = new Sticker({ ...this.wordOpts, text });
    this.shownWord.position.set(w * B.word.x, h * B.word.y);
    this.words.set(text, this.shownWord);
    const shine = pane(tex(B.shine));
    shine.blendMode = "add";
    this.body.addChild(this.glass, inside, cut, shine, this.flash, this.core, this.frame, lights, this.shownWord);
    this.addChild(this.glowS, this.body);
  }

  get word(): Sticker {
    return this.shownWord;
  }

  /** Shows `text` as its word. Each word is drawn once on its own canvas and kept (`prepare` draws one ahead), so a
   *  change of word in play only swaps two prepared labels. */
  say(text: string): Sticker {
    const cur = this.shownWord, next = this.prepare(text);
    if (next === cur) return cur;
    gsap.killTweensOf(cur);
    cur.visible = false;
    next.visible = true;
    next.y = this.h * B.word.y;
    this.shownWord = next;
    return next;
  }
  prepare(text: string): Sticker {
    let s = this.words.get(text);
    if (!s) {
      s = new Sticker({ ...this.wordOpts, text });
      s.visible = false;
      s.position.set(this.w * B.word.x, this.h * B.word.y);
      this.body.addChild(s);
      this.words.set(text, s);
    }
    return s;
  }
  /** the canvases of its words (to take them off the GPU while the button is away) */
  get wordSources(): TextureSource[] {
    return [...this.words.values()].map((s) => s.gpuSource).filter((s) => s !== null);
  }

  /** «УДАЧИ!»: a dim button, no charge */
  setOff(on: boolean): void {
    this.dim = on;
    for (const s of [this.frame, this.disc, this.bolt]) s.tint = on ? palette[B.off.tint] : palette.white;
  }

  /** a new spin: whole again, the glass bright */
  reset(): void {
    this.charging = false;
    this.gone = false;
    this.body.visible = true;
    this.glowS.visible = true;
    this.k.sx = this.k.sy = 1;
    this.k.y = this.k.flash = this.k.lamps = this.k.boost = 0;
    gsap.to(this.k, { dark: 0, ...B.fill.darken, overwrite: "auto" });
  }

  /** a tap at this stage: squash, bounce over, the bolt jumps, the glass and the lamps flash; from the first one on the empty glass is dark */
  tap(): void {
    const T = B.tap, k = this.k;
    gsap.timeline({ overwrite: true })
      .to(k, { sx: T.squash.sx, sy: T.squash.sy, y: T.squash.y, duration: T.squash.duration, ease: T.squash.ease })
      .to(k, { sx: T.over.k, sy: T.over.k, y: 0, duration: T.over.duration, ease: T.over.ease })
      .to(k, { sx: 1, sy: 1, duration: T.back.duration, ease: T.back.ease });
    gsap.timeline()
      .to(k, { bolt: T.bolt.k, duration: T.bolt.duration, ease: T.bolt.ease })
      .to(k, { bolt: 1, duration: T.bolt.back, ease: T.back.ease });
    gsap.fromTo(k, { flash: T.flash.alpha, lamps: T.lamps }, { flash: 0, lamps: 0, duration: T.flash.out, delay: T.flash.duration });
    if (!this.charging || k.dark < 1) {
      this.charging = true;
      gsap.to(k, { dark: 1, ...B.fill.darken });
    }
    // an arc snaps off the bolt at once
    if (this.coreArcs[0]) this.coreArcs[0].wait = 0;
  }

  /** the last tap before the turbo: the button swells, the bolt shrinks white-hot */
  almost(): void {
    const A = B.almost;
    gsap.to(this.k, { sx: A.k, sy: A.k, bolt: A.boltK, boost: 1, duration: A.duration, overwrite: true });
  }

  /** THE BURST at the 18th tap: the button squashes, swells in two or three frames and is gone with its word (`onBlast`
   *  runs at that moment: the scene throws the flash, the rings and the shards from its face). */
  explode(onBlast: () => void): void {
    const X = B.burst, k = this.k;
    gsap.timeline({ overwrite: true })
      .to(k, { sx: X.squash.sx, sy: X.squash.sy, y: X.squash.y, bolt: B.almost.boltK, duration: X.squash.duration, ease: X.squash.ease })
      .to(k, { sx: X.swell.sx, sy: X.swell.sy, y: X.swell.y, flash: X.swell.flash, lamps: X.swell.flash, boost: 1, duration: X.swell.duration, ease: X.swell.ease })
      .call(() => {
        this.gone = true;
        this.body.visible = false;
        this.glowS.visible = false;
        onBlast();
      });
  }

  /** the button's face on the screen (where the blast comes from) */
  faceBounds(): { x: number; y: number; w: number; h: number } {
    const a = this.body.toGlobal({ x: -this.w / 2, y: -this.h / 2 }), b = this.body.toGlobal({ x: this.w / 2, y: this.h / 2 });
    return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  }

  /** an energy orb landed in the charge: the front flares, the button gulps */
  gulp(): void {
    const G = B.gulp, k = this.k;
    gsap.timeline().to(k, { gs: G.k, duration: G.duration }).to(k, { gs: 1, duration: G.back });
    gsap.fromTo(k, { front: 1 }, { front: 0, duration: G.back + G.duration });
  }

  /** where the charge ends now, on the screen (the orbs fly there) */
  frontAt(): { x: number; y: number } {
    const p = this.front.getGlobalPosition();
    return { x: p.x, y: p.y };
  }

  /** the bolt's place on the screen (the energy flies from there into the wheel) */
  boltAt(): { x: number; y: number } {
    const p = this.core.getGlobalPosition();
    return { x: p.x, y: p.y };
  }

  /** The arcs of one place: each waits, then snaps on for a moment in a new shape. `on` says whether one may come. */
  private stepArcs(arcs: Arc[], d: number, st: number, A: { gap: readonly (readonly [number, number])[]; life: readonly [number, number]; alpha: number }, on: boolean, place: (s: Sprite) => void): void {
    for (const a of arcs) {
      if (a.s.visible) {
        a.life -= d;
        a.s.alpha = on ? A.alpha * (0.5 + Math.random() * 0.5) : 0;
        if (a.life <= 0 || !on) a.s.visible = false;
        continue;
      }
      a.wait -= d;
      if (a.wait > 0 || !on) continue;
      a.wait = rnd(A.gap[st]);
      a.life = rnd(A.life);
      a.s.texture = tex(B.arcs.art[Math.floor(Math.random() * B.arcs.art.length)]);
      a.s.alpha = A.alpha;
      a.s.visible = true;
      place(a.s);
    }
  }

  /** the bulbs, the rubies and the star: `share` of the charge, `st` its stage */
  private stepLights(t: number, share: number, st: number): void {
    const k = this.k, BU = B.bulbs, RU = B.rubies, n = BU.at.length, half = n / 2;
    for (let i = 0; i < n; i++) {
      // the running lights: the head bright, a tail behind it
      const R = BU.run, u = (((t / R.period) * 1 - (i / n)) * R.n % 1 + 1) % 1;
      let a = Math.max(R.low, 1 - u / R.tail) ** 2;
      // the charge switches them on from the reactor to the star, the top and the bottom rail together
      const rank = ((i < half ? i : n - 1 - i) + 0.5) / half;
      if (share > 0) {
        a *= R.charging;
        if (rank <= share) a = BU.lit.base + BU.lit.amp * Math.sin(t * BU.lit.speed + i);
      }
      if (st >= 2 && !this.dim) a = Math.max(BU.last.low, 0.5 + 0.5 * Math.sin((t * BU.last.hz + (i % 2) / 2) * Math.PI * 2));
      a = this.dim ? B.off.lamp : Math.min(1, Math.max(a, k.lamps, k.boost));
      const l = this.bulbs[i];
      l.s.alpha = a;
      l.halo.alpha = a * BU.haloAlpha;
      l.halo.visible = l.halo.alpha > MIN;
    }
    const m = RU.at.length;
    for (let i = 0; i < m; i++) {
      const c = 0.5 + 0.5 * Math.cos((t / RU.periods[st] - i / m) * Math.PI * 2);
      const a = this.dim ? 0 : Math.min(1, Math.max(RU.low, c ** RU.sharp, k.lamps, k.boost)), l = this.rubies[i];
      l.s.alpha = a;
      l.halo.alpha = a * RU.haloAlpha;
      l.s.visible = l.halo.visible = a > MIN;
    }
    const G = B.gem, Q = G.glint;
    this.gem.alpha = this.dim ? 0 : Math.max(G.alpha * (0.5 + 0.5 * Math.sin((t / G.period) * Math.PI * 2)), k.lamps, k.boost);
    const q = ((t / Q.period - Q.at) % 1 + 1) % 1, gk = q < Q.span && !this.dim ? Math.sin((Math.PI * q) / Q.span) : 0;
    this.glint.visible = gk > MIN;
    this.glint.alpha = gk;
    this.glint.scale.set((gk * this.w * Q.size) / this.glint.texture.width);
    this.glint.rotation = (Q.turn * q) / Q.span;
  }

  update(t: number, dt: number, S: TurboShow): void {
    if (this.gone) return;
    const k = this.k, d = dt / 1000;
    const st = Math.min(2, S.stage);
    const per = B.pulse.periods[st];
    const pu = 0.5 + 0.5 * Math.sin((t / per) * Math.PI * 2);
    // breathing and the tap squash
    let br = (1 + B.breathe.amp * Math.sin((t / B.breathe.period) * Math.PI * 2)) * k.gs;
    // the last stage: a heartbeat
    if (st >= 2 && !this.dim) {
      const H = B.heart, u = (t % H.period) / H.period;
      const bump = (c: number) => Math.exp(-(((u - c) / H.width) ** 2));
      br *= 1 + H.amp * (bump(H.lub) + H.dubK * bump(H.dub));
    }
    this.body.scale.set(k.sx * br, k.sy * br);
    this.body.y = k.y;
    // the charge follows the energy, cut to its width (it begins where it comes out from under the reactor)
    const want = this.dim ? 0 : S.energy;
    k.shown += (want - k.shown) * Math.min(1, d * B.fill.frontSpeed);
    const share = k.shown < MIN ? 0 : Math.max(0, Math.min(1, k.shown));
    const W = this.well, upTo = B.well.from + (1 - B.well.from) * share;
    const fw = Math.max(1, this.fillW * upTo);
    if (this.fillTex.frame.width !== fw) {
      this.fillTex.frame.width = fw;
      this.fillTex.update();
    }
    this.fill.visible = this.back.visible = share > 0;
    this.back.alpha = B.word.back.alpha * share;
    const x0 = W.x + W.w * B.well.from, fx = W.x + W.w * upTo;
    this.front.visible = share > 0 && share < 1;
    this.front.x = fx;
    this.front.alpha = Math.min(1, B.fill.frontAlpha * (1 - B.fill.frontPulse + B.fill.frontPulse * pu) + k.front);
    this.front.height = this.frontH * (1 + k.front);
    this.flash.alpha = Math.max(k.flash, k.front * B.gulp.flash);
    this.flash.visible = this.flash.alpha > MIN;
    // the empty glass: bright at rest, darker while charging
    const empty = mix(palette.white, palette[this.night ? NB.empty : B.fill.empty], k.dark * B.fill.emptyK);
    this.glass.tint = this.dim ? palette[B.off.tint] : empty;
    // a band of light over the glass
    const SH = B.sheen, sp = (t / SH.period) % 1 / SH.span;
    this.sheen.visible = sp < 1 && !this.dim;
    this.sheen.x = W.x + W.w * sp;
    this.sheen.alpha = SH.alpha * Math.sin(Math.PI * Math.min(1, sp));
    // sparkles drifting inside the charge
    const n = this.dim ? 0 : Math.min(B.sparkles.max, Math.round(B.sparkles.count[st] * Math.max(settings().particles, B.sparkles.count[0] / B.sparkles.max)));
    this.sparkles.forEach((p, i) => {
      const on = i < n && share > 0;
      p.s.visible = on;
      if (!on) return;
      p.x += (p.vx * B.sparkles.speed * d) / W.w;
      p.y += (p.vy * B.sparkles.speed * d) / W.h;
      if (p.x < 0 || p.x > 1) p.vx = -p.vx;
      if (p.y < 0 || p.y > 1) p.vy = -p.vy;
      p.x = Math.max(0, Math.min(1, p.x));
      p.y = Math.max(0, Math.min(1, p.y));
      p.s.position.set(x0 + (fx - x0) * p.x, W.y + W.h * (0.5 + (p.y - 0.5) * B.sparkles.band));
      const tw = Math.max(0, Math.sin(t * B.sparkles.twinkle + p.ph));
      p.s.width = p.s.height = (B.sparkles.size + B.sparkles.sizeSpan * tw);
      p.s.alpha = tw;
    });
    // the reactor: the bolt beats and rocks, arcs snap from it to the ring and along the charge
    const C = B.core, size = this.w * C.size;
    const bk = k.bolt * (1 + B.pulse.boltAmp * pu * (this.dim ? 0 : 1));
    this.bolt.scale.set(((size * C.boltK) / this.bolt.texture.height) * bk);
    this.bolt.rotation = this.dim ? 0 : C.rock * Math.sin((t / C.rockPeriod) * Math.PI * 2);
    this.boltGlow.alpha = this.dim ? 0 : C.glowAlpha * (pu * 0.5 + 0.5) * (0.5 + 0.5 * Math.max(share, k.boost, k.lamps));
    this.stepArcs(this.coreArcs, d, st, B.arcs.core, !this.dim, (s) => {
      s.rotation = Math.random() * Math.PI * 2;
    });
    const CA = B.arcs.charge;
    this.stepArcs(this.chargeArcs, d, st, CA, !this.dim && share > CA.min, (s) => {
      s.x = x0;
      s.setSize(fx - x0, W.h * CA.h);
      if (Math.random() < 0.5) s.scale.y *= -1;
    });
    this.stepLights(t, share, st);
    // the glow under it: brighter with the charge, colour by stage
    const G = B.glow;
    this.glowS.tint = palette[(this.night ? NB.glow : G.colors)[st]];
    this.glowS.alpha = this.dim ? 0 : G.alpha + G.gain * Math.max(share, k.boost) + G.pulse * pu;
    this.glowS.visible = this.glowS.alpha > MIN;
  }

  dispose(): void {
    gsap.killTweensOf(this.k);
    gsap.killTweensOf(this.body);
    this.fillTex.destroy(false);
  }
}
