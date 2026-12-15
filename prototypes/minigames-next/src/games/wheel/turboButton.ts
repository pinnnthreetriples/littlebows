// The turbo button (carnival salute): the lamp button's gold frame and lamps around red lacquer glass, and over the glass
// its own layers, each moving by itself: the glitter charge (shown up to the energy, its bright front pulsing),
// sparkles drifting in the charge, the gloss, the gold medallion with the lightning bolt on the left end, a star on the
// right end, the glow under it all. It breathes at rest, squashes and bounces on every tap, swells on the last tap before
// the turbo, squashes deep and hits when the turbo fires, then counts the turbo down as its charge drains.
import gsap from "gsap";
import { Container, Sprite, Texture, type TextureSource } from "pixi.js";
import { tex } from "../../core/assets";
import { palette } from "../../design/tokens";
import { turboLook } from "../../design/parts/turbo";
import { uiLook } from "../../design/parts/ui";
import { LampButton } from "../../ui/pixi/lampButton";
import { Sticker } from "../../ui/pixi/sticker";
import { glow as glowTex, repaint } from "../../fx/textures";
import { settings } from "../../core/quality";

const B = turboLook.button, NB = turboLook.night.button;
/** colour a → b by u (0..1), channel by channel */
const mix = (a: number, b: number, u: number): number => {
  let out = 0;
  for (const sh of [16, 16 / 2, 0]) out |= Math.round(((a >> sh) & 255) * (1 - u) + ((b >> sh) & 255) * u) << sh;
  return out;
};
const LB = uiLook.lampButton;

/** what the button shows: the charge (0..1) and its stage, or the turbo's clock (share of the turbo left) */
export interface TurboShow { energy: number; stage: number; turboLeft: number; turbo: boolean }

export class TurboButton extends Container {
  readonly lamp: LampButton;
  readonly w: number;
  readonly h: number;
  /** the inner part the taps squash (the glow under it stays) */
  private body = new Container({ label: "turboBody" });
  private glowS = new Sprite(glowTex());
  private fill: Sprite;
  private fillTex: Texture;
  private fillW: number;
  private front = new Sprite(glowTex());
  private flash: Sprite;
  private gloss: Sprite;
  private medal = new Container({ label: "medal" });
  private bolt: Sprite;
  private boltGlow = new Sprite(glowTex());
  private star: Sprite;
  private sparkles: { s: Sprite; x: number; y: number; vx: number; vy: number; ph: number }[] = [];
  /** tweened: squash (sx, sy, y), the bolt's pulse, the glass flash, the glow boost, the shown charge */
  readonly k = { sx: 1, sy: 1, y: 0, bolt: 1, flash: 0, boost: 0, shown: 0, gs: 1, front: 0, medal: 1 };
  private dim = false;
  private glassBox: { x: number; y: number; w: number; h: number };
  private frontH = 0;
  private medalGone = false;
  /** the turbo is over and the button is going: its charge stays out */
  private cooling = false;
  /** the button has burst (`explode`): it is gone, with its word, till the next spin's `reset` */
  private gone = false;
  private words = new Map<string, Sticker>();
  private wordY = 0;

  /** `night`: the secret room's button, sapphire glass and a turquoise charge (turboLook.night.button) */
  constructor(text: string, w: number, tone: { size: number; sw: number; depth: number }, private night = false) {
    super({ label: "turboButton" });
    this.w = w;
    this.lamp = new LampButton(text, w, { fit: w * B.word.fit, tone, kind: night ? NB.kind : "turbo" });
    this.h = this.lamp.h;
    const g = this.lamp.glass;
    if (night) g.texture = repaint(B.glass);
    // the charge's box: the glass end to end
    const x0 = g.x - g.width / 2 + g.width * B.fill.inset, x1 = g.x + g.width / 2 - g.width * B.fill.inset, fh = g.height * B.fill.h;
    this.glassBox = { x: x0, y: g.y - fh / 2, w: x1 - x0, h: fh };
    // the glow under the whole button
    this.glowS.anchor.set(0.5);
    this.glowS.blendMode = "add";
    this.glowS.width = w * B.glow.w;
    this.glowS.height = this.h * B.glow.h;
    // the charge: its own texture of the picture whose frame is cut to the energy each frame (never squeezed)
    const base = night ? repaint(B.fill.art, turboLook.night.glitter) : tex(B.fill.art);
    this.fillTex = new Texture({ source: base.source, frame: base.frame.clone(), dynamic: true });
    this.fillW = base.frame.width;
    this.fill = new Sprite(this.fillTex);
    this.fill.anchor.set(0, 0.5);
    this.fill.tint = palette[night ? NB.fill : B.fill.color];
    this.fill.position.set(this.glassBox.x, g.y);
    this.fill.scale.set(this.glassBox.w / base.frame.width, fh / base.frame.height);
    this.front.anchor.set(0.5);
    this.front.blendMode = "add";
    this.front.tint = palette[night ? NB.front : B.fill.tint];
    this.front.width = w * B.fill.frontW;
    this.front.height = this.frontH = fh * B.fill.frontH;
    this.front.y = g.y;
    // the inside flash of a tap: the glass picture again, added over itself
    this.flash = new Sprite(this.lamp.glass.texture);
    this.flash.anchor.set(0.5);
    this.flash.blendMode = "add";
    this.flash.position.copyFrom(g.position);
    this.flash.width = g.width;
    this.flash.height = g.height;
    this.flash.alpha = 0;
    this.gloss = new Sprite(tex(B.gloss.art));
    this.gloss.anchor.set(0.5, 0);
    this.gloss.width = g.width * B.gloss.w;
    this.gloss.height = g.height * B.gloss.h;
    this.gloss.position.set(g.x, this.glassBox.y + g.height * B.gloss.top);
    this.gloss.alpha = B.gloss.alpha;
    this.gloss.blendMode = "add";
    // sparkles in the charge
    for (let i = 0; i < B.sparkles.max; i++) {
      const s = new Sprite(tex("fx_glint"));
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.visible = false;
      this.sparkles.push({ s, x: Math.random(), y: Math.random(), vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5), ph: Math.random() * Math.PI * 2 });
    }
    // the medallion with the bolt (left end) and the star (right end)
    const md = new Sprite(night ? repaint(B.medal.art) : tex(B.medal.art));
    md.anchor.set(0.5);
    md.width = md.height = this.h * B.medal.size;
    this.bolt = new Sprite(tex(B.medal.bolt));
    this.bolt.anchor.set(0.5);
    this.boltGlow.anchor.set(0.5);
    this.boltGlow.blendMode = "add";
    this.boltGlow.width = this.boltGlow.height = this.h * B.medal.size * B.medal.glowK;
    this.medal.addChild(this.boltGlow, md, this.bolt);
    this.medal.position.set(w * B.medal.x, this.h * B.medal.y);
    this.star = new Sprite(tex(B.star.art));
    this.star.anchor.set(0.5);
    this.star.position.set(w * B.star.x, this.h * B.star.y);
    this.lamp.word.x = w * B.word.x;
    this.wordY = this.lamp.word.y;
    this.words.set(text, this.lamp.word);
    // layers: the charge, its front, the flash and the gloss lie on the glass, under the lamps and the word
    const at = this.lamp.getChildIndex(g) + 1;
    this.lamp.addChildAt(this.fill, at);
    this.lamp.addChildAt(this.front, at + 1);
    this.lamp.addChildAt(this.flash, at + 2);
    this.sparkles.forEach((p, i) => this.lamp.addChildAt(p.s, at + 3 + i));
    this.lamp.addChildAt(this.gloss, at + 3 + this.sparkles.length);
    this.lamp.addChild(this.star, this.medal);
    this.body.addChild(this.lamp);
    this.addChild(this.glowS, this.body);
  }

  get word(): Sticker {
    return this.lamp.word;
  }

  /** Shows `text` as its word. Each word is drawn once on its own canvas and kept (`prepare` draws one ahead), so a
   *  change of word in play only swaps two prepared labels. */
  say(text: string): Sticker {
    const cur = this.lamp.word, next = this.prepare(text);
    if (next === cur) return cur;
    gsap.killTweensOf(cur);
    cur.visible = false;
    next.visible = true;
    next.y = this.wordY;
    this.lamp.word = next;
    return next;
  }
  prepare(text: string): Sticker {
    let s = this.words.get(text);
    if (!s) {
      s = new Sticker({ ...this.lamp.wordOpts, text });
      s.visible = false;
      s.position.set(this.lamp.word.x, this.wordY);
      this.lamp.addChildAt(s, this.lamp.getChildIndex(this.lamp.word));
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
    this.lamp.setOff(on);
  }

  /** a new spin: the medallion is back, the glass bright */
  reset(): void {
    this.medalGone = false;
    this.cooling = false;
    this.gone = false;
    this.body.visible = true;
    this.glowS.visible = true;
    this.k.sx = this.k.sy = 1;
    this.k.y = this.k.flash = this.k.boost = 0;
    gsap.to(this.k, { medal: 1, ...B.medal.back, overwrite: "auto" });
  }

  /** a tap at this stage: squash, bounce over, the bolt jumps, the glass flashes; the first one sends the medallion away */
  tap(): void {
    const T = B.tap, k = this.k;
    if (!this.medalGone) {
      this.medalGone = true;
      gsap.to(k, { medal: 0, ...B.medal.out, overwrite: "auto" });
    }
    gsap.timeline({ overwrite: true })
      .to(k, { sx: T.squash.sx, sy: T.squash.sy, y: T.squash.y, duration: T.squash.duration, ease: T.squash.ease })
      .to(k, { sx: T.over.k, sy: T.over.k, y: 0, duration: T.over.duration, ease: T.over.ease })
      .to(k, { sx: 1, sy: 1, duration: T.back.duration, ease: T.back.ease });
    gsap.timeline()
      .to(k, { bolt: T.bolt.k, duration: T.bolt.duration, ease: T.bolt.ease })
      .to(k, { bolt: 1, duration: T.bolt.back, ease: T.back.ease });
    gsap.fromTo(k, { flash: T.flash.alpha }, { flash: 0, duration: T.flash.out, delay: T.flash.duration });
  }

  /** the last tap before the turbo: the button swells, the bolt shrinks white-hot */
  almost(): void {
    const A = B.almost;
    gsap.to(this.k, { sx: A.k, sy: A.k, bolt: A.boltK, boost: 1, duration: A.duration, overwrite: true });
  }

  /** the turbo fires: a deep squash (the anticipation), then the hit; `hitAt` s later the light */
  fire(): void {
    const F = B.fire, k = this.k;
    gsap.timeline({ overwrite: true })
      .to(k, { sx: F.squash.sx, sy: F.squash.sy, y: F.squash.y, bolt: B.almost.boltK, duration: F.squash.duration, ease: F.squash.ease })
      .to(k, { sx: F.hit.k, sy: F.hit.k, y: 0, bolt: B.tap.bolt.k, flash: B.tap.flash.alpha, boost: F.glow, duration: F.hit.duration, ease: F.hit.ease })
      .to(k, { sx: 1, sy: 1, bolt: 1, flash: 0, duration: F.settle.duration, ease: F.settle.ease });
  }

  /** THE BURST at the 18th tap: the button squashes, swells in two or three frames and is gone with its word (`onBlast`
   *  runs at that moment: the scene throws the flash, the rings and the shards from its face). */
  explode(onBlast: () => void): void {
    const X = B.burst, k = this.k;
    gsap.timeline({ overwrite: true })
      .to(k, { sx: X.squash.sx, sy: X.squash.sy, y: X.squash.y, bolt: B.almost.boltK, duration: X.squash.duration, ease: X.squash.ease })
      .to(k, { sx: X.swell.sx, sy: X.swell.sy, y: X.swell.y, flash: X.swell.flash, boost: 1, duration: X.swell.duration, ease: X.swell.ease })
      .call(() => {
        this.gone = true;
        this.body.visible = false;
        this.glowS.visible = false;
        onBlast();
      });
  }

  /** the button's face on the screen (where the blast comes from) */
  faceBounds(): { x: number; y: number; w: number; h: number } {
    const b = this.lamp.getBounds();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  }

  /** the turbo is over: the button sinks away (the lab's button only: in the game it burst) */
  cool(onDone: () => void): void {
    const C = B.cool, k = this.k;
    this.cooling = true;
    gsap.timeline()
      .to(k, { sx: C.pop.k, sy: C.pop.k, flash: C.flash, duration: C.pop.duration, ease: C.pop.ease, overwrite: "auto" })
      .to(k, { sx: 1, sy: 1, flash: 0, duration: C.duration, ease: C.ease });
    gsap.to(this.body, { y: C.drop, alpha: 0, duration: C.duration, ease: C.ease, delay: C.pop.duration, onComplete: () => {
      this.body.y = 0;
      this.body.alpha = 1;
      this.k.boost = 0;
      onDone();
    } });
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
    const p = this.lamp.glass.getGlobalPosition();
    return { x: p.x, y: p.y };
  }

  update(t: number, dt: number, S: TurboShow): void {
    if (this.gone) return;
    const k = this.k;
    const st = Math.min(2, S.stage);
    const per = S.turbo ? B.pulse.periods[2] : B.pulse.periods[st];
    const pu = 0.5 + 0.5 * Math.sin((t / per) * Math.PI * 2);
    // breathing and the tap squash
    let br = (1 + B.breathe.amp * Math.sin((t / B.breathe.period) * Math.PI * 2)) * k.gs;
    // the last stage: a heartbeat
    if (st >= 2 && !S.turbo && !this.dim) {
      const H = B.heart, u = (t % H.period) / H.period;
      const bump = (c: number) => Math.exp(-(((u - c) / H.width) ** 2));
      br *= 1 + H.amp * (bump(H.lub) + H.dubK * bump(H.dub));
    }
    this.body.scale.set(k.sx * br, k.sy * br);
    this.body.y = k.y;
    // the charge follows the energy (or the turbo's clock), cut to its width
    const want = this.dim || this.cooling ? 0 : S.turbo ? S.turboLeft : S.energy;
    k.shown += (want - k.shown) * Math.min(1, (dt / 1000) * B.fill.frontSpeed);
    const share = Math.max(0, Math.min(1, k.shown));
    const fw = Math.max(1, this.fillW * share);
    if (this.fillTex.frame.width !== fw) {
      this.fillTex.frame.width = fw;
      this.fillTex.update();
    }
    this.fill.visible = share > 0;
    const fx = this.glassBox.x + this.glassBox.w * share;
    this.front.visible = share > 0 && share < 1;
    this.front.x = fx;
    this.front.alpha = Math.min(1, B.fill.frontAlpha * (1 - B.fill.frontPulse + B.fill.frontPulse * pu) + k.front);
    this.front.height = this.frontH * (1 + k.front);
    // the turbo's last share: what is left of the charge blinks, faster as it runs out (the glass stays dark)
    const E = B.ending;
    const end = S.turbo && S.turboLeft < E.left ? (1 - S.turboLeft / E.left) : 0;
    const blink = end > 0 ? E.alpha * end * (0.5 + 0.5 * Math.sin(t * E.speed * (1 + end))) : 0;
    this.fill.alpha = B.fill.alphaRest * (1 - blink);
    if (end > 0) this.front.alpha = Math.min(1, this.front.alpha + blink);
    this.flash.alpha = Math.max(k.flash, k.front * B.gulp.flash);
    // sparkles drifting inside the charge
    const n = this.dim ? 0 : S.turbo ? B.sparkles.max : Math.min(B.sparkles.max, Math.round(B.sparkles.count[st] * Math.max(settings().particles, B.sparkles.count[0] / B.sparkles.max)));
    const d = dt / 1000, gb = this.glassBox;
    this.sparkles.forEach((p, i) => {
      const on = i < n && share > 0;
      p.s.visible = on;
      if (!on) return;
      p.x += (p.vx * B.sparkles.speed * d) / gb.w * (S.turbo ? B.fire.lampsK : 1);
      p.y += (p.vy * B.sparkles.speed * d) / gb.h;
      if (p.x < 0 || p.x > 1) p.vx = -p.vx;
      if (p.y < 0 || p.y > 1) p.vy = -p.vy;
      p.x = Math.max(0, Math.min(1, p.x));
      p.y = Math.max(0, Math.min(1, p.y));
      p.s.position.set(gb.x + gb.w * share * p.x, gb.y + gb.h * (0.5 + (p.y - 0.5) * B.sparkles.band));
      const tw = Math.max(0, Math.sin(t * B.sparkles.twinkle + p.ph));
      p.s.width = p.s.height = (B.sparkles.size + B.sparkles.sizeSpan * tw) * (S.turbo ? B.fire.hit.k : 1);
      p.s.alpha = tw;
    });
    // the medallion (gone while charging), the word between it and the middle, the empty glass dark while charging
    const mk = k.medal;
    this.medal.visible = mk > LB.minAlpha;
    this.medal.scale.set(Math.max(0, mk));
    this.medal.rotation = (1 - mk) * B.medal.turn;
    this.lamp.word.x = this.w * B.word.x * Math.max(0, mk);
    if (!this.dim) this.lamp.glass.tint = mix(palette[this.night ? NB.empty : B.fill.empty], palette.white, Math.min(1, Math.max(0, mk)));
    // the bolt and its glow, the star turning
    const bk = k.bolt * (1 + B.pulse.boltAmp * pu * (this.dim ? 0 : 1));
    const bs = this.h * B.medal.size * B.medal.boltK;
    this.bolt.scale.set((bs / this.bolt.texture.height) * bk);
    this.boltGlow.alpha = this.dim ? 0 : B.medal.glowAlpha * (pu * 0.5 + 0.5) * (0.5 + 0.5 * Math.max(share, k.boost));
    const ss = this.h * B.star.size;
    this.star.scale.set((ss / this.star.texture.height) * (1 + B.pulse.boltAmp * (1 - pu)));
    this.star.rotation = t * B.star.spin;
    // the glow under it: brighter with the charge, colour by stage
    const G = B.glow;
    this.glowS.tint = palette[(this.night ? NB.glow : G.colors)[S.turbo ? 2 : st]];
    this.glowS.alpha = this.dim ? 0 : G.alpha + G.gain * Math.max(share, k.boost) + G.pulse * pu;
    this.glowS.visible = this.glowS.alpha > LB.minAlpha;
    // the lamps chase faster in the turbo
    this.lamp.update(S.turbo ? t * B.fire.lampsK : t);
  }

  dispose(): void {
    gsap.killTweensOf(this.k);
    gsap.killTweensOf(this.body);
    this.fillTex.destroy(false);
  }
}
