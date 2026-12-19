// The night slide's parts that are buttons. The PLAQUE stands where the day's ticket stands (the ticket hops out as the wheel
// rolls away, the plaque pops in): with a key «ВОЙТИ» on a capsule and the key's number on a tag under it (the key that flies
// to the lock leaves from it); with none there is no plaque: one small pill with the dimmed key and «НУЖЕН КЛЮЧ». The EDGE TAB is
// the way to the other slide: a capsule sticking out of the screen's edge at the wheel's middle with a chevron pointing out.
import gsap from "gsap";
import { Container, Rectangle, Sprite } from "pixi.js";
import { ease, palette, hex } from "../design/tokens";
import { slideLook } from "../design/parts/slide";
import { homeLook as H } from "../design/parts/home";
import { uiLook } from "../design/parts/ui";
import { glow as glowTex } from "../fx/textures";
import { capsule, jelly } from "../ui/pixi/frames";
import { pic, pressable } from "../ui/pixi/kit";
import { atlasPiece } from "../ui/pixi/atlas";
import { Sticker } from "../ui/pixi/sticker";
import { num, t as tr } from "../services/i18n";
import { hopAt } from "./homeHop";
import { D2R, TAU } from "../fx/curves";

const P = slideLook.plaque, T = slideLook.tab;

export class NightCta extends Container {
  /** the hop turns and squashes this; inside it `inner` takes the pop */
  private hopper = new Container({ label: "plaqueHop" });
  private inner = new Container({ label: "plaqueInner" });
  private light = new Sprite(glowTex());
  private word: Sticker;
  private need: Sticker;
  private tag = new Container({ label: "keyTag" });
  private count: Sticker;
  private key: Sprite;
  private tagBg: ReturnType<typeof capsule>;
  private body: ReturnType<typeof capsule>;
  private awakeNow = true;
  private keys = 1;
  /** the keyed look and the keyless one cross over on a pop: 1 awake … 0 asleep */
  private face = { v: 1 };

  constructor() {
    super({ label: "nightCta" });
    this.light.anchor.set(0.5);
    this.light.blendMode = "add";
    this.light.tint = palette[P.glow.tint];
    this.light.width = this.light.height = P.glow.w;
    const body = (this.body = capsule(P.w, P.h));
    body.position.set(-P.w / 2, -P.h / 2);
    this.word = new Sticker({ text: tr("home.enter"), role: "btn", fit: P.wordFit });
    this.word.position.set(0, P.wordY);
    this.need = new Sticker({ text: tr("room.needKey"), role: "btnS" });
    // the tag with the key and its number
    this.key = pic("nt_key", P.tag.keyPic);
    this.count = new Sticker({ text: "0", role: "numS" });
    this.tagBg = capsule(P.tag.minW, uiLook.tag.h);
    this.tag.addChild(this.tagBg, this.key, this.count, this.need);
    this.tag.y = P.tag.y;
    this.inner.addChild(this.light, body, this.word, this.tag);
    this.hopper.addChild(this.inner);
    this.addChild(this.hopper);
    this.setKeys(1);
    this.show(true, true);
  }

  /** the key's number (Infinity for the owner's practice: «∞») */
  setKeys(n: number): void {
    this.keys = n;
    const t = num(n);
    if (this.count.text !== t) this.count.text = t;
    this.layoutTag();
  }

  /** the tag's contents in a row at its middle: the key and its number, or (no key) the key and «НУЖЕН КЛЮЧ» */
  private layoutTag(): void {
    const on = this.face.v > 0.5, text = on ? this.count : this.need, gap = on ? P.tag.gap : P.need.gap;
    const total = P.tag.keyPic + gap + text.textWidth, left = -total / 2;
    const w = Math.max(P.tag.minW, Math.ceil(total) + uiLook.tag.pad * 2);
    this.tagBg.resize(w, uiLook.tag.h);
    this.tagBg.position.set(-w / 2, -uiLook.tag.h / 2);
    this.key.position.set(left + P.tag.keyPic / 2, 0);
    text.position.set(left + P.tag.keyPic + gap + text.textWidth / 2, 0);
  }

  /** the face to show: with a key (the plaque «ВОЙТИ» and its tag) or without (the pill alone). `now`: no pop. */
  show(awake: boolean, now = false): void {
    this.awakeNow = awake;
    const apply = () => {
      const on = this.face.v > 0.5;
      this.word.visible = this.body.visible = this.count.visible = on;
      this.need.visible = !on;
      this.key.alpha = on ? 1 : P.need.keyAlpha;
      this.tag.y = on ? P.tag.y : 0;
      this.tag.scale.set(on ? 1 : P.need.scale);
      this.layoutTag();
      this.light.alpha = P.glow.alpha * this.face.v;
    };
    gsap.killTweensOf(this.face);
    if (now) {
      this.face.v = awake ? 1 : 0;
      apply();
      return;
    }
    // a pop: the old face shrinks out, the new one springs in
    gsap.timeline()
      .to(this.inner.scale, { x: P.pop.from, y: P.pop.from, duration: P.pop.duration / 3, ease: ease.in })
      .call(() => {
        this.face.v = awake ? 1 : 0;
        apply();
      })
      .to(this.inner.scale, { x: P.pop.to, y: P.pop.to, duration: P.pop.duration, ease: slideLook.swap.popEase });
  }

  /** the key counter's key on the screen (the flight starts there) */
  keyAt(): { x: number; y: number; w: number } {
    const p = this.key.getGlobalPosition();
    return { x: p.x, y: p.y, w: this.key.width * this.worldTransform.a };
  }
  /** the counter's key goes to an outline while its twin flies (the number stays: the key is spent in the room) */
  dimKey(alpha: number): void {
    this.key.alpha = this.keys > 0 ? alpha : P.need.keyAlpha;
  }
  /** the plaque's body on the screen (the checks): the capsule, or the pill when there is no key */
  bodies(): Rectangle {
    return (this.body.visible ? this.body : this.tagBg).getBounds().rectangle;
  }

  /** the hop and the glow (the same cycle as the ticket's), asleep the plaque stands still */
  live(t: number): void {
    const k = (t % H.badge.hopPeriod) / H.badge.hopPeriod;
    const { rot, sx, sy, ty } = this.awakeNow ? hopAt(k) : { rot: 0, sx: 1, sy: 1, ty: 0 };
    this.hopper.rotation = rot * D2R;
    this.hopper.scale.set(sx, sy);
    this.hopper.y = ty;
    this.light.scale.set((P.glow.w / this.light.texture.width) * (1 + P.glow.amp * Math.sin((t / P.glow.period) * TAU)));
  }
}

/** The arrow «›» baked once (smooth edges): white with a dark outline, as the round arrow buttons of the plates. */
let chevron: ReturnType<typeof atlasPiece> | null = null;
function chevronTex(): ReturnType<typeof atlasPiece> {
  const C = T.pointer;
  return (chevron ??= atlasPiece(C.w, C.h, (c) => {
    c.lineCap = "round";
    c.lineJoin = "round";
    for (const [width, color] of [[C.line + 2 * C.outline, C.edge], [C.line, C.fill]] as const) {
      c.lineWidth = width;
      c.strokeStyle = hex(color);
      c.beginPath();
      for (let i = 0; i < C.pts.length; i += 2) (i ? c.lineTo : c.moveTo).call(c, C.pts[i], C.pts[i + 1]);
      c.stroke();
    }
  }));
}

/** The edge tab: `side` 1 at the right edge, -1 at the left. Its origin is the screen's edge point at the wheel's middle; the
 *  capsule lies half behind the edge. `to`: which slide it leads to (the night's: key on night-blue glass; the day's: ruby on
 *  a ruby one). */
export class EdgeTab extends Container {
  private light = new Sprite(glowTex());
  private cap: ReturnType<typeof capsule>;
  private chev = new Sprite(chevronTex());
  private icon: Sprite;
  constructor(readonly to: 0 | 1, readonly side: 1 | -1, go: () => void) {
    super({ label: to ? "edgeTabNight" : "edgeTabDay" });
    const night = to === 1, v = T.visible;
    this.light.anchor.set(0.5);
    this.light.blendMode = "add";
    this.light.tint = palette[night ? T.glow.night : T.glow.day];
    this.light.width = T.glow.w;
    this.light.height = T.glow.h;
    this.light.position.set(side * -v / 2, 0);
    this.cap = night ? capsule(T.w, T.h) : jelly(T.w, T.h, "gold");
    this.cap.position.set(side > 0 ? -v : -(T.w - v), -T.h / 2);
    this.icon = pic(night ? T.icon.night : T.icon.day, T.icon.pic);
    this.icon.position.set(side * -T.icon.x, 0);
    this.chev.anchor.set(0.5);
    this.chev.scale.x = side;
    this.chev.position.set(side * -T.pointer.x, 0);
    this.addChild(this.light, this.cap, this.icon, this.chev);
    pressable(this, go, { hit: { x: side > 0 ? -v : 0, y: -T.zone / 2, w: v, h: T.zone } });
    this.eventMode = "none";
  }

  /** `k`: how far out it is (0 hidden behind the edge … 1 at its place); `t` the clock: the nudge outward and the breath */
  live(k: number, t: number, lit = false): void {
    const u = (t % T.period) / T.period;
    const hop = u < T.len ? Math.sin((u / T.len) * Math.PI) * T.nudge : 0;
    this.x = this.edge + this.side * ((1 - k) * (T.visible + T.glow.w / 2) + hop * k);
    this.light.alpha = T.glow.alpha * (lit ? T.glow.lit : 1) * k * (1 - T.glow.breath + T.glow.breath * (0.5 + 0.5 * Math.sin((t / T.glow.period) * TAU)));
    this.visible = k > 0;
  }
  /** the screen x of the edge it sticks out of */
  edge = 0;
  /** the capsule on the screen (the tutorial lights it, the checks read it) */
  body(): Rectangle {
    return this.cap.getBounds().rectangle;
  }
}
