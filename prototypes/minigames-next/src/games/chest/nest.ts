// The key nest: the one place for the keys on the deck's screen (owner 2026-12-15: the old counter hung in the top right
// and stayed behind the summary). A capsule of the game's own kind under the podium, above the two buttons: a round socket
// for the key at its left and the number. Empty, the socket holds the key's dark outline; a key that arrives lights it
// (and the number counts). Before the first sale the same capsule is wider and carries the hint's two lines; when the first
// key has come it says so, then closes to its small size. Before the room is found the key stays a surprise: a star is
// the thing that flies and lights, the number is a «?».
// It lives in the deck's ui layer, above the cards (a dragged card passes under it) and under the flying key.
import gsap from "gsap";
import { Container, Graphics, Sprite, type Point } from "pixi.js";
import { ease, palette, time } from "../../design/tokens";
import { deckLook } from "../../design/parts/deck";
import { D2R } from "../../fx/curves";
import { glow, ring } from "../../fx/textures";
import { capsule, type Frame } from "../../ui/pixi/frames";
import { label, pic, type Label } from "../../ui/pixi/kit";
import { isRtlText, Sticker } from "../../ui/pixi/sticker";

const N = deckLook.layout.nest, S = N.socket, P = N.pad, M = deckLook.motion.nest, U = deckLook.motion.unit, H = N.hint;

/** what flies and lights: the key, or (before the room is found) the surprise's star */
export type NestArt = "nt_key" | "fx_star";
export interface HintWords { l1: string; l2: string }

export class KeyNest extends Container {
  /** keys that have arrived */
  count = 0;
  /** the socket: where flying keys land (its middle) */
  readonly socket = new Container({ label: "nestSocket" });
  private cap: Frame;
  private ghost: Sprite;
  private gold: Sprite;
  private halo: Sprite;
  private flashSp: Sprite;
  private ringSp: Sprite;
  private num: Sticker;
  private l1: Label | null = null;
  private l2: Label | null = null;
  private area = 0;
  /** the capsule's size now (tweened) */
  private wo = { w: 0, h: 0 };
  private hinting: boolean;
  private compactW = 0;
  private hintW = 0;
  private hintH = 0;
  private wait: gsap.core.Tween | null = null;
  private k = { gold: 1, flash: 1, ring: 1 };

  /** `run`: the scene's gsap context (tweens made later, from a timer, die with the scene) */
  constructor(readonly art: NestArt, private maxW: number, hint: HintWords | null, count: number, private run: <T>(fn: () => T) => T) {
    super({ label: "keyNest" });
    this.count = count;
    this.hinting = !!hint;
    this.cap = capsule(1, N.h);
    // the socket: a dark hole in a gold rim, the key's outline in it, the lit key over it
    const hole = new Graphics()
      .circle(0, 0, S.d / 2).fill({ color: palette[S.hole], alpha: S.holeAlpha })
      .circle(0, 0, S.d / 2 - S.inner).stroke({ color: palette[S.innerColor], width: S.inner })
      .circle(0, 0, S.d / 2).stroke({ color: palette[S.rimColor], width: S.rim });
    const w = art === "nt_key" ? S.key : S.star, rot = art === "nt_key" ? S.keyRot * D2R : 0;
    this.ghost = pic(art, w);
    this.ghost.tint = palette[S.ghost];
    this.ghost.alpha = S.ghostAlpha;
    this.gold = pic(art, w);
    this.halo = new Sprite(glow());
    this.halo.anchor.set(0.5);
    this.halo.blendMode = "add";
    this.halo.tint = palette[S.glow.tint];
    this.halo.width = this.halo.height = S.glow.w;
    this.halo.alpha = 0;
    this.flashSp = new Sprite(glow());
    this.ringSp = new Sprite(ring());
    for (const [sp, tint, width, key] of [[this.flashSp, S.flash.tint, S.flash.w, "flash"], [this.ringSp, S.flash.tint, S.ring.w, "ring"]] as const) {
      sp.anchor.set(0.5);
      sp.blendMode = "add";
      sp.tint = palette[tint];
      sp.alpha = 0;
      this.k[key] = width / sp.texture.width;
      sp.scale.set(this.k[key]);
    }
    this.k.gold = this.gold.scale.x;
    this.ghost.rotation = this.gold.rotation = rot;
    this.gold.alpha = 0;
    this.socket.addChild(hole, this.ghost, this.halo, this.gold, this.flashSp, this.ringSp);
    this.num = new Sticker({ text: "0", style: "gold", tone: { size: N.num.size, sw: N.num.sw, depth: N.num.depth }, letters: false });
    this.addChild(this.cap, this.socket, this.num);
    if (hint) {
      // plain words of the text face, no outline: wrapped at the room the capsule has (never squeezed, never smaller)
      this.area = maxW - (H.padL + S.d + P.gap + H.padR);
      const mk = (text: string, role: "bodyStrong" | "body", color: "white" | "violet2") => label(text, role, color, { size: H.size, wrap: this.area, align: isRtlText(text) ? "right" : "left" });
      this.l1 = mk(hint.l1, "bodyStrong", H.c1);
      this.l2 = mk(hint.l2, "body", H.c2);
      this.addChild(this.l1, this.l2);
    }
    this.lit(count > 0);
    this.num.text = this.shown();
    this.measure();
    this.wo.w = this.hinting ? this.hintW : this.compactW;
    this.wo.h = this.hinting ? this.hintH : N.h;
    this.place();
    this.dress();
  }

  /** where a key lands, in `parent`'s space */
  socketAt(parent: Container): Point {
    return parent.toLocal(this.socket.getGlobalPosition());
  }

  /** the capsule's frame on the screen (the checks compare it with the other parts; the flash and ring are not in it) */
  get frame(): { x: number; y: number; w: number; h: number } {
    const b = this.cap.getBounds();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  }

  /** the socket's key width: what a flying key shrinks to */
  get keyWidth(): number {
    return this.art === "nt_key" ? S.key : S.star;
  }

  /** the key's turn in the socket (radians): a flying key ends turned like this */
  get keyTurn(): number {
    return this.ghost.rotation;
  }

  /** a key has arrived: the socket squashes and springs back, the number bumps, flash and ring; the first key (while the
   *  hint is up) says so with `first`'s words, then the nest closes */
  gain(first?: HintWords): void {
    this.count++;
    const lighting = !this.gold.alpha;
    this.num.text = this.shown();
    this.lit(true);
    this.fit();
    gsap.fromTo(this.socket.scale, { x: M.squash, y: M.squash }, { ...U, duration: M.popT, ease: ease.spring, overwrite: true });
    if (lighting) gsap.fromTo(this.gold.scale, { x: this.k.gold * M.pop, y: this.k.gold * M.pop }, { x: this.k.gold, y: this.k.gold, duration: M.popT, ease: ease.spring, overwrite: true });
    gsap.fromTo(this.num.scale, { x: M.bump, y: M.bump }, { ...U, duration: M.popT, ease: ease.spring, overwrite: true });
    gsap.fromTo(this.flashSp, { alpha: 1 }, { alpha: 0, duration: M.flash.t, ease: ease.out, overwrite: true });
    gsap.fromTo(this.flashSp.scale, { x: this.k.flash * M.flash.from, y: this.k.flash * M.flash.from }, { x: this.k.flash, y: this.k.flash, duration: M.flash.t, ease: ease.out, overwrite: true });
    gsap.fromTo(this.ringSp, { alpha: 1 }, { alpha: 0, duration: M.ring.t, ease: ease.out, overwrite: true });
    gsap.fromTo(this.ringSp.scale, { x: this.k.ring * M.ring.from, y: this.k.ring * M.ring.from }, { x: this.k.ring * M.ring.to, y: this.k.ring * M.ring.to, duration: M.ring.t, ease: ease.out, overwrite: true });
    if (!this.hinting || this.count > 1) return;
    if (!first || !this.l1 || !this.l2) return this.close();
    this.l1.text = first.l1;
    this.l2.text = first.l2;
    this.measure();
    gsap.to(this.wo, { w: this.hintW, h: this.hintH, duration: time.medium1, ease: ease.out, onUpdate: () => this.place() });
    gsap.fromTo(this.scale, { x: M.first.bump, y: M.first.bump }, { ...U, duration: M.first.t, ease: ease.spring });
    this.wait = gsap.delayedCall(M.first.hold, () => this.run(() => this.close()));
  }

  /** the hint is over: the words fade, the number comes, the capsule closes to its small size */
  private close(): void {
    if (!this.hinting) return;
    this.hinting = false;
    const F = M.first;
    gsap.to([this.l1, this.l2].filter(Boolean), { alpha: 0, duration: F.fade, onComplete: () => this.dress() });
    gsap.to(this.num, { alpha: this.count ? 1 : N.num.empty, duration: F.fade, delay: F.fade });
    gsap.to(this.wo, { w: this.compactW, h: N.h, duration: F.close, ease: ease.inOut, delay: F.fade, onUpdate: () => this.place() });
  }

  /** the summary takes over: the capsule leaves; `taken`: the key in the socket is flying up (it is drawn there), only the
   *  outline stays behind until the capsule is gone */
  dismiss(taken: boolean): void {
    this.wait?.kill();
    gsap.killTweensOf([this, this.wo]);
    if (taken) this.lit(false);
    gsap.to(this, { alpha: 0, y: this.y + M.out.dy, duration: M.out.t, ease: ease.in, onComplete: () => void (this.visible = false) });
  }

  private shown(): string {
    return this.art === "fx_star" ? "?" : String(this.count);
  }

  /** the socket lit (a key is in it) or dark (only its outline) */
  private lit(on: boolean): void {
    this.ghost.alpha = on ? 0 : S.ghostAlpha;
    this.gold.alpha = on ? 1 : 0;
    this.halo.alpha = on ? S.glow.alpha : 0;
  }

  /** the number's room changed (more digits): the small capsule follows */
  private fit(): void {
    const before = this.compactW;
    this.measure();
    if (this.hinting || this.compactW === before) return;
    gsap.to(this.wo, { w: this.compactW, duration: time.medium1, ease: ease.out, onUpdate: () => this.place() });
  }

  private measure(): void {
    const lead = P.l + S.d + P.gap;
    this.compactW = Math.ceil(lead + Math.max(N.num.minW, this.num.textWidth) + P.r);
    if (!this.l1 || !this.l2) return void (this.hintW = this.compactW), void (this.hintH = N.h);
    const words = Math.max(this.l1.textWidth, this.l2.textWidth);
    this.hintW = Math.max(this.compactW, Math.min(this.maxW, Math.ceil(H.padL + S.d + P.gap + words + H.padR)));
    this.hintH = Math.max(N.h, Math.ceil(H.padY * 2 + this.l1.height + H.gap + this.l2.height));
  }

  /** the capsule (`wo`) with the socket at its left end, the words (or the number) after it */
  private place(): void {
    const { w, h } = this.wo, x0 = -w / 2, pl = this.hinting ? H.padL : P.l, tx = x0 + pl + S.d + P.gap;
    this.cap.resize(w, h);
    this.cap.position.set(x0, -h / 2);
    this.socket.position.set(x0 + pl + S.d / 2, 0);
    this.num.position.set(tx + (w - (tx - x0) - P.r) / 2, 0);
    if (!this.l1 || !this.l2) return;
    // two stacked blocks, each as high as its wrapped lines; right-to-left words stand at the right end of their room
    const room = w - (tx - x0) - H.padR, top = -(this.l1.height + H.gap + this.l2.height) / 2;
    for (const [l, y] of [[this.l1, top + this.l1.height / 2], [this.l2, top + this.l1.height + H.gap + this.l2.height / 2]] as const) l.position.set(isRtlText(l.text) ? tx + room : tx, y);
  }

  /** the words or the number: what the capsule shows in its state */
  private dress(): void {
    const on = this.hinting;
    this.num.alpha = on ? 0 : this.count ? 1 : N.num.empty;
    for (const l of [this.l1, this.l2]) if (l) {
      l.visible = on;
      l.alpha = 1;
    }
  }
}
